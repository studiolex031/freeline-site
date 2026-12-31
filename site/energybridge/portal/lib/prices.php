<?php
declare(strict_types=1);

/**
 * Energy Data Engine — adapter för spotpriser.
 *
 * Exakt PHP-port av eb/adapter.py (Python-backend i
 * workspace/energybridge/platform/).
 *
 * Primär källa: elprisetjustnu.se (kvartspriser, SE1–SE4).
 * Licens klarerad 2026-12-30: gratis även kommersiellt, ingen
 * anropsgräns, källhänvisning frivillig, inget SLA (DATA_SOURCES.md).
 * Vid fel kastas PriceDataUnavailable med ärligt meddelande;
 * priser fabriceras aldrig.
 */

const EB_PRICE_SOURCE_NAME = 'elprisetjustnu.se';
const EB_PRICE_BASE_URL = 'https://www.elprisetjustnu.se/api/v1/prices';
const EB_PRICE_USER_AGENT = 'EnergyBridge/0.1 (local development)';
// Python läser högst 1 000 000 byte ur svaret; samma tak här.
const EB_PRICE_MAX_BYTES = 1_000_000;

/** Datakällan kunde inte ge användbara priser. Ingen ersättningsdata hittas på. */
class PriceDataUnavailable extends RuntimeException
{
}

/** Avrundning som Pythons round(): halva värden till jämn siffra. */
function eb_price_round(float $value, int $decimals = 0): float
{
    if (!is_finite($value)) {
        return $value; // som Pythons round(inf/nan)
    }
    // sprintf avrundar det exakta binära värdet halva-till-jämn, precis
    // som Pythons round(). PHP:s round(..., PHP_ROUND_HALF_EVEN)
    // för-avrundar däremot (t.ex. 2.675 -> 2.68 i stället för Pythons
    // 2.67, och 6562.05 -> 6562.0 i stället för 6562.1), vilket ger
    // öresavvikelser mot Python-facit — verifierat med fuzztest.
    $rounded = (float) sprintf('%.' . $decimals . 'F', $value);
    // Normalisera -0.0 till 0.0 (numeriskt identiskt, snyggare utdata).
    return $rounded == 0.0 ? 0.0 : $rounded;
}

/**
 * URL för en dags priser i ett elområde.
 *
 * $day: 'Y-m-d'-sträng eller DateTimeInterface.
 *
 * @throws InvalidArgumentException vid ogiltigt elområde eller datum
 */
function build_url(DateTimeInterface|string $day, string $area): string
{
    if (!in_array($area, ['SE1', 'SE2', 'SE3', 'SE4'], true)) {
        throw new InvalidArgumentException("Ogiltigt elområde: {$area}");
    }
    if ($day instanceof DateTimeInterface) {
        $ymd = $day->format('Y-m-d');
    } else {
        $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $day);
        if ($parsed === false || $parsed->format('Y-m-d') !== $day) {
            throw new InvalidArgumentException("Ogiltigt datum: {$day}");
        }
        $ymd = $day;
    }
    // Pythons format: {BASE}/{år}/{månad-dag}_{område}.json
    return EB_PRICE_BASE_URL . '/' . substr($ymd, 0, 4) . '/' . substr($ymd, 5) . '_' . $area . '.json';
}

/**
 * Strikt ISO-8601-kontroll motsvarande Pythons datetime.fromisoformat()
 * för de format API:t levererar (t.ex. 2026-06-01T00:00:00+02:00).
 * PHP:s datumparser är för tillåtande ("tomorrow" m.m.), därför regex
 * plus intervallkontroll av datum- och tidsdelarna.
 */
function eb_is_iso_timestamp(string $ts): bool
{
    $pattern = '/^(\d{4})-(\d{2})-(\d{2})'
        . '(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?'
        . '(?:Z|[+-]\d{2}:\d{2}(?::\d{2})?)?)?$/';
    if (preg_match($pattern, $ts, $m) !== 1) {
        return false;
    }
    if (!checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
        return false;
    }
    if (isset($m[4]) && $m[4] !== '') {
        if ((int) $m[4] > 23 || (int) $m[5] > 59) {
            return false;
        }
        if (isset($m[6]) && $m[6] !== '' && (int) $m[6] > 59) {
            return false;
        }
    }
    return true;
}

/**
 * Normalisera API-svar till datapunkter med källa/enhet/kvalitet.
 *
 * Antagande (att verifiera, se DATA_SOURCES.md): SEK_per_kWh är exkl. moms.
 *
 * Ogiltiga rader hoppas över, precis som i Python: saknade fält,
 * icke-numeriskt pris, ogiltig tidsstämpel eller pris utanför
 * sanity-intervallet -10..100 kr/kWh.
 *
 * @param mixed $payload avkodad JSON (lista av rader med SEK_per_kWh/time_start)
 * @return array<int, array> datapunkter med samma nycklar som Python
 * @throws PriceDataUnavailable om svaret inte är en lista, är för
 *         stort (>200 rader) eller saknar giltiga datapunkter
 */
function parse_payload(mixed $payload, string $area): array
{
    if (!is_array($payload) || count($payload) > 200) {
        throw new PriceDataUnavailable('Ogiltigt svar från datakällan');
    }
    $points = [];
    foreach ($payload as $row) {
        if ($row instanceof stdClass) {
            $row = get_object_vars($row);
        }
        if (!is_array($row) || !array_key_exists('SEK_per_kWh', $row) || !array_key_exists('time_start', $row)) {
            continue;
        }
        $rawSek = $row['SEK_per_kWh'];
        if (is_bool($rawSek)) {
            $sek = $rawSek ? 1.0 : 0.0; // som Pythons float(True)/float(False)
        } elseif (is_int($rawSek) || is_float($rawSek) || (is_string($rawSek) && is_numeric($rawSek))) {
            $sek = (float) $rawSek;
        } else {
            continue;
        }
        $rawTs = $row['time_start'];
        if (!is_scalar($rawTs)) {
            continue;
        }
        $ts = substr((string) $rawTs, 0, 40);
        if (!eb_is_iso_timestamp($ts)) {
            continue;
        }
        // Sanity: ändligt pris inom rimligt intervall (-10..100 kr/kWh).
        if (!is_finite($sek) || $sek < -10 || $sek > 100) {
            continue;
        }
        $points[] = [
            'area' => $area,
            'ts' => $ts,
            'price_ore_per_kwh' => eb_price_round($sek * 100, 4),
            'source' => EB_PRICE_SOURCE_NAME,
            'unit' => 'öre/kWh',
            'currency' => 'SEK',
            'vat' => 'exkl. moms (verifierat 2026-12-30)',
            'quality' => 'ok',
        ];
    }
    if ($points === []) {
        throw new PriceDataUnavailable('Tomt eller ogiltigt svar från datakällan');
    }
    return $points;
}

/**
 * Hämta en dags priser via curl (timeout, max 1 MB, UA EnergyBridge).
 *
 * @param DateTimeInterface|string $day 'Y-m-d' eller DateTimeInterface
 * @return array<int, array> datapunkter från parse_payload()
 * @throws InvalidArgumentException vid ogiltigt elområde/datum
 * @throws PriceDataUnavailable vid nätverksfel, HTTP-fel, för stort
 *         svar eller ogiltig JSON — priser fabriceras aldrig
 */
function fetch_day(DateTimeInterface|string $day, string $area, float $timeout = 15.0): array
{
    $url = build_url($day, $area);

    $body = '';
    $tooLarge = false;
    $ch = curl_init($url);
    if ($ch === false) {
        throw new PriceDataUnavailable('Kunde inte hämta priser: curl kunde inte initieras');
    }
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => false,
        CURLOPT_TIMEOUT => max(1, (int) ceil($timeout)),
        CURLOPT_CONNECTTIMEOUT => max(1, (int) ceil($timeout)),
        CURLOPT_USERAGENT => EB_PRICE_USER_AGENT,
        CURLOPT_HTTPHEADER => ['Accept: application/json'],
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS => 5,
        // Läs högst 1 MB, som Pythons resp.read(1_000_000); avbryt däröver.
        CURLOPT_WRITEFUNCTION => static function ($ch, string $chunk) use (&$body, &$tooLarge): int {
            if (strlen($body) + strlen($chunk) > EB_PRICE_MAX_BYTES) {
                $tooLarge = true;
                return 0; // avbryt överföringen
            }
            $body .= $chunk;
            return strlen($chunk);
        },
    ]);
    $ok = curl_exec($ch);
    $curlError = curl_error($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);

    if ($tooLarge) {
        throw new PriceDataUnavailable('Kunde inte hämta priser: svaret är större än 1 MB');
    }
    if ($ok === false) {
        throw new PriceDataUnavailable("Kunde inte hämta priser: {$curlError}");
    }
    // Pythons urlopen kastar HTTPError vid 4xx/5xx; samma beteende här.
    if ($status < 200 || $status >= 300) {
        throw new PriceDataUnavailable("Kunde inte hämta priser: HTTP {$status}");
    }
    $payload = json_decode($body, true);
    if (json_last_error() !== JSON_ERROR_NONE) {
        throw new PriceDataUnavailable('Kunde inte hämta priser: ogiltig JSON (' . json_last_error_msg() . ')');
    }
    return parse_payload($payload, $area);
}

/**
 * Summering som Pythons inbyggda sum() för float (Neumaier/kompenserad
 * summering sedan Python 3.12). PHP:s array_sum är naiv och kan ge
 * 0,001 öre avvikelse i kvartilmedelvärden mot Python-facit.
 *
 * @param array<int, float> $vals
 */
function eb_price_sum(array $vals): float
{
    $sum = 0.0;
    $compensation = 0.0;
    foreach ($vals as $x) {
        $t = $sum + $x;
        if (abs($sum) >= abs($x)) {
            $compensation += ($sum - $t) + $x;
        } else {
            $compensation += ($x - $t) + $sum;
        }
        $sum = $t;
    }
    return $sum + $compensation;
}

/**
 * Sammanfatta datapunkter: antal, medel, min/max och kvartilmedelvärden.
 * Samma nycklar och avrundning som Pythons summarize().
 *
 * @param array<int, array> $points datapunkter från parse_payload()
 * @throws PriceDataUnavailable om det saknas datapunkter
 */
function summarize(array $points): array
{
    $vals = [];
    foreach ($points as $point) {
        $vals[] = (float) $point['price_ore_per_kwh'];
    }
    if ($vals === []) {
        throw new PriceDataUnavailable('Inga datapunkter att sammanfatta');
    }
    $srt = $vals;
    sort($srt);
    $n = count($vals);
    $quartileCount = max(1, intdiv($n, 4));
    $cheapQ = array_slice($srt, 0, $quartileCount);
    $expQ = array_slice($srt, -$quartileCount);
    return [
        'count' => $n,
        'mean_ore' => eb_price_round(eb_price_sum($vals) / $n, 3),
        'min_ore' => eb_price_round(min($vals), 3),
        'max_ore' => eb_price_round(max($vals), 3),
        'cheap_quartile_mean_ore' => eb_price_round(eb_price_sum($cheapQ) / count($cheapQ), 3),
        'expensive_quartile_mean_ore' => eb_price_round(eb_price_sum($expQ) / count($expQ), 3),
    ];
}

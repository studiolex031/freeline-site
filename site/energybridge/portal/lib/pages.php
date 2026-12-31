<?php
/**
 * EnergyBridge portal — sidrenderare.
 *
 * Varje funktion returnerar en HTML-sträng (innehållet till layout())
 * och tar emot färdig data som arrayer — ingen DB-åtkomst här.
 * Dataformer är avsiktligt toleranta: vanliga nyckelalias accepteras
 * (t.ex. annual_kr / yearly_cost_kr / total_kr).
 *
 * Ärlighetsregler: inga påhittade besparingar eller kundantal,
 * testdata märks alltid TESTDATA, Premium är 29 kr/mån inkl. moms
 * med 14 dagar gratis, jämförelseresultatet märks Reklam med öppna
 * rankningskriterier, och ersättning till mäklarföretaget redovisas
 * öppet enligt avtal.
 */

declare(strict_types=1);

require_once __DIR__ . '/view.php';

/** Hämta första satta värdet bland nycklar i en array (eller objekt). */
function eb_val($data, array $keys, $default = null)
{
    if (is_object($data)) {
        $data = get_object_vars($data);
    }
    if (!is_array($data)) {
        return $default;
    }
    foreach ($keys as $key) {
        if (isset($data[$key]) && $data[$key] !== '' && $data[$key] !== null) {
            return $data[$key];
        }
    }
    return $default;
}

/** Är datan märkt som testdata? */
function eb_is_test($data): bool
{
    if (is_object($data)) {
        $data = get_object_vars($data);
    }
    if (!is_array($data)) {
        return false;
    }
    foreach (['testdata', 'is_test', 'is_test_data', 'test', 'demo'] as $key) {
        if (!empty($data[$key])) {
            return true;
        }
    }
    $source = strtolower((string) eb_val($data, ['source', 'kalla', 'origin', 'data_quality'], ''));
    return $source === 'test' || $source === 'testdata' || $source === 'demo';
}

function eb_test_badge($data): string
{
    return eb_is_test($data) ? ' ' . badge('TESTDATA', 'test') : '';
}

/** Formatera tal svenskt: 1 234,5. Null/icke-numeriskt → tankstreck. */
function eb_num($value, int $decimals = 0): string
{
    if ($value === null || $value === '' || !is_numeric($value)) {
        return '–';
    }
    return number_format((float) $value, $decimals, ',', ' ');
}

function eb_kr($value, int $decimals = 0): string
{
    return is_numeric($value) ? eb_num($value, $decimals) . ' kr' : '–';
}

function eb_ore($value, int $decimals = 1): string
{
    return is_numeric($value) ? eb_num($value, $decimals) . ' öre/kWh' : '–';
}

/** Datum/tid läsbart, annars råvärdet escapat av anroparen. */
function eb_date($value): string
{
    if ($value === null || $value === '') {
        return '–';
    }
    if (is_numeric($value)) {
        return date('Y-m-d H:i', (int) $value);
    }
    $ts = strtotime((string) $value);
    return $ts ? date('Y-m-d H:i', $ts) : (string) $value;
}

/** Premiumpris normaliserat till text som alltid innehåller "29 kr". */
function eb_premium_price_text($price): string
{
    if (is_numeric($price)) {
        return eb_num($price) . ' kr/mån inkl. moms';
    }
    if (is_string($price) && trim($price) !== '') {
        return trim($price);
    }
    return '29 kr/mån inkl. moms';
}

/** Pris i öre/kWh ur en punkt/offer med olika nyckelformer. */
function eb_price_ore($row)
{
    $ore = eb_val($row, ['price_ore', 'ore_per_kwh', 'ore', 'pris_ore']);
    if (is_numeric($ore)) {
        return (float) $ore;
    }
    $sek = eb_val($row, ['SEK_per_kWh', 'sek_per_kwh', 'price_sek', 'pris_sek']);
    if (is_numeric($sek)) {
        return (float) $sek * 100;
    }
    return null;
}

/* ------------------------------------------------------------------ */
/* Startsida                                                           */
/* ------------------------------------------------------------------ */

/**
 * $prices: assoc elområde => sammanfattning (avg_ore/min_ore/max_ore …)
 *          eller lista av sådana med 'area'. Kan vara tom.
 * $premiumPrice: t.ex. 29 eller "29 kr/mån inkl. moms".
 */
function page_home($prices, $premiumPrice): string
{
    $areas = ['SE1' => 'Luleå', 'SE2' => 'Sundsvall', 'SE3' => 'Stockholm', 'SE4' => 'Malmö'];
    $byArea = [];
    if (is_array($prices)) {
        foreach ($prices as $key => $row) {
            if (is_string($key) && isset($areas[strtoupper($key)])) {
                $byArea[strtoupper($key)] = $row;
            } elseif (is_array($row)) {
                $area = strtoupper((string) eb_val($row, ['area', 'elomrade', 'zone'], ''));
                if (isset($areas[$area])) {
                    $byArea[$area] = $row;
                }
            }
        }
    }

    $cards = '';
    foreach ($areas as $area => $city) {
        $row = $byArea[$area] ?? null;
        $avg = $row !== null ? eb_price_ore($row) ?? eb_val($row, ['avg_ore', 'average_ore', 'snitt_ore']) : null;
        $min = $row !== null ? eb_val($row, ['min_ore', 'lowest_ore', 'lagsta_ore']) : null;
        $max = $row !== null ? eb_val($row, ['max_ore', 'highest_ore', 'hogsta_ore']) : null;
        $cards .= '<div class="card"><p class="eyebrow">' . esc($area) . ' · ' . esc($city)
            . eb_test_badge($row) . '</p>';
        if ($avg !== null && is_numeric($avg)) {
            $cards .= price_plate(eb_num($avg, 1), 'öre/kWh i snitt idag');
            if (is_numeric($min) || is_numeric($max)) {
                $cards .= '<p class="muted">Lägst ' . esc(eb_ore($min))
                    . ' · Högst ' . esc(eb_ore($max)) . '</p>';
            }
        } else {
            $cards .= '<p class="muted">Dagens priser hämtas — se elprissidan för '
                . esc($area) . '.</p>';
        }
        $cards .= '<p><a href="elpriser.php?area=' . esc($area) . '">Se priser för '
            . esc($area) . '</a></p></div>';
    }

    return '<section class="hero"><p class="dateline">SE1–SE4 · Hela Sverige</p>'
        . '<h1>Billigare <em>el.</em><br>Mer kvar till livet.</h1>'
        . '<p class="lede">Jämför ditt elavtal gratis — vi räknar på din '
        . '<strong>verkliga totalkostnad</strong> och rankar <strong>billigast för dig '
        . 'först</strong>. Aldrig efter ersättningen.</p>'
        . '<div class="actions"><a class="btn" href="jamfor.php">Se vad du kan spara — gratis</a>'
        . '<a class="btn ghost" href="elpriser.php">Se dagens elpriser</a></div>'
        . '<p class="microtrust">Gratis att jämföra · Inget kort · Inga automatiska byten</p>'
        . '<div class="trust"><span>Transparent beräkning</span>'
        . '<span>Källa, datum &amp; elområde på varje pris</span>'
        . '<span>SE1–SE4 · hela Sverige</span></div></section>'
        . '<h2>Dagens elpris i ditt område</h2>'
        . '<div class="grid">' . $cards . '</div>'
        . '<p class="muted">Spotpriser exkl. påslag, elnät, energiskatt och moms om inget '
        . 'annat anges. Elpriser från <a href="https://www.elprisetjustnu.se" rel="noopener">'
        . 'Elpriset just nu.se</a>.</p>'
        . '<div class="grid">'
        . '<div class="card"><p class="eyebrow">Så fungerar det</p><h3>Tre steg, du behåller kontrollen</h3>'
        . '<p>Berätta om ditt avtal, se din årskostnad uppdelad med öppna antaganden, '
        . 'och välj själv om du vill byta. Inget byts automatiskt.</p>'
        . '<p><a href="jamfor.php">Starta jämförelsen</a></p></div>'
        . '<div class="card"><p class="eyebrow">Premium · Bevakning</p><h3>Slipp bevaka själv</h3>'
        . '<p>Vi säger till när det lönar sig att agera — '
        . esc(eb_premium_price_text($premiumPrice)) . ', 14 dagar gratis.</p>'
        . '<p><a href="premium.php">Läs om Premium</a></p></div>'
        . '<div class="card"><p class="eyebrow">Partner &amp; företag</p><h3>Hjälp andra spara</h3>'
        . '<p>Fastighetsmäklare och partners får egen länk och QR-kod. Ersättning enligt '
        . 'avtal, öppet redovisad för kunden.</p>'
        . '<p><a href="partners.php">Bli partner</a> · <a href="foretag.php">För företag</a></p></div>'
        . '</div>';
}

/* ------------------------------------------------------------------ */
/* Elpriser                                                            */
/* ------------------------------------------------------------------ */

/**
 * $area: "SE1".."SE4". $summary: avg/min/max (+ tider, datum, testdata).
 * $points: lista av prispunkter (time_start/time + price_ore/SEK_per_kWh).
 */
function page_elpriser($area, $summary, $points): string
{
    $area = strtoupper(trim((string) $area)) ?: 'SE3';
    $cities = ['SE1' => 'Luleå', 'SE2' => 'Sundsvall', 'SE3' => 'Stockholm', 'SE4' => 'Malmö'];
    $city = $cities[$area] ?? '';

    $tabs = '<div class="actions" style="margin:18px 0">';
    foreach ($cities as $code => $name) {
        $class = ($code === $area) ? 'btn small' : 'btn small ghost';
        $tabs .= '<a class="' . $class . '" href="elpriser.php?area=' . esc($code) . '">'
            . esc($code) . ' · ' . esc($name) . '</a>';
    }
    $tabs .= '</div>';

    $avg = eb_val($summary, ['avg_ore', 'average_ore', 'snitt_ore']) ?? eb_price_ore($summary);
    $min = eb_val($summary, ['min_ore', 'lowest_ore', 'lagsta_ore']);
    $max = eb_val($summary, ['max_ore', 'highest_ore', 'hogsta_ore']);
    $minTime = eb_val($summary, ['min_time', 'cheapest_time', 'lagsta_tid']);
    $maxTime = eb_val($summary, ['max_time', 'most_expensive_time', 'hogsta_tid']);
    $date = eb_val($summary, ['date', 'datum', 'day']);

    $stats = '<div class="grid">'
        . '<div class="card"><p class="eyebrow">Snittpris</p>'
        . price_plate(is_numeric($avg) ? eb_num($avg, 1) : '–', 'öre/kWh') . '</div>'
        . '<div class="card"><p class="eyebrow">Lägsta pris</p>'
        . price_plate(is_numeric($min) ? eb_num($min, 1) : '–', 'öre/kWh',
            $minTime ? 'kl. ' . eb_date($minTime) : '') . '</div>'
        . '<div class="card"><p class="eyebrow">Högsta pris</p>'
        . price_plate(is_numeric($max) ? eb_num($max, 1) : '–', 'öre/kWh',
            $maxTime ? 'kl. ' . eb_date($maxTime) : '') . '</div>'
        . '</div>';

    $rows = [];
    if (is_array($points)) {
        foreach ($points as $point) {
            $time = eb_val($point, ['time_start', 'time', 'hour', 'tid', 'start']);
            $end = eb_val($point, ['time_end', 'end', 'slut']);
            $label = $time !== null ? eb_date($time) : '–';
            if ($end !== null) {
                $label .= ' – ' . eb_date($end);
            }
            $rows[] = [$label, eb_ore(eb_price_ore($point))];
        }
    }
    $table = data_table(['Tid', 'Spotpris'], $rows,
        'Inga prispunkter att visa för ' . $area . ' just nu. Försök igen om en stund.');

    return '<p class="eyebrow">Elpriser · ' . esc($area) . ($city ? ' · ' . esc($city) : '')
        . eb_test_badge($summary) . '</p>'
        . '<h1>Elpriser i <em>' . esc($area) . '</em></h1>'
        . '<p class="lede">Kvartspriser för elområde ' . esc($area)
        . ($date ? ' den ' . esc(eb_date($date)) : ' idag')
        . '. Spotpris exkl. elhandlarens påslag, elnät, energiskatt och moms.</p>'
        . $tabs . $stats . $table
        . '<p class="muted">Elpriser från <a href="https://www.elprisetjustnu.se" rel="noopener">'
        . 'Elpriset just nu.se</a>. Priset du betalar beror också på ditt avtal — '
        . '<a href="jamfor.php">jämför ditt avtal gratis</a>.</p>';
}

/* ------------------------------------------------------------------ */
/* Jämför                                                              */
/* ------------------------------------------------------------------ */

/** $values: förifyllda fältvärden. $error: felmeddelande eller null. */
function page_jamfor_form($csrf, $values, $error): string
{
    $v = is_array($values) ? $values : [];
    $areas = ['' => 'Välj elområde (eller ange postnummer)', 'SE1' => 'SE1 — Luleå',
        'SE2' => 'SE2 — Sundsvall', 'SE3' => 'SE3 — Stockholm', 'SE4' => 'SE4 — Malmö'];
    $contractTypes = ['' => 'Vet inte / annat', 'rorligt' => 'Rörligt (månadssnitt)',
        'timpris' => 'Timpris/kvartspris', 'fast' => 'Fast pris',
        'anvisat' => 'Anvisningspris (inget aktivt val)'];

    return '<p class="eyebrow">Jämför avtal</p>'
        . '<h1>Vad kostar din el <em>egentligen?</em></h1>'
        . '<p class="lede">Fyll i dina uppgifter så räknar vi på din uppskattade '
        . 'årskostnad och rankar alternativen billigast för dig först. '
        . 'Gratis, inget konto krävs och inget byts automatiskt.</p>'
        . alert_box($error, 'error')
        . '<div class="form-card wide"><form method="post" action="jamfor.php">'
        . csrf_field($csrf)
        . field_text('postcode', 'Postnummer', $v['postcode'] ?? '', [
            'placeholder' => '123 45', 'autocomplete' => 'postal-code',
            'help' => 'Används för att hitta ditt elområde.'])
        . field_select('area', 'Elområde', $areas, $v['area'] ?? '')
        . field_number('annual_kwh', 'Årsförbrukning (kWh)', $v['annual_kwh'] ?? '', [
            'min' => 0, 'step' => 100, 'required' => true,
            'help' => 'Står på din elräkning. Lägenhet ca 2 000 kWh, villa med elvärme ofta 15 000–25 000 kWh.'])
        . field_text('current_supplier', 'Nuvarande elhandlare', $v['current_supplier'] ?? '', [
            'placeholder' => 'T.ex. ditt nuvarande bolag'])
        . field_select('contract_type', 'Avtalstyp idag', $contractTypes, $v['contract_type'] ?? '')
        . field_number('current_price_ore', 'Ditt pris idag (öre/kWh, inkl. moms om du vet)',
            $v['current_price_ore'] ?? '', ['min' => 0, 'step' => '0.1'])
        . field_number('monthly_fee_kr', 'Fast månadsavgift idag (kr)', $v['monthly_fee_kr'] ?? '', [
            'min' => 0, 'step' => '1'])
        . '<button class="btn" type="submit">Räkna på min årskostnad — gratis</button>'
        . '<p class="muted">Beräkningen är en uppskattning med öppna antaganden. '
        . 'Resultatet kan innehålla reklamlänkar, alltid märkta Reklam, och rankningen '
        . 'styrs av din uppskattade totalkostnad — inte av ersättning till oss.</p>'
        . '</form></div>';
}

/**
 * $result: ['offers'=>[...], 'current_annual_kr'=>.., 'assumptions'=>[..],
 *           'area'=>.., 'annual_kwh'=>.., 'testdata'=>bool]
 * Offer: supplier/name, annual_kr, price_ore, monthly_fee_kr,
 *        contract_type, url, sponsored, testdata.
 */
function page_jamfor_result($result): string
{
    $offers = eb_val($result, ['alternatives_ranked_by_customer_cost', 'offers', 'alternatives', 'results', 'avtal'], []);
    if (!is_array($offers)) {
        $offers = [];
    }
    $currentAnnual = eb_val($result, ['current_annual_kr', 'current_yearly_kr', 'nuvarande_arskostnad'])
        ?? eb_val($result['current'] ?? [], ['total_kr']);
    $assumptions = eb_val($result, ['assumptions', 'antaganden'], []);
    $area = eb_val($result, ['area', 'elomrade']);
    $kwh = eb_val($result, ['annual_kwh', 'kwh']);

    $html = '<p class="eyebrow">Jämförelseresultat' . eb_test_badge($result) . '</p>'
        . '<h1>Billigast för dig <em>först</em></h1>'
        . '<p>' . badge('Reklam', 'reklam') . '</p>'
        . '<p class="lede">Resultatet nedan innehåller reklamlänkar. '
        . '<strong>Rankningskriterier:</strong> alternativen rankas efter din '
        . 'uppskattade totalkostnad per år, lägst först, utifrån förbrukning'
        . ($kwh ? ' (' . esc(eb_num($kwh)) . ' kWh/år)' : '')
        . ($area ? ' och elområde ' . esc($area) : '')
        . '. Ersättning till EnergyBridge påverkar aldrig rankningen. '
        . 'Priser och villkor kan ändras hos elhandlaren — kontrollera alltid '
        . 'det aktuella erbjudandet innan du tecknar.</p>';

    if (is_numeric($currentAnnual)) {
        $html .= '<div class="card"><p class="eyebrow">Din uppskattade årskostnad idag</p>'
            . price_plate(eb_num($currentAnnual), 'kr/år',
                'Uppskattning utifrån uppgifterna du angav — din verkliga kostnad beror på förbrukning och prisutveckling.')
            . '</div>';
    }

    if ($offers === []) {
        $html .= alert_box('Vi hittade inga alternativ att visa just nu. '
            . 'Kontrollera uppgifterna och försök igen.', 'warning')
            . '<p><a class="btn" href="jamfor.php">Tillbaka till jämförelsen</a></p>';
    }

    $rank = 0;
    foreach ($offers as $offer) {
        $rank++;
        $supplier = eb_val($offer, ['supplier', 'name', 'company', 'elhandlare'], 'Okänd elhandlare');
        $annual = eb_val($offer, ['annual_kr', 'yearly_cost_kr', 'total_kr', 'arskostnad_kr', 'annual_cost']);
        $monthly = eb_val($offer, ['monthly_kr', 'monthly_cost_kr']);
        if (!is_numeric($monthly) && is_numeric($annual)) {
            $monthly = (float) $annual / 12;
        }
        $fee = eb_val($offer, ['monthly_fee_kr', 'fee_kr', 'manadsavgift_kr']);
        $type = eb_val($offer, ['contract_type', 'type', 'avtalstyp']);
        $url = eb_val($offer, ['url', 'link', 'href']);
        $saving = null;
        if (is_numeric($currentAnnual) && is_numeric($annual)) {
            $saving = (float) $currentAnnual - (float) $annual;
        }

        $html .= '<div class="card offer"><div class="offer-head">'
            . '<h3>' . $rank . '. ' . esc($supplier) . eb_test_badge($offer) . '</h3>'
            . badge('Reklam', 'reklam') . '</div>';
        if (is_numeric($annual)) {
            $html .= price_plate(eb_num($annual), 'kr/år uppskattat',
                is_numeric($monthly) ? 'ca ' . eb_kr($monthly) . '/mån i snitt' : '');
        }
        $details = [];
        if ($type) {
            $details[] = 'Avtalstyp: ' . $type;
        }
        $ore = eb_price_ore($offer);
        if ($ore !== null) {
            $details[] = 'Energipris: ' . eb_ore($ore);
        }
        if (is_numeric($fee)) {
            $details[] = 'Fast avgift: ' . eb_kr($fee, 2) . '/mån';
        }
        if ($details !== []) {
            $html .= '<p class="muted">' . esc(implode(' · ', $details)) . '</p>';
        }
        if ($saving !== null) {
            $html .= $saving > 0
                ? '<p>Uppskattad skillnad mot idag: <strong>' . esc(eb_kr($saving))
                    . '/år lägre</strong> enligt antagandena nedan. Det är en uppskattning, '
                    . 'inte ett löfte — verklig besparing beror på priser och förbrukning.</p>'
                : '<p>Detta alternativ är enligt uppskattningen inte billigare än ditt '
                    . 'nuvarande avtal.</p>';
        }
        if ($url) {
            $html .= '<p><a class="btn secondary" href="' . esc($url)
                . '" rel="sponsored noopener">Till erbjudandet hos ' . esc($supplier)
                . '</a></p><p class="muted">Reklamlänk: EnergyBridge kan få ersättning '
                . 'enligt avtal om du tecknar via länken. Det påverkar inte rankningen '
                . 'och kostar dig inget extra.</p>';
        }
        $html .= '</div>';
    }

    if (is_array($assumptions) && $assumptions !== []) {
        $html .= '<h2>Antaganden</h2><div class="card"><ul>';
        foreach ($assumptions as $assumption) {
            $html .= '<li>' . esc(is_array($assumption)
                ? eb_val($assumption, ['text', 'label'], '') : $assumption) . '</li>';
        }
        $html .= '</ul></div>';
    }

    $html .= '<p class="muted">Inget avtal byts automatiskt. Vill du byta gör du det '
        . 'själv hos elhandlaren efter ditt uttryckliga val. '
        . '<a href="jamfor.php">Gör en ny jämförelse</a> · '
        . '<a href="premium.php">Bevaka priserna med Premium</a></p>';

    return $html;
}

/* ------------------------------------------------------------------ */
/* Premium                                                             */
/* ------------------------------------------------------------------ */

/** $price: 29 eller text. $user: inloggad användare eller null. */
function page_premium($price, $user): string
{
    $priceText = eb_premium_price_text($price);
    $sub = $user ? eb_val($user, ['subscription', 'premium', 'sub']) : null;
    $isPremium = $user && (eb_val($user, ['is_premium', 'premium_active'])
        || (is_array($sub) && in_array(strtolower((string) eb_val($sub, ['status'], '')),
            ['active', 'trialing', 'trial'], true)));

    $cta = '';
    if ($isPremium) {
        $cta = alert_box('Premium är aktivt på ditt konto. Du hanterar det under Konto.', 'success')
            . '<p><a class="btn" href="dashboard.php">Till mitt konto</a> '
            . '<a class="btn ghost" href="premium-avsluta.php">Avsluta Premium</a></p>';
    } elseif ($user) {
        $cta = '<form method="post" action="premium.php">'
            . '<button class="btn" type="submit">Starta 14 dagar gratis</button></form>'
            . '<p class="muted">Efter provperioden kostar Premium ' . esc($priceText)
            . ' tills du avslutar. Du kan avsluta när som helst under Konto.</p>';
    } else {
        $cta = '<div class="actions"><a class="btn" href="register.php">Starta 14 dagar gratis</a>'
            . '<a class="btn ghost" href="login.php">Logga in</a></div>'
            . '<p class="muted">Skapa ett gratis konto för att starta provperioden.</p>';
    }

    return '<p class="eyebrow">Premium · Bevakning</p>'
        . '<h1>Slipp bevaka <em>själv</em></h1>'
        . '<p class="lede">EnergyBridge Premium bevakar ditt elavtal och säger till '
        . 'när det lönar sig att agera — så att du slipper följa priserna varje dag.</p>'
        . '<div class="grid-2"><div class="card">'
        . price_plate($priceText, '',
            '14 dagar gratis först. Avsluta när som helst — ingen bindningstid.')
        . $cta . '</div>'
        . '<div class="card"><h3>Det ingår</h3><ul>'
        . '<li>Bevakning av ditt avtal och elområde SE1–SE4</li>'
        . '<li>Notis när ett byte eller en åtgärd kan löna sig</li>'
        . '<li>Historik över dina jämförelser och analyser</li>'
        . '<li>Inga automatiska byten — du godkänner alltid själv</li>'
        . '</ul><p class="muted">Vi lovar ingen bestämd besparing: utfallet beror på '
        . 'priser, förbrukning och ditt nuvarande avtal.</p></div></div>'
        . '<div class="band"><p class="eyebrow">Vänta smart. Betala mindre.</p>'
        . '<h2>14 dagar gratis, sedan <em>' . esc($priceText) . '</em></h2>'
        . '<p>Ångerrätt och villkor framgår vid köpet och i din orderbekräftelse. '
        . 'Frågor? Mejla <a href="mailto:freeline031@gmail.com">freeline031@gmail.com</a>.</p></div>';
}

/** $sub: prenumerationsdata (status, current_period_end, price …). */
function page_premium_avsluta($csrf, $sub): string
{
    $status = eb_val($sub, ['status']);
    $periodEnd = eb_val($sub, ['current_period_end', 'period_end', 'ends_at', 'giltig_till']);
    $trialEnd = eb_val($sub, ['trial_end', 'trial_ends_at']);

    $info = '';
    if ($status) {
        $info .= '<p>Status: <strong>' . esc($status) . '</strong></p>';
    }
    if ($trialEnd) {
        $info .= '<p>Provperioden pågår till ' . esc(eb_date($trialEnd)) . '.</p>';
    }
    if ($periodEnd) {
        $info .= '<p>Nuvarande period gäller till ' . esc(eb_date($periodEnd))
            . '. Avslutar du nu behåller du Premium till periodens slut och '
            . 'ingen ny period debiteras.</p>';
    }

    return '<p class="eyebrow">Premium</p>'
        . '<h1>Avsluta <em>Premium</em></h1>'
        . '<div class="form-card"><div class="card" style="border:0;box-shadow:none;padding:0;background:none">'
        . $info
        . '<p>Premium kostar 29 kr/mån inkl. moms efter 14 dagar gratis. '
        . 'Du kan starta igen när som helst. Ditt konto och dina sparade '
        . 'uppgifter finns kvar även om du avslutar Premium.</p>'
        . '<form method="post" action="premium-avsluta.php">'
        . csrf_field($csrf)
        . form_field('confirm', 'Ja, jag vill avsluta Premium', [
            'type' => 'checkbox', 'required' => true])
        . '<button class="btn danger" type="submit">Bekräfta avslut</button>'
        . '</form><p><a href="dashboard.php">Behåll Premium — tillbaka till kontot</a></p>'
        . '</div></div>';
}

/* ------------------------------------------------------------------ */
/* Partners & mäklare                                                  */
/* ------------------------------------------------------------------ */

function page_partners($csrf): string
{
    return '<p class="eyebrow">Partnernätverk</p>'
        . '<h1>Hjälp dina kunder spara — <em>och tjäna på det</em></h1>'
        . '<p class="lede">Som partner får du en egen länk och QR-kod till '
        . 'EnergyBridge. Dina kunder jämför sitt elavtal gratis och rankas '
        . 'billigast för dem först. Ersättning utgår enligt avtal och '
        . 'redovisas öppet för kunden.</p>'
        . '<div class="grid">'
        . '<div class="card"><h3>Egen länk &amp; QR-kod</h3><p>Dela i butik, '
        . 'nyhetsbrev eller vid kundmötet. Statistiken ser du i partnerpanelen.</p></div>'
        . '<div class="card"><h3>Öppen ersättning</h3><p>Ersättning enligt avtal, '
        . 'öppet redovisad för kunden. Rankningen styrs alltid av kundens '
        . 'uppskattade totalkostnad — aldrig av ersättningen.</p></div>'
        . '<div class="card"><h3>Ingen kostnad att börja</h3><p>Ansökan är gratis '
        . 'och utan bindning. Vi återkommer via mejl — allt skriftligt.</p></div>'
        . '</div>'
        . '<h2>Ansök om partnerskap</h2>'
        . '<div class="form-card wide"><form method="post" action="partners.php">'
        . csrf_field($csrf)
        . field_text('company', 'Företag / verksamhet', '', ['required' => true, 'autocomplete' => 'organization'])
        . field_text('name', 'Kontaktperson', '', ['required' => true, 'autocomplete' => 'name'])
        . field_email('email', 'E-post', '', ['required' => true])
        . field_text('phone', 'Telefon (frivilligt)', '', ['autocomplete' => 'tel'])
        . field_text('website', 'Webbplats (frivilligt)', '', ['placeholder' => 'https://…'])
        . field_textarea('message', 'Berätta kort om din verksamhet', '', ['rows' => 4])
        . form_field('consent', 'Jag godkänner att EnergyBridge kontaktar mig via mejl om partnerskapet.', [
            'type' => 'checkbox', 'required' => true])
        . '<button class="btn" type="submit">Skicka ansökan</button>'
        . '<p class="muted">Fastighetsmäklare? Se <a href="maklare.php">sidan för mäklare</a>. '
        . 'Frågor: <a href="mailto:freeline031@gmail.com">freeline031@gmail.com</a></p>'
        . '</form></div>';
}

function page_maklare($csrf): string
{
    return '<p class="eyebrow">För fastighetsmäklare</p>'
        . '<h1>En bra start i nya hemmet — <em>billigare el från dag ett</em></h1>'
        . '<p class="lede">Ge köpare och säljare en gratis jämförelse av elavtalet '
        . 'inför flytten, så att de slipper det dyra anvisningspriset. Du får egen '
        . 'länk och QR-kod att lägga i objektsbeskrivningen eller välkomstpaketet.</p>'
        . '<div class="grid">'
        . '<div class="card"><h3>För kunden</h3><p>Gratis jämförelse på några minuter, '
        . 'billigast för kunden först, inga automatiska byten. Kunden väljer själv.</p></div>'
        . '<div class="card"><h3>För mäklarföretaget</h3><p>Ersättning till '
        . 'mäklarföretaget enligt avtal, öppet redovisad för kunden. Belopp och '
        . 'villkor fastställs i partneravtalet innan start.</p></div>'
        . '<div class="card"><h3>Enkelt att komma igång</h3><p>Ansök nedan så återkommer '
        . 'vi via mejl med avtal, länk och QR-kod. Ingen kostnad, ingen bindning.</p></div>'
        . '</div>'
        . '<h2>Ansök som mäklarpartner</h2>'
        . '<div class="form-card wide"><form method="post" action="maklare.php">'
        . csrf_field($csrf)
        . field_text('company', 'Mäklarföretag', '', ['required' => true, 'autocomplete' => 'organization'])
        . field_text('name', 'Kontaktperson', '', ['required' => true, 'autocomplete' => 'name'])
        . field_email('email', 'E-post', '', ['required' => true])
        . field_text('phone', 'Telefon (frivilligt)', '', ['autocomplete' => 'tel'])
        . field_text('city', 'Ort / verksamhetsområde', '')
        . field_textarea('message', 'Meddelande (frivilligt)', '', ['rows' => 4])
        . form_field('consent', 'Jag godkänner att EnergyBridge kontaktar mig via mejl om mäklarpartnerskapet.', [
            'type' => 'checkbox', 'required' => true])
        . '<button class="btn" type="submit">Skicka ansökan</button>'
        . '<p class="muted">Ersättning till mäklarföretaget enligt avtal, öppet '
        . 'redovisad för kunden. Rankningen i jämförelsen styrs av kundens '
        . 'uppskattade totalkostnad, aldrig av ersättningen.</p>'
        . '</form></div>';
}

/* ------------------------------------------------------------------ */
/* Företag                                                             */
/* ------------------------------------------------------------------ */

/** $properties: lista av fastigheter (name, address, area, annual_kwh …). */
function page_foretag($csrf, $properties): string
{
    $rows = [];
    if (is_array($properties)) {
        foreach ($properties as $property) {
            $rows[] = [
                eb_val($property, ['name', 'property_name', 'fastighet'], '–')
                    . (eb_is_test($property) ? ' (TESTDATA)' : ''),
                eb_val($property, ['address', 'adress'], '–'),
                eb_val($property, ['area', 'elomrade'], '–'),
                is_numeric(eb_val($property, ['annual_kwh', 'kwh']))
                    ? eb_num(eb_val($property, ['annual_kwh', 'kwh'])) . ' kWh' : '–',
                is_numeric(eb_val($property, ['annual_cost_kr', 'cost_kr', 'arskostnad_kr']))
                    ? eb_kr(eb_val($property, ['annual_cost_kr', 'cost_kr', 'arskostnad_kr'])) : '–',
            ];
        }
    }

    $areas = ['' => 'Välj elområde', 'SE1' => 'SE1 — Luleå', 'SE2' => 'SE2 — Sundsvall',
        'SE3' => 'SE3 — Stockholm', 'SE4' => 'SE4 — Malmö'];

    return '<p class="eyebrow">Företag &amp; fastigheter</p>'
        . '<h1>Lägre energikostnad <em>för fastigheten</em></h1>'
        . '<p class="lede">Fastighetsregister och kostnadsanalys per period för '
        . 'småföretag, BRF:er och förvaltare. Se var kostnaderna finns innan '
        . 'du förhandlar eller byter avtal.</p>'
        . '<h2>Dina fastigheter</h2>'
        . data_table(['Fastighet', 'Adress', 'Elområde', 'Förbrukning/år', 'Kostnad/år'],
            $rows, 'Inga fastigheter registrerade ännu. Lägg till den första nedan.')
        . '<h2>Lägg till fastighet</h2>'
        . '<div class="form-card wide"><form method="post" action="foretag.php">'
        . csrf_field($csrf)
        . field_text('company', 'Företag / BRF', '', ['autocomplete' => 'organization'])
        . field_text('property_name', 'Fastighetens namn', '', ['required' => true])
        . field_text('address', 'Adress', '', ['autocomplete' => 'street-address'])
        . field_text('postcode', 'Postnummer', '', ['autocomplete' => 'postal-code'])
        . field_select('area', 'Elområde', $areas)
        . field_number('annual_kwh', 'Årsförbrukning (kWh)', '', ['min' => 0, 'step' => 100])
        . field_text('current_supplier', 'Nuvarande elhandlare', '')
        . '<button class="btn" type="submit">Spara fastighet</button>'
        . '<p class="muted">Analysen är ett beslutsunderlag, inte en certifierad '
        . 'energikartläggning. Frågor: <a href="mailto:freeline031@gmail.com">freeline031@gmail.com</a></p>'
        . '</form></div>';
}

/* ------------------------------------------------------------------ */
/* Konto: inloggning, registrering, lösenord                           */
/* ------------------------------------------------------------------ */

function page_login($csrf, $error): string
{
    return '<p class="eyebrow">Konto</p><h1>Välkommen <em>tillbaka</em></h1>'
        . alert_box($error, 'error')
        . '<div class="form-card"><form method="post" action="login.php">'
        . csrf_field($csrf)
        . field_email('email', 'E-post', '', ['required' => true])
        . field_password('password', 'Lösenord', ['required' => true])
        . '<button class="btn" type="submit">Logga in</button>'
        . '<p><a href="forgot.php">Glömt lösenordet?</a> · '
        . 'Ny här? <a href="register.php">Skapa gratis konto</a></p>'
        . '</form></div>';
}

function page_register($csrf, $error): string
{
    return '<p class="eyebrow">Konto</p><h1>Skapa gratis <em>konto</em></h1>'
        . '<p class="lede">Spara dina jämförelser och starta Premium med '
        . '14 dagar gratis — sedan 29 kr/mån inkl. moms om du fortsätter.</p>'
        . alert_box($error, 'error')
        . '<div class="form-card"><form method="post" action="register.php">'
        . csrf_field($csrf)
        . field_text('name', 'Namn', '', ['required' => true, 'autocomplete' => 'name'])
        . field_email('email', 'E-post', '', ['required' => true])
        . field_password('password', 'Lösenord', [
            'required' => true, 'autocomplete' => 'new-password',
            'help' => 'Minst 10 tecken. Använd ett lösenord du inte använder någon annanstans.'])
        . field_password('password_confirm', 'Upprepa lösenordet', [
            'required' => true, 'autocomplete' => 'new-password'])
        . form_field('consent', 'Jag godkänner villkoren och har läst integritetspolicyn.', [
            'type' => 'checkbox', 'required' => true])
        . '<button class="btn" type="submit">Skapa konto</button>'
        . '<p class="muted">Läs hur vi hanterar dina uppgifter i '
        . '<a href="/integritet/">integritetspolicyn</a>. '
        . 'Redan konto? <a href="login.php">Logga in</a></p>'
        . '</form></div>';
}

function page_forgot($csrf): string
{
    return '<p class="eyebrow">Konto</p><h1>Glömt <em>lösenordet?</em></h1>'
        . '<p class="lede">Ange din e-post så skickar vi en länk för att välja '
        . 'ett nytt lösenord. Länken gäller under begränsad tid.</p>'
        . '<div class="form-card"><form method="post" action="forgot.php">'
        . csrf_field($csrf)
        . field_email('email', 'E-post', '', ['required' => true])
        . '<button class="btn" type="submit">Skicka återställningslänk</button>'
        . '<p><a href="login.php">Tillbaka till inloggningen</a></p>'
        . '</form></div>';
}

function page_reset($csrf, $token): string
{
    return '<p class="eyebrow">Konto</p><h1>Välj nytt <em>lösenord</em></h1>'
        . '<div class="form-card"><form method="post" action="reset.php">'
        . csrf_field($csrf)
        . '<input type="hidden" name="token" value="' . esc($token) . '">'
        . field_password('password', 'Nytt lösenord', [
            'required' => true, 'autocomplete' => 'new-password',
            'help' => 'Minst 10 tecken.'])
        . field_password('password_confirm', 'Upprepa lösenordet', [
            'required' => true, 'autocomplete' => 'new-password'])
        . '<button class="btn" type="submit">Spara nytt lösenord</button>'
        . '<p class="muted">Länken kan bara användas en gång. Fungerar den inte, '
        . '<a href="forgot.php">begär en ny</a>.</p>'
        . '</form></div>';
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

/**
 * $user: name/email/is_premium…  $profile: area/postcode/annual_kwh…
 * $contract: supplier/type/price_ore/ends_at…  $alerts: lista.
 * $analyses: lista (date, area, annual_kwh, current_annual_kr, best_annual_kr).
 */
function page_dashboard($user, $profile, $contract, $alerts, $analyses, $csrf): string
{
    $name = eb_val($user, ['name', 'namn']);
    $email = eb_val($user, ['email', 'epost']);
    $isPremium = (bool) eb_val($user, ['is_premium', 'premium_active'], false);
    $sub = eb_val($user, ['subscription', 'sub']);
    $periodEnd = eb_val($sub, ['current_period_end', 'period_end', 'ends_at']);

    $html = '<p class="eyebrow">Mitt konto</p>'
        . '<h1>' . ($name ? 'Hej, <em>' . esc($name) . '</em>' : 'Mitt <em>konto</em>') . '</h1>'
        . ($email ? '<p class="muted">Inloggad som ' . esc($email) . '</p>' : '');

    $html .= '<div class="grid-2"><div class="card"><p class="eyebrow">Premium</p>';
    if ($isPremium) {
        $html .= '<h3>Premium är aktivt</h3><p>29 kr/mån inkl. moms'
            . ($periodEnd ? ', nuvarande period till ' . esc(eb_date($periodEnd)) : '')
            . '. Bevakningen är igång.</p>'
            . '<p><a class="btn ghost" href="premium-avsluta.php">Avsluta Premium</a></p>';
    } else {
        $html .= '<h3>Bevaka automatiskt</h3><p>Premium säger till när det lönar '
            . 'sig att agera. 14 dagar gratis, sedan 29 kr/mån inkl. moms.</p>'
            . '<p><a class="btn" href="premium.php">Starta 14 dagar gratis</a></p>';
    }
    $html .= '</div><div class="card"><p class="eyebrow">Mitt elavtal</p>';
    if ($contract) {
        $supplier = eb_val($contract, ['supplier', 'name', 'elhandlare'], '–');
        $type = eb_val($contract, ['contract_type', 'type', 'avtalstyp']);
        $ends = eb_val($contract, ['ends_at', 'end_date', 'binding_end', 'bindningstid_till']);
        $html .= '<h3>' . esc($supplier) . eb_test_badge($contract) . '</h3>'
            . '<p>' . esc($type ?: 'Avtalstyp okänd')
            . ($ends ? ' · gäller/bindning till ' . esc(eb_date($ends)) : '') . '</p>'
            . '<p><a href="jamfor.php">Jämför mot alternativen</a></p>';
    } else {
        $html .= '<p>Inget avtal sparat ännu. Gör en jämförelse så sparar vi '
            . 'underlaget här.</p><p><a class="btn secondary" href="jamfor.php">'
            . 'Jämför mitt avtal gratis</a></p>';
    }
    $html .= '</div></div>';

    $areas = ['' => 'Välj elområde', 'SE1' => 'SE1 — Luleå', 'SE2' => 'SE2 — Sundsvall',
        'SE3' => 'SE3 — Stockholm', 'SE4' => 'SE4 — Malmö'];
    $html .= '<h2>Mina uppgifter</h2><div class="form-card wide">'
        . '<form method="post" action="dashboard.php">' . csrf_field($csrf)
        . '<input type="hidden" name="action" value="profile">'
        . field_text('name', 'Namn', $name ?? '', ['autocomplete' => 'name'])
        . field_text('postcode', 'Postnummer', eb_val($profile, ['postcode', 'postnummer'], ''),
            ['autocomplete' => 'postal-code'])
        . field_select('area', 'Elområde', $areas, eb_val($profile, ['area', 'elomrade'], ''))
        . field_number('annual_kwh', 'Årsförbrukning (kWh)',
            eb_val($profile, ['annual_kwh', 'kwh'], ''), ['min' => 0, 'step' => 100])
        . '<button class="btn" type="submit">Spara uppgifter</button></form></div>';

    $alertRows = [];
    if (is_array($alerts)) {
        foreach ($alerts as $alert) {
            $alertRows[] = [
                eb_date(eb_val($alert, ['created_at', 'date', 'datum'])),
                eb_val($alert, ['title', 'message', 'text', 'meddelande'], '–')
                    . (eb_is_test($alert) ? ' (TESTDATA)' : ''),
                eb_val($alert, ['status', 'state'], '–'),
            ];
        }
    }
    $html .= '<h2>Bevakningar &amp; notiser</h2>'
        . data_table(['Datum', 'Meddelande', 'Status'], $alertRows,
            'Inga notiser ännu. Med Premium säger vi till när det lönar sig att agera.');

    $analysisRows = [];
    if (is_array($analyses)) {
        foreach ($analyses as $analysis) {
            $analysisRows[] = [
                eb_date(eb_val($analysis, ['created_at', 'date', 'datum'])),
                eb_val($analysis, ['area', 'elomrade'], '–'),
                is_numeric(eb_val($analysis, ['annual_kwh', 'kwh']))
                    ? eb_num(eb_val($analysis, ['annual_kwh', 'kwh'])) . ' kWh' : '–',
                is_numeric(eb_val($analysis, ['current_annual_kr', 'current_kr']))
                    ? eb_kr(eb_val($analysis, ['current_annual_kr', 'current_kr'])) . '/år' : '–',
                is_numeric(eb_val($analysis, ['best_annual_kr', 'best_kr']))
                    ? eb_kr(eb_val($analysis, ['best_annual_kr', 'best_kr'])) . '/år' : '–',
            ];
        }
    }
    $html .= '<h2>Mina jämförelser</h2>'
        . data_table(['Datum', 'Elområde', 'Förbrukning', 'Idag (uppsk.)', 'Bästa alternativ (uppsk.)'],
            $analysisRows, 'Inga sparade jämförelser ännu.')
        . '<p class="muted">Beloppen är uppskattningar utifrån antagandena vid '
        . 'jämförelsetillfället, inte garanterade besparingar.</p>'
        . '<form method="post" action="logout.php">' . csrf_field($csrf)
        . '<button class="btn ghost" type="submit">Logga ut</button></form>';

    return $html;
}

/* ------------------------------------------------------------------ */
/* Partnerpanel                                                        */
/* ------------------------------------------------------------------ */

/**
 * $partner: company/name/code/referral_url/status…
 * $conversions: lista (date, type, status, amount_kr).
 * $commissions: lista (period/date, amount_kr, status).
 */
function page_partner_dashboard($partner, $conversions, $commissions): string
{
    $company = eb_val($partner, ['company', 'name', 'foretag'], 'Partner');
    $code = eb_val($partner, ['code', 'referral_code', 'partner_code']);
    $url = eb_val($partner, ['referral_url', 'url', 'link']);
    $status = eb_val($partner, ['status']);

    $html = '<p class="eyebrow">Partnerpanel' . eb_test_badge($partner) . '</p>'
        . '<h1>' . esc($company) . '</h1>'
        . ($status ? '<p>Status: ' . badge((string) $status, 'emerald') . '</p>' : '')
        . '<div class="grid-2"><div class="card"><h3>Din länk</h3>';
    if ($url) {
        $html .= '<p><a href="' . esc($url) . '">' . esc($url) . '</a></p>';
    } elseif ($code) {
        $html .= '<p>Din partnerkod: <strong>' . esc($code) . '</strong></p>';
    } else {
        $html .= '<p class="muted">Din länk aktiveras när partneravtalet är klart.</p>';
    }
    $html .= '<p class="muted">Dela länken eller QR-koden med dina kunder. '
        . 'Ersättning enligt avtal, öppet redovisad för kunden.</p></div>';

    $totalCommission = 0.0;
    $hasCommission = false;
    if (is_array($commissions)) {
        foreach ($commissions as $commission) {
            $amount = eb_val($commission, ['amount_kr', 'amount', 'belopp_kr']);
            if (is_numeric($amount)) {
                $totalCommission += (float) $amount;
                $hasCommission = true;
            }
        }
    }
    $html .= '<div class="card"><p class="eyebrow">Ersättning totalt</p>'
        . price_plate($hasCommission ? eb_num($totalCommission, 2) : '0', 'kr',
            'Enligt partneravtalet. Utbetalning sker enligt avtalets villkor.')
        . '</div></div>';

    $conversionRows = [];
    if (is_array($conversions)) {
        foreach ($conversions as $conversion) {
            $conversionRows[] = [
                eb_date(eb_val($conversion, ['created_at', 'date', 'datum'])),
                eb_val($conversion, ['type', 'event', 'typ'], '–')
                    . (eb_is_test($conversion) ? ' (TESTDATA)' : ''),
                eb_val($conversion, ['status', 'state'], '–'),
                is_numeric(eb_val($conversion, ['amount_kr', 'amount']))
                    ? eb_kr(eb_val($conversion, ['amount_kr', 'amount']), 2) : '–',
            ];
        }
    }
    $html .= '<h2>Konverteringar</h2>'
        . data_table(['Datum', 'Typ', 'Status', 'Belopp'], $conversionRows,
            'Inga konverteringar ännu. Dela din länk för att komma igång.');

    $commissionRows = [];
    if (is_array($commissions)) {
        foreach ($commissions as $commission) {
            $commissionRows[] = [
                eb_val($commission, ['period', 'month'], null)
                    ?? eb_date(eb_val($commission, ['created_at', 'date', 'datum'])),
                is_numeric(eb_val($commission, ['amount_kr', 'amount', 'belopp_kr']))
                    ? eb_kr(eb_val($commission, ['amount_kr', 'amount', 'belopp_kr']), 2) : '–',
                eb_val($commission, ['status', 'state'], '–'),
            ];
        }
    }
    $html .= '<h2>Ersättningar</h2>'
        . data_table(['Period', 'Belopp', 'Status'], $commissionRows,
            'Inga ersättningar registrerade ännu.')
        . '<p class="muted">Frågor om avtal eller utbetalning: '
        . '<a href="mailto:freeline031@gmail.com">freeline031@gmail.com</a></p>';

    return $html;
}

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */

/**
 * $stats: assoc nyckel=>värde (users, premium_active, partners, revenue_kr…).
 * $partners: lista (id, company, email, status, created_at).
 * $commissions: lista (id, partner, amount_kr, status, period).
 */
function page_admin($stats, $partners, $commissions, $csrf): string
{
    $labels = [
        'users' => 'Användare', 'premium_active' => 'Premium aktiva',
        'premium_trialing' => 'Premium provperiod', 'partners' => 'Partners',
        'partners_pending' => 'Partneransökningar', 'conversions' => 'Konverteringar',
        'analyses' => 'Jämförelser', 'revenue_kr' => 'Intäkter (kr)',
        'commissions_pending_kr' => 'Ersättning att betala (kr)',
    ];
    $cards = '';
    if (is_array($stats)) {
        foreach ($stats as $key => $value) {
            if (is_array($value) || is_object($value)) {
                continue;
            }
            $label = $labels[$key] ?? ucfirst(str_replace('_', ' ', (string) $key));
            $display = is_numeric($value) ? eb_num($value, is_float($value + 0) && floor((float) $value) !== (float) $value ? 2 : 0) : (string) $value;
            $cards .= '<div class="card"><p class="eyebrow">' . esc($label)
                . eb_test_badge($stats) . '</p><p class="stat-num">' . esc($display) . '</p></div>';
        }
    }
    if ($cards === '') {
        $cards = '<div class="card"><p class="muted">Ingen statistik att visa.</p></div>';
    }

    $partnerRows = [];
    if (is_array($partners)) {
        foreach ($partners as $partner) {
            $id = eb_val($partner, ['id', 'partner_id']);
            $status = (string) eb_val($partner, ['status'], '–');
            $action = '–';
            if ($id !== null && in_array(strtolower($status), ['pending', 'ansokt', 'new'], true)) {
                $action = '<form method="post" action="admin.php" style="display:inline">'
                    . csrf_field($csrf)
                    . '<input type="hidden" name="action" value="approve_partner">'
                    . '<input type="hidden" name="partner_id" value="' . esc($id) . '">'
                    . '<button class="btn small secondary" type="submit">Godkänn</button></form> '
                    . '<form method="post" action="admin.php" style="display:inline">'
                    . csrf_field($csrf)
                    . '<input type="hidden" name="action" value="reject_partner">'
                    . '<input type="hidden" name="partner_id" value="' . esc($id) . '">'
                    . '<button class="btn small ghost" type="submit">Avslå</button></form>';
            }
            $partnerRows[] = [
                eb_val($partner, ['company', 'name', 'foretag'], '–')
                    . (eb_is_test($partner) ? ' (TESTDATA)' : ''),
                eb_val($partner, ['email', 'epost'], '–'),
                $status,
                eb_date(eb_val($partner, ['created_at', 'date', 'datum'])),
                ['html' => $action],
            ];
        }
    }

    $commissionRows = [];
    if (is_array($commissions)) {
        foreach ($commissions as $commission) {
            $id = eb_val($commission, ['id', 'commission_id']);
            $status = (string) eb_val($commission, ['status'], '–');
            $action = '–';
            if ($id !== null && in_array(strtolower($status), ['pending', 'unpaid', 'att_betala'], true)) {
                $action = '<form method="post" action="admin.php" style="display:inline">'
                    . csrf_field($csrf)
                    . '<input type="hidden" name="action" value="mark_commission_paid">'
                    . '<input type="hidden" name="commission_id" value="' . esc($id) . '">'
                    . '<button class="btn small secondary" type="submit">Markera betald</button></form>';
            }
            $commissionRows[] = [
                eb_val($commission, ['partner', 'partner_company', 'company'], '–')
                    . (eb_is_test($commission) ? ' (TESTDATA)' : ''),
                eb_val($commission, ['period', 'month'], null)
                    ?? eb_date(eb_val($commission, ['created_at', 'date', 'datum'])),
                is_numeric(eb_val($commission, ['amount_kr', 'amount', 'belopp_kr']))
                    ? eb_kr(eb_val($commission, ['amount_kr', 'amount', 'belopp_kr']), 2) : '–',
                $status,
                ['html' => $action],
            ];
        }
    }

    return '<p class="eyebrow">Admin' . eb_test_badge($stats) . '</p>'
        . '<h1>Översikt</h1>'
        . '<div class="grid">' . $cards . '</div>'
        . '<h2>Partners</h2>'
        . data_table(['Företag', 'E-post', 'Status', 'Ansökt', 'Åtgärd'], $partnerRows,
            'Inga partners registrerade.')
        . '<h2>Ersättningar</h2>'
        . data_table(['Partner', 'Period', 'Belopp', 'Status', 'Åtgärd'], $commissionRows,
            'Inga ersättningar registrerade.')
        . '<p class="muted">Ersättning till mäklarföretaget och övriga partners '
        . 'enligt avtal, öppet redovisad för kunden.</p>';
}

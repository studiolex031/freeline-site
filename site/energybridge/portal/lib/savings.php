<?php
declare(strict_types=1);

/**
 * Smart Savings Engine — ren beräkningsmodul, inga sidoeffekter.
 *
 * Exakt PHP-port av eb/savings.py (Python-backend i
 * workspace/energybridge/platform/). Alla priser i öre/kWh EXKL. moms
 * om inget annat anges. Moms (25 %) läggs på en gång på summan av
 * elhandel + elnät + energiskatt + avgifter, så att inget
 * dubbelräknas. Antaganden returneras alltid med resultatet.
 *
 * Rangordning: kundens totala årskostnad. Provision (commission_kr)
 * läses aldrig av rankningsfunktionen.
 *
 * Avtal och kund anges som associativa arrayer med samma nycklar som
 * Pythons Contract/CustomerInput; annual_cost() returnerar en array
 * med samma nycklar som CostBreakdown. Avrundning matchar Pythons
 * round() (banker's rounding på det exakta binära värdet); se
 * eb_round() för varför sprintf används i stället för PHP:s round().
 */

const EB_VAT_RATE = 0.25;

// Energiskatt på el, öre/kWh exkl. moms, datumstyrd tabell.
// Källa: Skatteverket, "Sänkt skatt på el 1 januari 2026" (43,9 -> 36,0)
// och "Höjd skatt på el 1 januari 2027" (36,0 -> 36,2); kontrollerat
// 2026-12-22 mot skatteverket.se. Avdrag 9,6 öre/kWh för hushåll och
// vissa företag i vissa norra kommuner (oförändrat 2027) — användaren
// väljer själv om avdraget gäller; kommunen gissas aldrig.
const EB_ENERGY_TAX_RATES = [
    ['2025-01-01', 43.9],
    ['2026-01-01', 36.0],
    ['2027-01-01', 36.2],
];
const EB_NORTHERN_DEDUCTION_ORE = 9.6;
const EB_DEFAULT_ENERGY_TAX_ORE = 36.0; // 2026 års sats; se energy_tax_ore_for()

const EB_AREAS = ['SE1', 'SE2', 'SE3', 'SE4'];

/** Avrundning som Pythons round(): halva värden till jämn siffra. */
function eb_round(float $value, int $decimals = 0): float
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
 * Normalisera ett datumargument till 'Y-m-d'.
 * Accepterar null (idag), en 'Y-m-d'-sträng eller DateTimeInterface.
 */
function eb_tax_day_string(DateTimeInterface|string|null $onDate): string
{
    if ($onDate === null) {
        return date('Y-m-d');
    }
    if ($onDate instanceof DateTimeInterface) {
        return $onDate->format('Y-m-d');
    }
    $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $onDate);
    if ($parsed === false || $parsed->format('Y-m-d') !== $onDate) {
        throw new InvalidArgumentException("Ogiltigt datum: {$onDate}");
    }
    return $onDate;
}

/**
 * Energiskatt öre/kWh exkl. moms för ett datum.
 *
 * $onDate = null betyder idag. Datum före tabellens första sats ger
 * första satsen (43,9) — tabellen täcker 2025 och framåt. Med
 * $northernDeduction = true dras 9,6 öre av (t.ex. 26,4 under 2026,
 * 26,6 från 2027).
 */
function energy_tax_ore_for(DateTimeInterface|string|null $onDate = null, bool $northernDeduction = false): float
{
    $day = eb_tax_day_string($onDate);
    $rate = EB_ENERGY_TAX_RATES[0][1];
    foreach (EB_ENERGY_TAX_RATES as [$start, $value]) {
        if ($day >= $start) {
            $rate = $value;
        }
    }
    if ($northernDeduction) {
        $rate -= EB_NORTHERN_DEDUCTION_ORE;
    }
    return eb_round($rate, 2);
}

/**
 * Grov approximation postnummer -> elområde.
 *
 * Elområdesgränser följer elnät, inte postnummer. Detta är en
 * startgissning; användaren kan alltid välja område manuellt.
 */
function area_from_postcode(string $postcode): ?string
{
    $pc = preg_replace('/\D+/', '', $postcode) ?? '';
    if (strlen($pc) !== 5) {
        return null;
    }
    $prefix2 = (int) substr($pc, 0, 2);
    if ($prefix2 >= 95 && $prefix2 <= 99) {
        return 'SE1';          // Norrbotten m.m.
    }
    if ($prefix2 >= 80 && $prefix2 <= 94) {
        return 'SE2';          // mellersta Norrland / norra Svealand (grovt)
    }
    if (($prefix2 >= 20 && $prefix2 <= 29) || in_array($prefix2, [30, 31, 32, 33, 34, 37], true)) {
        return 'SE4';          // Skåne, Kronoberg, Blekinge (grovt)
    }
    return 'SE3';
}

/**
 * Effektivt elpris öre/kWh exkl. moms för ett avtal.
 *
 * $contract-nycklar (som Pythons Contract): name, type
 * ('rorligt'|'fast'|'tim'), markup_ore, fixed_ore, monthly_fee_kr,
 * binding_months, break_fee_kr, supplier, commission_kr, is_test_data.
 */
function eb_energy_price_ore(array $contract, float $spotAvgOre, ?float $spotWeightedOre): float
{
    $type = (string) ($contract['type'] ?? 'rorligt');
    if ($type === 'fast') {
        if (!isset($contract['fixed_ore'])) {
            $name = (string) ($contract['name'] ?? '');
            throw new InvalidArgumentException("Fast avtal '{$name}' saknar fixed_ore");
        }
        return (float) $contract['fixed_ore'];
    }
    if ($type === 'tim') {
        $base = $spotWeightedOre ?? $spotAvgOre;
        return $base + (float) ($contract['markup_ore'] ?? 0.0);
    }
    if ($type === 'rorligt') {
        return $spotAvgOre + (float) ($contract['markup_ore'] ?? 0.0);
    }
    throw new InvalidArgumentException("Okänd avtalstyp: {$type}");
}

/**
 * Årskostnad för ett avtal. Returnerar array med samma nycklar som
 * Pythons CostBreakdown.
 *
 * $customer-nycklar (som Pythons CustomerInput): annual_kwh, area,
 * postcode, housing_type, heating, grid_monthly_kr (elnät fast avgift
 * kr/mån exkl. moms), grid_ore_per_kwh (elnät rörlig öre/kWh exkl.
 * moms), preferences.
 *
 * $opts-nycklar (Pythons keyword-argument): spot_weighted_ore,
 * energy_tax_ore, tax_date ('Y-m-d' eller DateTimeInterface),
 * northern_deduction, break_fee_kr.
 */
function annual_cost(array $contract, array $customer, float $spotAvgOre, array $opts = []): array
{
    $kwh = (float) ($customer['annual_kwh'] ?? 0.0);
    if ($kwh <= 0) {
        throw new InvalidArgumentException('annual_kwh måste vara > 0');
    }
    $energyTaxOre = isset($opts['energy_tax_ore'])
        ? (float) $opts['energy_tax_ore']
        : energy_tax_ore_for($opts['tax_date'] ?? null, (bool) ($opts['northern_deduction'] ?? false));
    $spotWeightedOre = isset($opts['spot_weighted_ore']) ? (float) $opts['spot_weighted_ore'] : null;
    $breakFeeKr = (float) ($opts['break_fee_kr'] ?? 0.0);

    $priceOre = eb_energy_price_ore($contract, $spotAvgOre, $spotWeightedOre);
    $elhandel = $kwh * $priceOre / 100.0 + (float) ($contract['monthly_fee_kr'] ?? 0.0) * 12;
    $elnat = $kwh * (float) ($customer['grid_ore_per_kwh'] ?? 0.0) / 100.0
        + (float) ($customer['grid_monthly_kr'] ?? 0.0) * 12;
    $skatt = $kwh * $energyTaxOre / 100.0;
    $subtotal = $elhandel + $elnat + $skatt;
    $moms = $subtotal * EB_VAT_RATE;
    $total = $subtotal + $moms;

    return [
        'name' => (string) ($contract['name'] ?? ''),
        'elhandel_kr' => eb_round($elhandel, 2),
        'elnat_kr' => eb_round($elnat, 2),
        'energiskatt_kr' => eb_round($skatt, 2),
        'subtotal_ex_vat_kr' => eb_round($subtotal, 2),
        'moms_kr' => eb_round($moms, 2),
        'total_kr' => eb_round($total, 2),                // årskostnad inkl. moms
        'monthly_kr' => eb_round($total / 12, 2),
        'first_year_kr' => eb_round($total + $breakFeeKr, 2), // total + ev. brytavgift
        'energy_price_ore' => eb_round($priceOre, 3),     // effektivt elpris öre/kWh exkl. moms
        'is_test_data' => (bool) ($contract['is_test_data'] ?? false),
        'supplier' => (string) ($contract['supplier'] ?? ''),
        'type' => (string) ($contract['type'] ?? 'rorligt'),
        'binding_months' => (int) ($contract['binding_months'] ?? 0),
    ];
}

/**
 * Rankas ENBART efter kundens kostnad. Provision ingår inte i
 * kostnadsuppdelningen och kan därför inte påverka ordningen.
 *
 * @param array<int, array> $breakdowns resultat från annual_cost()
 * @return array<int, array>
 */
function rank_alternatives(array $breakdowns): array
{
    $ranked = array_values($breakdowns);
    // usort är stabil i PHP 8, precis som Pythons sorted().
    usort($ranked, static function (array $a, array $b): int {
        return [(float) $a['total_kr'], (float) $a['first_year_kr'], (int) $a['binding_months']]
            <=> [(float) $b['total_kr'], (float) $b['first_year_kr'], (int) $b['binding_months']]
            ?: strcmp((string) $a['name'], (string) $b['name']);
    });
    return $ranked;
}

/**
 * Flytta $shiftFraction av förbrukningen från dyra till billiga timmar.
 *
 * @return array samma nycklar som Pythons optimization_scenario()
 */
function optimization_scenario(array $customer, float $shiftFraction, float $expensiveOre, float $cheapOre): array
{
    if ($shiftFraction < 0 || $shiftFraction > 1) {
        throw new InvalidArgumentException('shift_fraction måste vara 0..1');
    }
    $shiftedKwh = (float) ($customer['annual_kwh'] ?? 0.0) * $shiftFraction;
    $savingExVat = $shiftedKwh * max($expensiveOre - $cheapOre, 0.0) / 100.0;
    return [
        'shift_fraction' => $shiftFraction,
        'shifted_kwh' => eb_round($shiftedKwh, 1),
        'expensive_ore' => $expensiveOre,
        'cheap_ore' => $cheapOre,
        'saving_kr_incl_vat' => eb_round($savingExVat * (1 + EB_VAT_RATE), 2),
        'note' => 'Scenario/antagande — kräver tim-/kvartsmätning och att '
            . 'förbrukning faktiskt kan flyttas. Inte en garanterad besparing.',
    ];
}

/** Formatera öre med en decimal och svenskt decimalkomma, som Pythons _ore_sv(). */
function eb_ore_sv(float $value): string
{
    return str_replace('.', ',', number_format(eb_round($value, 1), 1, '.', ''));
}

/**
 * Full jämförelse med antaganden, osäkerhet och datakvalitet.
 * Samma struktur och texter som Pythons compare().
 *
 * Energiskatten är datumstyrd ($opts['tax_date'], standard idag) om
 * inte $opts['energy_tax_ore'] anges uttryckligen.
 * $opts['northern_deduction'] är användarens eget val — kommunen
 * gissas aldrig. Övriga $opts: spot_weighted_ore, spot_source,
 * optimization (array från optimization_scenario() eller null).
 *
 * @param array<int, array> $alternatives avtal som arrayer
 */
function compare(array $current, array $alternatives, array $customer, float $spotAvgOre, array $opts = []): array
{
    $taxDay = eb_tax_day_string($opts['tax_date'] ?? null);
    $northernDeduction = (bool) ($opts['northern_deduction'] ?? false);
    $energyTaxOre = isset($opts['energy_tax_ore'])
        ? (float) $opts['energy_tax_ore']
        : energy_tax_ore_for($taxDay, $northernDeduction);
    $spotWeightedOre = $opts['spot_weighted_ore'] ?? null;
    $currentBreakFeeKr = (float) ($current['break_fee_kr'] ?? 0.0);

    $cur = annual_cost($current, $customer, $spotAvgOre, [
        'spot_weighted_ore' => $spotWeightedOre,
        'energy_tax_ore' => $energyTaxOre,
    ]);

    $alts = [];
    foreach ($alternatives as $alt) {
        $b = annual_cost($alt, $customer, $spotAvgOre, [
            'spot_weighted_ore' => $spotWeightedOre,
            'energy_tax_ore' => $energyTaxOre,
            'break_fee_kr' => $currentBreakFeeKr,
        ]);
        $d = $b;
        $d['saving_vs_current_kr'] = eb_round($cur['total_kr'] - $b['total_kr'], 2);
        $d['saving_first_year_kr'] = eb_round($cur['total_kr'] - $b['first_year_kr'], 2);
        $alts[] = [$b, $d];
    }
    $ranked = rank_alternatives(array_map(static fn (array $pair): array => $pair[0], $alts));
    // Som i Python: uppslag per namn (dubbletter med samma namn delar post).
    $byName = [];
    foreach ($alts as [, $d]) {
        $byName[$d['name']] = $d;
    }
    $rankedDicts = array_map(static fn (array $b): array => $byName[$b['name']], $ranked);
    $best = $rankedDicts[0] ?? null;

    $anyTestData = false;
    foreach ($alternatives as $alt) {
        if (!empty($alt['is_test_data'])) {
            $anyTestData = true;
            break;
        }
    }

    return [
        'area' => (string) ($customer['area'] ?? 'SE3'),
        'annual_kwh' => $customer['annual_kwh'] ?? 0,
        'current' => $cur,
        'alternatives_ranked_by_customer_cost' => $rankedDicts,
        'best_alternative' => $best,
        'potential_saving_kr' => $best !== null ? $best['saving_vs_current_kr'] : null,
        'optimization' => $opts['optimization'] ?? null,
        'assumptions' => [
            'spot_avg_ore_ex_vat' => $spotAvgOre,
            'spot_source' => (string) ($opts['spot_source'] ?? 'antagande'),
            'energy_tax_ore_ex_vat' => $energyTaxOre,
            'energy_tax_date' => $taxDay,
            'northern_deduction' => $northernDeduction,
            'energy_tax_note' => 'Energiskatt ' . eb_ore_sv($energyTaxOre)
                . ' öre/kWh exkl. moms (sats för ' . substr($taxDay, 0, 4)
                . ' enligt Skatteverket, kontrollerad 2026-12-22); '
                . ($northernDeduction
                    ? 'avdrag 9,6 öre för vissa norra kommuner är inräknat '
                        . 'på ditt eget val — kontrollera att din kommun omfattas.'
                    : 'avdrag 9,6 öre i vissa norra kommuner är inte '
                        . 'inräknat — välj det själv i kalkylen om din kommun '
                        . 'omfattas.'),
            'vat_rate' => EB_VAT_RATE,
            'fees_ex_vat' => 'Månads- och elnätsavgifter antas exkl. moms; '
                . 'moms läggs en gång på totalsumman.',
            'break_fee_kr' => $current['break_fee_kr'] ?? 0.0,
        ],
        'data_quality' => $anyTestData ? 'testdata' : 'angivna avtal',
        'uncertainty' => 'Besparingen är en beräkning utifrån angivna avtal och '
            . 'spotantagande, inte verifierad förrän faktiska '
            . 'avtalsvillkor och förbrukningsprofil är kända. '
            . 'Framtida spotpriser är okända.',
        'ranking_principle' => 'Rankas efter kundens totala årskostnad. '
            . 'Provision påverkar aldrig rankningen.',
    ];
}

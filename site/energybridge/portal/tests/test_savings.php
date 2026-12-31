<?php
declare(strict_types=1);

/**
 * CLI-test: PHP-porten (lib/savings.php + lib/prices.php) mot
 * Python-facit från eb/savings.py och eb/adapter.py.
 *
 * Facitvärdena nedan är hårdkodade från körning av Python-modulen:
 *   cd ~/workspace/energybridge/platform && python3 -c '... eb.savings ...'
 * (2026-12-31). Tolerans 0,01 kr/öre om inget annat anges;
 * banker's-rounding-fallet kontrolleras striktare (0,001) eftersom
 * skillnaden mot vanlig avrundning annars drunknar i toleransen.
 *
 * Kör: php tests/test_savings.php   (exit 0 = allt grönt)
 */

require __DIR__ . '/../lib/savings.php';
require __DIR__ . '/../lib/prices.php';

$failures = 0;
$checks = 0;

function report(bool $ok, string $name, string $detail = ''): void
{
    global $failures, $checks;
    $checks++;
    if (!$ok) {
        $failures++;
    }
    echo ($ok ? 'PASS' : 'FAIL') . "  {$name}" . ($detail !== '' ? "  ({$detail})" : '') . PHP_EOL;
}

/** Jämför numeriska nycklar i $actual mot facit med tolerans. */
function check_values(string $name, array $actual, array $expected, float $tol = 0.01): void
{
    $bad = [];
    foreach ($expected as $key => $want) {
        if (!array_key_exists($key, $actual)) {
            $bad[] = "{$key}: saknas";
        } elseif (abs((float) $actual[$key] - (float) $want) > $tol) {
            $bad[] = "{$key}: fick {$actual[$key]}, facit {$want}";
        }
    }
    report($bad === [], $name, implode('; ', $bad));
}

function check_same(string $name, mixed $actual, mixed $expected): void
{
    $ok = $actual === $expected;
    report($ok, $name, $ok ? '' : 'fick ' . var_export($actual, true) . ', facit ' . var_export($expected, true));
}

// --- Energiskatt: datumtabell + norrlandsavdrag (facit: Python) ---
check_values('skatt datumtabell', [
    '2024' => energy_tax_ore_for('2024-06-01'),
    '2025' => energy_tax_ore_for('2025-06-01'),
    '2026' => energy_tax_ore_for('2026-06-01'),
    '2027' => energy_tax_ore_for('2027-02-01'),
], ['2024' => 43.9, '2025' => 43.9, '2026' => 36.0, '2027' => 36.2]);
check_values('skatt northern deduction', [
    'n2026' => energy_tax_ore_for('2026-06-01', true),
    'n2027' => energy_tax_ore_for('2027-02-01', true),
], ['n2026' => 26.4, 'n2027' => 26.6]);

// --- Postnummer -> elområde ---
check_same('area_from_postcode', [
    area_from_postcode('981 32'), area_from_postcode('85230'),
    area_from_postcode('11145'), area_from_postcode('21134'),
    area_from_postcode('35230'), area_from_postcode('1234'),
    area_from_postcode('abc'),
], ['SE1', 'SE2', 'SE3', 'SE4', 'SE3', null, null]);

$cust1 = ['annual_kwh' => 20000, 'area' => 'SE3', 'grid_monthly_kr' => 250, 'grid_ore_per_kwh' => 30];

// Fall 1: rörligt avtal, spot 80, skatt 2026.
check_values('fall 1 rorligt', annual_cost(
    ['name' => 'Rörlig A', 'type' => 'rorligt', 'markup_ore' => 5, 'monthly_fee_kr' => 29],
    $cust1, 80, ['tax_date' => '2026-06-01']
), ['elhandel_kr' => 17348.0, 'elnat_kr' => 9000.0, 'energiskatt_kr' => 7200.0,
    'subtotal_ex_vat_kr' => 33548.0, 'moms_kr' => 8387.0, 'total_kr' => 41935.0,
    'monthly_kr' => 3494.58, 'first_year_kr' => 41935.0, 'energy_price_ore' => 85]);

// Fall 2: fast avtal (spot ska ignoreras).
check_values('fall 2 fast', annual_cost(
    ['name' => 'Fast B', 'type' => 'fast', 'fixed_ore' => 95, 'monthly_fee_kr' => 49, 'binding_months' => 12],
    ['annual_kwh' => 5000, 'area' => 'SE3', 'grid_monthly_kr' => 120, 'grid_ore_per_kwh' => 45],
    80, ['tax_date' => '2026-06-01']
), ['elhandel_kr' => 5338.0, 'elnat_kr' => 3690.0, 'energiskatt_kr' => 1800.0,
    'total_kr' => 13535.0, 'monthly_kr' => 1127.92, 'energy_price_ore' => 95.0]);

// Fall 3: timavtal med viktat spotpris + fallback till medelspot.
$cust3 = ['annual_kwh' => 15000, 'area' => 'SE4', 'grid_monthly_kr' => 300, 'grid_ore_per_kwh' => 25];
$tim = ['name' => 'Tim C', 'type' => 'tim', 'markup_ore' => 3, 'monthly_fee_kr' => 39];
check_values('fall 3 tim viktat', annual_cost($tim, $cust3, 80,
    ['spot_weighted_ore' => 62.5, 'tax_date' => '2026-06-01']),
    ['elhandel_kr' => 10293.0, 'elnat_kr' => 7350.0, 'energiskatt_kr' => 5400.0,
     'moms_kr' => 5760.75, 'total_kr' => 28803.75, 'monthly_kr' => 2400.31,
     'energy_price_ore' => 65.5]);
check_values('fall 3b tim fallback', annual_cost($tim, $cust3, 80, ['tax_date' => '2026-06-01']),
    ['elhandel_kr' => 12918.0, 'total_kr' => 32085.0, 'energy_price_ore' => 83]);

// Fall 4: compare med brytavgift på nuvarande avtal.
$cust4 = ['annual_kwh' => 10000, 'area' => 'SE3', 'grid_monthly_kr' => 200, 'grid_ore_per_kwh' => 35];
$current = ['name' => 'Nuvarande', 'type' => 'rorligt', 'markup_ore' => 15,
            'monthly_fee_kr' => 49, 'break_fee_kr' => 1500];
$cmp = compare($current,
    [['name' => 'Billigare', 'type' => 'rorligt', 'markup_ore' => 2, 'monthly_fee_kr' => 0]],
    $cust4, 70, ['tax_date' => '2026-06-01']);
check_values('fall 4 compare nuvarande', $cmp['current'],
    ['total_kr' => 23235.0, 'monthly_kr' => 1936.25, 'energy_price_ore' => 85]);
check_values('fall 4 compare brytavgift', $cmp['best_alternative'],
    ['total_kr' => 20875.0, 'first_year_kr' => 22375.0,
     'saving_vs_current_kr' => 2360.0, 'saving_first_year_kr' => 860.0]);
check_values('fall 4 potential_saving', ['p' => $cmp['potential_saving_kr']], ['p' => 2360.0]);
check_same('fall 4 antaganden skatt', $cmp['assumptions']['energy_tax_ore_ex_vat'], 36.0);
check_same('fall 4 antaganden datum', $cmp['assumptions']['energy_tax_date'], '2026-06-01');
check_same('fall 4 skattenot', $cmp['assumptions']['energy_tax_note'],
    'Energiskatt 36,0 öre/kWh exkl. moms (sats för 2026 enligt Skatteverket, '
    . 'kontrollerad 2026-12-22); avdrag 9,6 öre i vissa norra kommuner är inte '
    . 'inräknat — välj det själv i kalkylen om din kommun omfattas.');
check_same('fall 4 data_quality', $cmp['data_quality'], 'angivna avtal');
check_same('fall 4 ranking_principle', $cmp['ranking_principle'],
    'Rankas efter kundens totala årskostnad. Provision påverkar aldrig rankningen.');

// Fall 5: northern deduction i annual_cost (26,4 öre 2026).
check_values('fall 5 northern', annual_cost(
    ['name' => 'Norr', 'type' => 'rorligt', 'markup_ore' => 4, 'monthly_fee_kr' => 29],
    ['annual_kwh' => 18000, 'area' => 'SE1', 'grid_monthly_kr' => 280, 'grid_ore_per_kwh' => 20],
    40, ['tax_date' => '2026-06-01', 'northern_deduction' => true]
), ['elhandel_kr' => 8268.0, 'elnat_kr' => 6960.0, 'energiskatt_kr' => 4752.0,
    'total_kr' => 24975.0, 'monthly_kr' => 2081.25, 'energy_price_ore' => 44]);

// Fall 6: 2027 års skatt (36,2 öre) — samma avtal som fall 1.
check_values('fall 6 skatt 2027', annual_cost(
    ['name' => 'Rörlig A', 'type' => 'rorligt', 'markup_ore' => 5, 'monthly_fee_kr' => 29],
    $cust1, 80, ['tax_date' => '2027-02-01']
), ['energiskatt_kr' => 7240.0, 'moms_kr' => 8397.0, 'total_kr' => 41985.0,
    'monthly_kr' => 3498.75]);

// Fall 7: negativ spot.
check_values('fall 7 negativ spot', annual_cost(
    ['name' => 'Neg', 'type' => 'rorligt', 'markup_ore' => 5, 'monthly_fee_kr' => 29],
    ['annual_kwh' => 8000, 'area' => 'SE2', 'grid_monthly_kr' => 150, 'grid_ore_per_kwh' => 28],
    -20, ['tax_date' => '2026-06-01']
), ['elhandel_kr' => -852.0, 'elnat_kr' => 4040.0, 'energiskatt_kr' => 2880.0,
    'total_kr' => 7585.0, 'monthly_kr' => 632.08, 'energy_price_ore' => -15]);

// Fall 8: ranking — billigast har störst provision, dyrast noll.
// Provision får aldrig påverka ordningen.
$rankCmp = compare($current, [
    ['name' => 'Dyr utan provision', 'type' => 'rorligt', 'markup_ore' => 20,
     'monthly_fee_kr' => 99, 'commission_kr' => 0],
    ['name' => 'Billigast med provision', 'type' => 'rorligt', 'markup_ore' => 1,
     'monthly_fee_kr' => 0, 'commission_kr' => 99999],
    ['name' => 'Mellan', 'type' => 'fast', 'fixed_ore' => 75, 'monthly_fee_kr' => 29,
     'commission_kr' => 5000, 'binding_months' => 24],
], $cust4, 70, ['tax_date' => '2026-06-01']);
check_same('fall 8 ranking ordning',
    array_column($rankCmp['alternatives_ranked_by_customer_cost'], 'name'),
    ['Billigast med provision', 'Mellan', 'Dyr utan provision']);
check_values('fall 8 ranking totaler', [
    'a' => $rankCmp['alternatives_ranked_by_customer_cost'][0]['total_kr'],
    'b' => $rankCmp['alternatives_ranked_by_customer_cost'][1]['total_kr'],
    'c' => $rankCmp['alternatives_ranked_by_customer_cost'][2]['total_kr'],
    'saving' => $rankCmp['potential_saving_kr'],
], ['a' => 20750.0, 'b' => 21685.0, 'c' => 24610.0, 'saving' => 2485.0]);

// Fall 9–10: optimeringsscenario (inkl. negativ prisskillnad -> 0).
check_values('fall 9 optimering', optimization_scenario($cust1, 0.2, 150, 40),
    ['shifted_kwh' => 4000.0, 'saving_kr_incl_vat' => 5500.0]);
check_values('fall 10 optimering negativ diff', optimization_scenario($cust1, 0.5, 30, 90),
    ['shifted_kwh' => 10000.0, 'saving_kr_incl_vat' => 0.0]);

// Fall 11: avrundning + uttrycklig energiskatt 0.
check_values('fall 11 avrundning', annual_cost(
    ['name' => 'Runda', 'type' => 'fast', 'fixed_ore' => 12.345],
    ['annual_kwh' => 1000], 0, ['energy_tax_ore' => 0]
), ['elhandel_kr' => 123.45, 'moms_kr' => 30.86, 'total_kr' => 154.31,
    'monthly_kr' => 12.86, 'energy_price_ore' => 12.345]);

// Fall 12: banker's rounding — moms 3,125 -> 3,12 och total
// 15,625 -> 15,62 (vanlig avrundning hade gett 3,13/15,63).
check_values('fall 12 bankers rounding', annual_cost(
    ['name' => 'Banker', 'type' => 'fast', 'fixed_ore' => 1.25],
    ['annual_kwh' => 1000], 0, ['energy_tax_ore' => 0]
), ['elhandel_kr' => 12.5, 'moms_kr' => 3.12, 'total_kr' => 15.62,
    'monthly_kr' => 1.3, 'energy_price_ore' => 1.25], 0.001);

// --- Felhantering savings ---
try {
    annual_cost(['name' => 'X', 'type' => 'fast'], ['annual_kwh' => 1000], 50);
    report(false, 'fel: fast utan fixed_ore kastar');
} catch (InvalidArgumentException $e) {
    report($e->getMessage() === "Fast avtal 'X' saknar fixed_ore", 'fel: fast utan fixed_ore kastar');
}
try {
    annual_cost(['name' => 'X', 'type' => 'okand'], ['annual_kwh' => 1000], 50);
    report(false, 'fel: okänd avtalstyp kastar');
} catch (InvalidArgumentException $e) {
    report($e->getMessage() === 'Okänd avtalstyp: okand', 'fel: okänd avtalstyp kastar');
}
try {
    annual_cost(['name' => 'X'], ['annual_kwh' => 0], 50);
    report(false, 'fel: annual_kwh 0 kastar');
} catch (InvalidArgumentException $e) {
    report($e->getMessage() === 'annual_kwh måste vara > 0', 'fel: annual_kwh 0 kastar');
}

// --- Prisadapter (facit: eb/adapter.py) ---
check_same('prices build_url', build_url('2026-06-01', 'SE3'),
    'https://www.elprisetjustnu.se/api/v1/prices/2026/06-01_SE3.json');
try {
    build_url('2026-06-01', 'SE9');
    report(false, 'prices build_url ogiltigt område kastar');
} catch (InvalidArgumentException $e) {
    report($e->getMessage() === 'Ogiltigt elområde: SE9', 'prices build_url ogiltigt område kastar');
}

$points = parse_payload([
    ['SEK_per_kWh' => 0.5, 'time_start' => '2026-06-01T00:00:00+02:00'],
    ['SEK_per_kWh' => -0.123456, 'time_start' => '2026-06-01T01:00:00+02:00'],
    ['SEK_per_kWh' => 150, 'time_start' => '2026-06-01T02:00:00+02:00'],   // utanför -10..100
    ['SEK_per_kWh' => 'fel', 'time_start' => '2026-06-01T03:00:00+02:00'], // icke-numerisk
    ['SEK_per_kWh' => 1.0, 'time_start' => 'inte-en-tid'],                 // ogiltig tid
    ['SEK_per_kWh' => 2.0, 'time_start' => '2026-06-01T05:00:00+02:00'],
], 'SE3');
check_same('prices parse antal', count($points), 3);
check_values('prices parse värden', [
    'a' => $points[0]['price_ore_per_kwh'],
    'b' => $points[1]['price_ore_per_kwh'],
    'c' => $points[2]['price_ore_per_kwh'],
], ['a' => 50.0, 'b' => -12.3456, 'c' => 200.0]);
check_same('prices parse metadata', [$points[0]['source'], $points[0]['unit'], $points[0]['vat']],
    ['elprisetjustnu.se', 'öre/kWh', 'exkl. moms (verifierat 2026-12-30)']);
check_values('prices summarize', summarize($points),
    ['count' => 3, 'mean_ore' => 79.218, 'min_ore' => -12.346, 'max_ore' => 200.0,
     'cheap_quartile_mean_ore' => -12.346, 'expensive_quartile_mean_ore' => 200.0], 0.001);

foreach ([
    ['tom lista', []],
    ['inte en lista', 'fel'],
    ['för många rader', array_fill(0, 201, ['SEK_per_kWh' => 1, 'time_start' => '2026-06-01T00:00:00+02:00'])],
    ['bara ogiltiga rader', [['SEK_per_kWh' => 999, 'time_start' => '2026-06-01T00:00:00+02:00']]],
] as [$label, $payload]) {
    try {
        parse_payload($payload, 'SE3');
        report(false, "prices parse kastar: {$label}");
    } catch (PriceDataUnavailable) {
        report(true, "prices parse kastar: {$label}");
    }
}
try {
    summarize([]);
    report(false, 'prices summarize tom kastar');
} catch (PriceDataUnavailable $e) {
    report($e->getMessage() === 'Inga datapunkter att sammanfatta', 'prices summarize tom kastar');
}

echo PHP_EOL . ($failures === 0
    ? "ALLA {$checks} KONTROLLER PASS"
    : "{$failures} AV {$checks} KONTROLLER FAIL") . PHP_EOL;
exit($failures === 0 ? 0 : 1);

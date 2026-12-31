<?php
/**
 * Test för EnergyBridge portal-vyer (lib/view.php + lib/pages.php).
 * Renderar varje sida med exempeldata och kontrollerar logotyp,
 * pris, Reklam-märkning, TESTDATA och esc() mot XSS.
 * Kör: php portal/tests/test_view.php  (exit 0 = grönt)
 */

declare(strict_types=1);

require_once __DIR__ . '/../lib/pages.php';

$failures = 0;
$checks = 0;

function check(string $name, bool $ok): void
{
    global $failures, $checks;
    $checks++;
    if ($ok) {
        echo "PASS  $name\n";
    } else {
        $failures++;
        echo "FAIL  $name\n";
    }
}

function contains(string $haystack, string $needle): bool
{
    return strpos($haystack, $needle) !== false;
}

$csrf = 'test-csrf-token-123';
$xss = '<script>alert("xss")</script>';

/* ---- esc() ------------------------------------------------------- */
check('esc() neutraliserar script-tagg', esc($xss) === '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
check('esc() escaper attribut-citat', esc('a"b\'c') === 'a&quot;b&#039;c');
check('esc(null) är tom sträng', esc(null) === '');

/* ---- layout ------------------------------------------------------ */
$layoutOut = layout('Testtitel', '<p>Innehåll</p>', ['flash' => 'Välkommen!']);
check('layout: tvåfärgad logotyp', contains($layoutOut, '<b>Energy</b><i>Bridge</i>'));
check('layout: tagline', contains($layoutOut, 'BILLIGARE EL · SE1–SE4'));
check('layout: hero-bild', contains($layoutOut, '../v2/assets/hero-energybridge.jpg'));
check('layout: favicon', contains($layoutOut, '../static/favicon.svg'));
check('layout: v2-färger', contains($layoutOut, '#04101f') && contains($layoutOut, '#c9a35c')
    && contains($layoutOut, '#f0d49a') && contains($layoutOut, '#22c58b'));
check('layout: Georgia-rubriker', contains($layoutOut, 'Georgia'));
check('layout: nav utloggad visar Logga in', contains($layoutOut, '>Logga in</a>'));
check('layout: flash visas', contains($layoutOut, 'Välkommen!'));
check('layout: footer kontakt', contains($layoutOut, 'freeline031@gmail.com'));
check('layout: footer källhänvisning', contains($layoutOut, 'Elpriser från')
    && contains($layoutOut, 'https://www.elprisetjustnu.se'));
check('layout: footer integritet', contains($layoutOut, 'href="/integritet/"'));
check('layout: titel escapas', contains(layout($xss, ''), '&lt;script&gt;')
    && !contains(layout($xss, ''), $xss));

$layoutUser = layout('Konto', '', ['user' => ['name' => 'Test Testsson']]);
check('layout: nav inloggad visar Konto', contains($layoutUser, '>Konto</a>')
    && !contains($layoutUser, '>Logga in</a>'));

/* ---- hjälpare ---------------------------------------------------- */
check('csrf_field: hidden input', contains(csrf_field($csrf),
    '<input type="hidden" name="csrf" value="' . $csrf . '">'));
check('alert_box: error escapas', contains(alert_box($xss, 'error'), '&lt;script&gt;'));
check('data_table: celler escapas', contains(
    data_table(['A'], [[$xss]]), '&lt;script&gt;'));
check('price_plate: belopp + enhet', contains(price_plate('29', 'kr/mån'), '29')
    && contains(price_plate('29', 'kr/mån'), 'kr/mån'));

/* ---- sidor med exempeldata --------------------------------------- */
$prices = [
    'SE1' => ['avg_ore' => 12.4, 'min_ore' => 3.1, 'max_ore' => 28.9],
    'SE2' => ['avg_ore' => 14.0, 'min_ore' => 4.2, 'max_ore' => 31.0],
    'SE3' => ['avg_ore' => 45.6, 'min_ore' => 18.3, 'max_ore' => 92.7, 'testdata' => true],
    'SE4' => ['avg_ore' => 58.2, 'min_ore' => 22.0, 'max_ore' => 110.5],
];
$home = page_home($prices, 29);
check('page_home: renderar', contains($home, 'Billigare') && contains($home, 'SE3'));
check('page_home: 29 kr', contains($home, '29 kr'));
check('page_home: TESTDATA märks', contains($home, 'TESTDATA'));
check('page_home: tomma priser kraschar inte', contains(page_home(null, null), '29 kr'));

$elpriser = page_elpriser('SE3',
    ['avg_ore' => 45.6, 'min_ore' => 18.3, 'max_ore' => 92.7,
     'min_time' => '2026-12-31 03:00', 'date' => '2026-12-31'],
    [['time_start' => '2026-12-31 00:00', 'price_ore' => 30.5],
     ['time_start' => '2026-12-31 00:15', 'SEK_per_kWh' => 0.42]]);
check('page_elpriser: område + snitt', contains($elpriser, 'SE3') && contains($elpriser, '45,6'));
check('page_elpriser: SEK_per_kWh konverteras', contains($elpriser, '42,0 öre/kWh'));
check('page_elpriser: källhänvisning', contains($elpriser, 'Elpriset just nu.se'));

$jamforForm = page_jamfor_form($csrf, ['postcode' => $xss, 'annual_kwh' => 5000], 'Felmeddelande');
check('page_jamfor_form: csrf + fält', contains($jamforForm, 'name="csrf"')
    && contains($jamforForm, 'name="annual_kwh"'));
check('page_jamfor_form: värde escapas (XSS)', !contains($jamforForm, $xss)
    && contains($jamforForm, '&lt;script&gt;'));
check('page_jamfor_form: fel visas', contains($jamforForm, 'Felmeddelande'));

$result = page_jamfor_result([
    'area' => 'SE3', 'annual_kwh' => 5000, 'current_annual_kr' => 9000,
    'testdata' => true,
    'assumptions' => ['Spotpris enligt senaste 12 månaderna.', 'Elnät och skatt oförändrade.'],
    'offers' => [
        ['supplier' => 'Exempel Energi AB', 'annual_kr' => 7500, 'price_ore' => 88.5,
         'monthly_fee_kr' => 39, 'contract_type' => 'Rörligt',
         'url' => 'https://example.se/erbjudande', 'testdata' => true],
        ['supplier' => $xss, 'annual_kr' => 8200, 'contract_type' => 'Timpris'],
    ],
]);
check('page_jamfor_result: Reklam-märkning', contains($result, 'Reklam'));
check('page_jamfor_result: rankningskriterier', contains($result, 'Rankningskriterier'));
check('page_jamfor_result: TESTDATA märks', contains($result, 'TESTDATA'));
check('page_jamfor_result: leverantör escapas (XSS)', !contains($result, $xss));
check('page_jamfor_result: antaganden visas', contains($result, 'Antaganden'));
check('page_jamfor_result: tomt resultat hanteras',
    contains(page_jamfor_result([]), 'Reklam'));

$premium = page_premium(29, null);
check('page_premium: 29 kr/mån inkl. moms', contains($premium, '29 kr/mån inkl. moms'));
check('page_premium: 14 dagar gratis', contains($premium, '14 dagar gratis'));
check('page_premium: inloggad premium-användare',
    contains(page_premium(29, ['is_premium' => true]), 'Premium är aktivt'));

$avsluta = page_premium_avsluta($csrf, ['status' => 'active',
    'current_period_end' => '2027-01-31']);
check('page_premium_avsluta: csrf + period', contains($avsluta, 'name="csrf"')
    && contains($avsluta, '2027-01-31') && contains($avsluta, '29 kr'));

$partners = page_partners($csrf);
check('page_partners: formulär + öppen ersättning',
    contains($partners, 'name="csrf"') && contains($partners, 'öppet redovisad'));

$maklare = page_maklare($csrf);
check('page_maklare: ersättning till mäklarföretaget öppet redovisad',
    contains($maklare, 'Ersättning till mäklarföretaget enligt avtal, öppet redovisad'));

$foretag = page_foretag($csrf, [
    ['name' => 'Fastighet A', 'address' => 'Exempelgatan 1', 'area' => 'SE3',
     'annual_kwh' => 45000, 'annual_cost_kr' => 62000],
    ['name' => $xss, 'area' => 'SE4', 'testdata' => true],
]);
check('page_foretag: fastigheter + formulär', contains($foretag, 'Fastighet A')
    && contains($foretag, 'name="property_name"'));
check('page_foretag: XSS escapas + TESTDATA', !contains($foretag, $xss)
    && contains($foretag, 'TESTDATA'));

check('page_login: formulär + fel', contains(page_login($csrf, 'Fel lösenord'), 'Fel lösenord')
    && contains(page_login($csrf, null), 'name="password"'));
check('page_register: 29 kr + samtycke', contains(page_register($csrf, null), '29 kr')
    && contains(page_register($csrf, null), 'name="consent"'));
check('page_forgot: formulär', contains(page_forgot($csrf), 'name="email"'));
$reset = page_reset($csrf, 'token-' . $xss);
check('page_reset: token escapas', !contains($reset, $xss)
    && contains($reset, 'name="token"'));

$dashboard = page_dashboard(
    ['name' => 'Test Testsson', 'email' => 'test@exempel.se', 'is_premium' => true,
     'subscription' => ['current_period_end' => '2027-01-31']],
    ['postcode' => '123 45', 'area' => 'SE3', 'annual_kwh' => 5000],
    ['supplier' => 'Exempel Energi AB', 'contract_type' => 'Rörligt', 'ends_at' => '2027-06-30'],
    [['created_at' => '2026-12-30', 'message' => 'Priset sjunker i SE3.', 'status' => 'skickad']],
    [['created_at' => '2026-12-20', 'area' => 'SE3', 'annual_kwh' => 5000,
      'current_annual_kr' => 9000, 'best_annual_kr' => 7500]],
    $csrf
);
check('page_dashboard: användare + premium + avtal',
    contains($dashboard, 'Test Testsson') && contains($dashboard, 'Premium är aktivt')
    && contains($dashboard, 'Exempel Energi AB'));
check('page_dashboard: notiser + jämförelser + csrf',
    contains($dashboard, 'Priset sjunker') && contains($dashboard, '7 500 kr')
    && contains($dashboard, 'name="csrf"'));
check('page_dashboard: tom data kraschar inte',
    contains(page_dashboard(null, null, null, [], [], $csrf), 'konto'));

$partnerDash = page_partner_dashboard(
    ['company' => 'Exempel Mäkleri AB', 'status' => 'active',
     'referral_url' => 'https://freeline.se/energybridge/portal/?ref=EXEMPEL'],
    [['created_at' => '2026-12-28', 'type' => 'jämförelse', 'status' => 'klar', 'amount_kr' => 0]],
    [['period' => '2026-12', 'amount_kr' => 450.50, 'status' => 'att betala']]
);
check('page_partner_dashboard: länk + ersättning',
    contains($partnerDash, 'Exempel Mäkleri AB') && contains($partnerDash, '450,50'));

$admin = page_admin(
    ['users' => 12, 'premium_active' => 3, 'partners_pending' => 1],
    [['id' => 7, 'company' => 'Ny Partner AB', 'email' => 'partner@exempel.se',
      'status' => 'pending', 'created_at' => '2026-12-29']],
    [['id' => 3, 'partner' => 'Exempel Mäkleri AB', 'period' => '2026-12',
      'amount_kr' => 450.50, 'status' => 'pending']],
    $csrf
);
check('page_admin: statistik + åtgärder med csrf',
    contains($admin, 'Användare') && contains($admin, 'approve_partner')
    && contains($admin, 'mark_commission_paid') && contains($admin, 'name="csrf"'));

/* ---- hela sidor genom layout ------------------------------------- */
$fullPages = [
    'home' => layout('Billigare el', $home),
    'elpriser' => layout('Elpriser SE3', $elpriser, ['active' => 'elpriser']),
    'jamfor' => layout('Jämför', $result, ['active' => 'jamfor']),
    'premium' => layout('Premium', $premium, ['active' => 'premium']),
    'dashboard' => layout('Mitt konto', $dashboard,
        ['user' => ['name' => 'Test'], 'active' => 'konto']),
];
foreach ($fullPages as $name => $html) {
    check("hel sida $name: logotyp + doctype",
        contains($html, '<!DOCTYPE html>') && contains($html, '<b>Energy</b><i>Bridge</i>'));
}

echo "\n" . ($failures === 0
    ? "PASS — alla $checks kontroller gröna.\n"
    : "FAIL — $failures av $checks kontroller misslyckades.\n");
exit($failures === 0 ? 0 : 1);

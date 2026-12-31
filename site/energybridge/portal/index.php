<?php
/**
 * EnergyBridge portal — front controller (PHP-port av Python-backenden).
 * Körs på freeline.se/energybridge/portal/ (Simply.com delad hosting).
 * Alla rutter: /, elpriser, jamfor, premium, premium-avsluta, partners,
 * maklare, foretag, login, register, forgot, reset, dashboard,
 * partner-dashboard, admin, healthz, api/prices, api/savings,
 * webhooks/stripe, dashboard/export, dashboard/delete, logout.
 * Både "login" och "login.php" accepteras (vyerna länkar .php).
 */

declare(strict_types=1);

require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/view.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/savings.php';
require __DIR__ . '/lib/prices.php';
require __DIR__ . '/lib/premium.php';
require __DIR__ . '/lib/monitor.php';
require __DIR__ . '/lib/pages.php';

security_headers();
init_db();

function eb_route(): string
{
    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?? '/';
    $path = preg_replace('#^.*/portal/?#', '', $path) ?? '';
    $path = trim($path, '/');
    $path = preg_replace('/\.php$/', '', $path) ?? '';
    return $path === 'index' ? '' : $path;
}

function eb_base_url(): string
{
    $config = eb_load_config();
    if (!empty($config['base_url'])) {
        return rtrim((string) $config['base_url'], '/');
    }
    $scheme = eb_is_https() ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'freeline.se';
    return $scheme . '://' . $host . '/energybridge/portal';
}

function eb_redirect(string $to): never
{
    header('Location: ' . $to, true, 303);
    exit;
}

function eb_json(array $data, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function eb_page(string $title, string $content, ?array $user, string $active = '', ?string $flash = null): never
{
    echo layout($title, $content, ['user' => $user, 'active' => $active, 'flash' => $flash]);
    exit;
}

function eb_require_csrf(): void
{
    if (!verify_csrf($_POST['csrf'] ?? null)) {
        http_response_code(403);
        echo layout('Fel', '<section class="wrap"><div class="card"><h1>CSRF-token saknas eller ogiltig</h1>'
            . '<p><a href="./">Till startsidan</a></p></div></section>', ['user' => current_user()]);
        exit;
    }
}

function eb_prices_for(string $area, bool $fetch = true): array
{
    $today = date('Y-m-d');
    $points = cached_prices($area, $today);
    if (!$points && $fetch) {
        try {
            cache_prices(fetch_day($today, $area));
            $points = cached_prices($area, $today);
        } catch (Throwable) {
            $points = []; // data saknas — fabricera aldrig
        }
    }
    return $points;
}

function eb_products(): array
{
    return db()->query('SELECT * FROM products WHERE active = 1 ORDER BY id')
        ->fetchAll(PDO::FETCH_ASSOC);
}

function eb_product_contract(array $p): array
{
    return [
        'name' => (string) $p['name'], 'type' => (string) $p['type'],
        'markup_ore' => (float) $p['markup_ore'],
        'fixed_ore' => $p['fixed_ore'] === null ? null : (float) $p['fixed_ore'],
        'monthly_fee_kr' => (float) $p['monthly_fee_kr'],
        'binding_months' => (int) $p['binding_months'],
        'supplier' => (string) ($p['supplier'] ?? ''),
        'is_test_data' => (bool) $p['is_test_data'],
    ];
}

$route = eb_route();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$user = current_user();
$premiumPrice = (float) (get_config('premium_price_kr_month', '29') ?? '29');

// Referral-spårning: ?ref=EB-XXXX sätter cookie 30 dagar (godkänd partner).
if (!empty($_GET['ref']) && preg_match('/^[A-Za-z0-9-]{3,32}$/', (string) $_GET['ref'])) {
    $st = db()->prepare("SELECT id FROM partners WHERE ref_code = ? AND status = 'approved'");
    $st->execute([(string) $_GET['ref']]);
    if ($st->fetch()) {
        setcookie('eb_ref', (string) $_GET['ref'], [
            'expires' => time() + 2592000, 'path' => '/energybridge/portal/',
            'secure' => eb_is_https(), 'httponly' => true, 'samesite' => 'Lax',
        ]);
    }
}

try {
    if ($method === 'GET') {
        switch ($route) {
            case '':
                $prices = [];
                foreach (EB_AREAS as $area) {
                    $points = eb_prices_for($area, false);
                    $prices[$area] = $points ? summarize($points) : null;
                }
                eb_page('Billigare el — mer kvar till livet',
                    page_home($prices, $premiumPrice), $user, 'home');
            case 'elpriser':
                $area = in_array($_GET['area'] ?? '', EB_AREAS, true) ? $_GET['area'] : 'SE3';
                $points = eb_prices_for($area);
                eb_page('Dagens elpriser ' . $area,
                    page_elpriser($area, $points ? summarize($points) : null, $points),
                    $user, 'elpriser');
            case 'jamfor':
                eb_page('Jämför elavtal', page_jamfor_form(csrf_token(), [], null), $user, 'jamfor');
            case 'premium':
                eb_page('Premium — bevakning 29 kr/mån',
                    page_premium($premiumPrice, $user), $user, 'premium',
                    isset($_GET['premium']) ? 'Tack! Premium aktiveras när betalningen bekräftats.' : null);
            case 'premium-avsluta':
                $u = require_login('login.php');
                $st = db()->prepare('SELECT * FROM subscriptions WHERE user_id = ?');
                $st->execute([$u['id']]);
                eb_page('Ångerrätt / avsluta Premium',
                    page_premium_avsluta(csrf_token(), $st->fetch(PDO::FETCH_ASSOC) ?: null),
                    $u, 'premium');
            case 'partners':
                eb_page('Bli partner', page_partners(csrf_token()), $user, 'partners');
            case 'maklare':
            case 'partners-maklare':
                eb_page('Mäklarpartner', page_maklare(csrf_token()), $user, 'partners');
            case 'foretag':
                $props = [];
                if ($user) {
                    $st = db()->prepare('SELECT * FROM properties WHERE user_id = ? ORDER BY id');
                    $st->execute([$user['id']]);
                    $props = $st->fetchAll(PDO::FETCH_ASSOC);
                }
                eb_page('För företag och fastigheter',
                    page_foretag(csrf_token(), $props), $user, 'foretag');
            case 'login':
                if ($user) {
                    eb_redirect('dashboard.php');
                }
                eb_page('Logga in', page_login(csrf_token(),
                    isset($_GET['aterstalld']) ? 'Lösenordet är ändrat — logga in med det nya lösenordet.' : null), null);
            case 'register':
                if ($user) {
                    eb_redirect('dashboard.php');
                }
                eb_page('Skapa konto', page_register(csrf_token(), null), null);
            case 'forgot':
                eb_page('Glömt lösenord', page_forgot(csrf_token()), null);
            case 'reset':
                eb_page('Återställ lösenord',
                    page_reset(csrf_token(), (string) ($_GET['token'] ?? '')), null);
            case 'dashboard':
                $u = require_login('login.php');
                $st = db()->prepare('SELECT * FROM profiles WHERE user_id = ?');
                $st->execute([$u['id']]);
                $profile = $st->fetch(PDO::FETCH_ASSOC) ?: null;
                $st = db()->prepare('SELECT * FROM saved_contracts WHERE user_id = ? ORDER BY id DESC LIMIT 1');
                $st->execute([$u['id']]);
                $contract = $st->fetch(PDO::FETCH_ASSOC) ?: null;
                $st = db()->prepare('SELECT * FROM price_alerts WHERE user_id = ? AND active = 1 ORDER BY id');
                $st->execute([$u['id']]);
                $alerts = $st->fetchAll(PDO::FETCH_ASSOC);
                $st = db()->prepare('SELECT * FROM analyses WHERE user_id = ? ORDER BY id DESC LIMIT 10');
                $st->execute([$u['id']]);
                $analyses = $st->fetchAll(PDO::FETCH_ASSOC);
                eb_page('Mitt konto',
                    page_dashboard($u, $profile, $contract, $alerts, $analyses, csrf_token()),
                    $u, 'dashboard',
                    isset($_GET['premium']) ? 'Tack! Premium aktiveras när betalningen bekräftats.' : null);
            case 'dashboard/export':
                $u = require_login('login.php');
                $export = ['user' => $u];
                foreach (['profiles' => 'user_id', 'saved_contracts' => 'user_id',
                          'analyses' => 'user_id', 'price_alerts' => 'user_id',
                          'switch_requests' => 'user_id', 'properties' => 'user_id',
                          'payments' => 'user_id', 'subscriptions' => 'user_id'] as $table => $col) {
                    $st = db()->prepare("SELECT * FROM $table WHERE $col = ?");
                    $st->execute([$u['id']]);
                    $export[$table] = $st->fetchAll(PDO::FETCH_ASSOC);
                }
                header('Content-Disposition: attachment; filename="energybridge-export.json"');
                eb_json($export);
            case 'partner-dashboard':
                $u = require_login('login.php');
                $st = db()->prepare('SELECT * FROM partners WHERE user_id = ? ORDER BY id DESC LIMIT 1');
                $st->execute([$u['id']]);
                $partner = $st->fetch(PDO::FETCH_ASSOC) ?: null;
                $conversions = $commissions = [];
                if ($partner) {
                    $st = db()->prepare('SELECT * FROM conversions WHERE partner_id = ? ORDER BY id DESC');
                    $st->execute([$partner['id']]);
                    $conversions = $st->fetchAll(PDO::FETCH_ASSOC);
                    $st = db()->prepare('SELECT * FROM commissions WHERE partner_id = ? ORDER BY id DESC');
                    $st->execute([$partner['id']]);
                    $commissions = $st->fetchAll(PDO::FETCH_ASSOC);
                }
                eb_page('Partnerpanel',
                    page_partner_dashboard($partner, $conversions, $commissions), $u, 'partners');
            case 'admin':
                $u = require_role('admin');
                $stats = [];
                foreach (['users', 'partners', 'conversions', 'commissions', 'analyses'] as $t) {
                    $stats[$t] = (int) db()->query("SELECT COUNT(*) FROM $t")->fetchColumn();
                }
                $partners = db()->query('SELECT * FROM partners ORDER BY id DESC')
                    ->fetchAll(PDO::FETCH_ASSOC);
                $commissions = db()->query('SELECT * FROM commissions ORDER BY id DESC')
                    ->fetchAll(PDO::FETCH_ASSOC);
                eb_page('Admin', page_admin($stats, $partners, $commissions, csrf_token()), $u, 'admin');
            case 'healthz':
                eb_json(['status' => 'ok', 'service' => 'energybridge', 'schema_version' => 5]);
            case 'api/prices':
                $area = in_array($_GET['area'] ?? '', EB_AREAS, true) ? $_GET['area'] : null;
                if (!$area) {
                    eb_json(['error' => 'ogiltigt elområde'], 400);
                }
                $points = eb_prices_for($area, ($_GET['fetch'] ?? '') === '1');
                if (!$points) {
                    eb_json(['error' => 'data saknas i cache', 'area' => $area,
                             'hint' => 'använd ?fetch=1 för att hämta från källan'], 404);
                }
                eb_json(['area' => $area, 'date' => date('Y-m-d'),
                         'source' => EB_PRICE_SOURCE_NAME, 'unit' => 'öre/kWh',
                         'currency' => 'SEK', 'vat' => 'exkl. moms (verifierat 2026-12-30)',
                         'summary' => summarize($points), 'points' => $points]);
            default:
                http_response_code(404);
                eb_page('Sidan finns inte',
                    '<section class="wrap"><div class="card"><h1>Sidan finns inte</h1>'
                    . '<p><a href="./">Till startsidan</a></p></div></section>', $user);
        }
    }

    if ($method === 'POST') {
        // Stripe-webhook: signaturverifiering, ingen CSRF.
        if ($route === 'webhooks/stripe') {
            $config = eb_load_config();
            $secret = (string) ($config['stripe']['webhook_secret'] ?? '');
            if ($secret === '') {
                eb_json(['error' => 'webhook_not_configured'], 503);
            }
            $payload = file_get_contents('php://input') ?: '';
            if (strlen($payload) > 1048576) {
                eb_json(['error' => 'bad_payload'], 400);
            }
            $header = $_SERVER['HTTP_STRIPE_SIGNATURE'] ?? '';
            $timestamp = null;
            $sigs = [];
            foreach (explode(',', $header) as $part) {
                $kv = explode('=', trim($part), 2);
                if (count($kv) !== 2) {
                    continue;
                }
                if ($kv[0] === 't') {
                    $timestamp = (int) $kv[1];
                }
                if ($kv[0] === 'v1') {
                    $sigs[] = $kv[1];
                }
            }
            $expected = hash_hmac('sha256', $timestamp . '.' . $payload, $secret);
            $valid = $timestamp !== null && abs(time() - $timestamp) <= 300
                && array_filter($sigs, fn ($s) => hash_equals($expected, $s));
            if (!$valid) {
                eb_json(['error' => 'bad_signature'], 400);
            }
            $event = json_decode($payload, true);
            if (!is_array($event)) {
                eb_json(['error' => 'bad_json'], 400);
            }
            eb_json(premium_apply_webhook($event));
        }
        if ($route === 'api/savings') {
            $input = json_decode(file_get_contents('php://input') ?: '', true);
            if (!is_array($input)) {
                eb_json(['error' => 'ogiltig JSON'], 400);
            }
            try {
                $result = compare(
                    $input['current'] ?? [],
                    $input['alternatives'] ?? array_map('eb_product_contract', eb_products()),
                    $input['customer'] ?? [],
                    (float) ($input['spot_avg_ore'] ?? get_config('spot_assumption_ore', '80')),
                    ['spot_source' => (string) ($input['spot_source'] ?? 'antagande'),
                     'northern_deduction' => !empty($input['northern_deduction'])]
                );
                eb_json($result);
            } catch (InvalidArgumentException $e) {
                eb_json(['error' => $e->getMessage()], 400);
            }
        }

        eb_require_csrf();
        switch ($route) {
            case 'register':
                if (($_POST['password'] ?? '') !== ($_POST['password_confirm'] ?? '')) {
                    eb_page('Skapa konto', page_register(csrf_token(), 'Lösenorden matchar inte.'), null);
                }
                $res = register_user((string) ($_POST['email'] ?? ''), (string) ($_POST['password'] ?? ''));
                if (!$res['ok']) {
                    eb_page('Skapa konto', page_register(csrf_token(), $res['error']), null);
                }
                // Partnerattribution + samtycke.
                $ref = $_COOKIE['eb_ref'] ?? null;
                if ($ref) {
                    $st = db()->prepare("SELECT id FROM partners WHERE ref_code = ? AND status = 'approved'");
                    $st->execute([$ref]);
                    if ($partner = $st->fetch(PDO::FETCH_ASSOC)) {
                        db()->prepare('UPDATE users SET attributed_partner_id = ?, consent_at = ? WHERE id = ?')
                            ->execute([$partner['id'], now_iso(), $res['user_id']]);
                        db()->prepare('INSERT INTO consents(user_id,partner_id,kind,created_at) VALUES(?,?,?,?)')
                            ->execute([$res['user_id'], $partner['id'], 'referral', now_iso()]);
                    }
                }
                login_user((int) $res['user_id']);
                eb_redirect('dashboard.php');
            case 'login':
                $res = attempt_login((string) ($_POST['email'] ?? ''), (string) ($_POST['password'] ?? ''));
                if (!$res['ok']) {
                    eb_page('Logga in', page_login(csrf_token(), $res['error']), null);
                }
                eb_redirect('dashboard.php');
            case 'logout':
                logout_user();
                eb_redirect('./');
            case 'forgot':
                // Generiskt svar oavsett om kontot finns. Token mejlas via
                // outbox-utkast tills SMTP är konfigurerat — skickas aldrig här.
                $token = create_password_reset((string) ($_POST['email'] ?? ''));
                if ($token) {
                    $email = normalize_email((string) $_POST['email']);
                    $st = db()->prepare('SELECT id FROM users WHERE email = ?');
                    $st->execute([$email]);
                    if ($row = $st->fetch(PDO::FETCH_ASSOC)) {
                        monitor_draft((int) $row['id'], 'password_reset', $email,
                            'Återställ ditt lösenord — EnergyBridge',
                            "Hej,\n\nÅterställ lösenordet inom 1 timme: "
                            . eb_base_url() . "/reset.php?token=$token\n\n"
                            . "Bad du inte om detta kan du ignorera mejlet.\n\nEnergyBridge\n",
                            'reset:' . hash('sha256', $token));
                    }
                }
                eb_page('Glömt lösenord', page_forgot(csrf_token()), null,
                    '', 'Om kontot finns skickas en återställningslänk till e-posten.');
            case 'reset':
                if (($_POST['password'] ?? '') !== ($_POST['password_confirm'] ?? '')) {
                    eb_page('Återställ lösenord',
                        page_reset(csrf_token(), (string) ($_POST['token'] ?? '')), null,
                        '', 'Lösenorden matchar inte.');
                }
                if (!consume_password_reset((string) ($_POST['token'] ?? ''), (string) ($_POST['password'] ?? ''))) {
                    eb_page('Återställ lösenord',
                        page_reset(csrf_token(), (string) ($_POST['token'] ?? '')), null,
                        '', 'Länken är ogiltig eller har gått ut. Begär en ny.');
                }
                eb_redirect('login.php?aterstalld=1');
            case 'jamfor':
                $postcode = preg_replace('/\D/', '', (string) ($_POST['postcode'] ?? ''));
                $area = in_array($_POST['area'] ?? '', EB_AREAS, true)
                    ? $_POST['area'] : (area_from_postcode($postcode) ?? 'SE3');
                $annualKwh = (float) str_replace(',', '.', (string) ($_POST['annual_kwh'] ?? '0'));
                if ($annualKwh <= 0) {
                    eb_page('Jämför elavtal',
                        page_jamfor_form(csrf_token(), $_POST, 'Ange din årsförbrukning i kWh.'), $user, 'jamfor');
                }
                $points = eb_prices_for($area);
                $spot = $points ? summarize($points)['mean_ore']
                    : (float) (get_config('spot_assumption_ore', '80') ?? '80');
                $spotSource = $points
                    ? 'dagens medelpris ' . date('Y-m-d') . ' från elprisetjustnu.se (exkl. moms)'
                    : 'antagande (prisdata saknas just nu)';
                $currentType = in_array($_POST['contract_type'] ?? '', ['rorligt', 'fast', 'tim'], true)
                    ? $_POST['contract_type'] : 'rorligt';
                $currentPrice = (float) str_replace(',', '.', (string) ($_POST['current_price_ore'] ?? '0'));
                $current = [
                    'name' => (string) ($_POST['current_supplier'] ?? '') ?: 'Ditt nuvarande avtal',
                    'type' => $currentType,
                    'markup_ore' => $currentType === 'fast' ? 0.0 : max(0.0, $currentPrice - $spot),
                    'fixed_ore' => $currentType === 'fast' ? $currentPrice : null,
                    'monthly_fee_kr' => (float) str_replace(',', '.', (string) ($_POST['monthly_fee_kr'] ?? '0')),
                ];
                $customer = ['annual_kwh' => $annualKwh, 'area' => $area, 'postcode' => $postcode];
                $result = compare($current, array_map('eb_product_contract', eb_products()),
                    $customer, $spot, ['spot_source' => $spotSource]);
                if ($user) {
                    db()->prepare('INSERT INTO analyses(user_id,result_json,created_at) VALUES(?,?,?)')
                        ->execute([$user['id'], json_encode($result, JSON_UNESCAPED_UNICODE), now_iso()]);
                }
                eb_page('Din jämförelse', page_jamfor_result($result), $user, 'jamfor');
            case 'premium':
                $u = require_login('login.php');
                $url = premium_create_checkout($u, eb_base_url());
                eb_redirect($url ?? EB_PREMIUM_PAYMENT_LINK);
            case 'premium-avsluta':
                $u = require_login('login.php');
                if (empty($_POST['confirm'])) {
                    eb_redirect('premium-avsluta.php');
                }
                $res = premium_cancel((int) $u['id']);
                $msg = $res === null
                    ? 'Ingen aktiv prenumeration hittades.'
                    : ($res['kind'] === 'withdrawal'
                        ? 'Ångerrätten är utnyttjad och prenumerationen avslutad. Referens: ' . $res['reference']
                        : 'Uppsägningen är registrerad till periodens slut. Referens: ' . $res['reference']);
                eb_page('Ångerrätt / avsluta Premium',
                    page_premium_avsluta(csrf_token(), null), $u, 'premium', $msg);
            case 'partners':
            case 'maklare':
                $category = $route === 'maklare' ? 'maklare' : 'partner';
                $company = trim((string) ($_POST['company'] ?? ''));
                $email = normalize_email((string) ($_POST['email'] ?? ''));
                if ($company === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
                    eb_page('Bli partner', $route === 'maklare'
                        ? page_maklare(csrf_token()) : page_partners(csrf_token()),
                        $user, 'partners', 'Fyll i företag och en giltig e-post.');
                }
                db()->prepare('INSERT INTO partners(user_id,company,orgnr,category,contact_name,email,status,created_at) VALUES(?,?,?,?,?,?,\'pending\',?)')
                    ->execute([$user['id'] ?? null, $company,
                               (string) ($_POST['orgnr'] ?? ''), $category,
                               (string) ($_POST['name'] ?? ''), $email, now_iso()]);
                eb_page('Tack för din ansökan',
                    '<section class="wrap"><div class="card"><h1>Tack!</h1>'
                    . '<p>Din partneransökan är mottagen och granskas manuellt. '
                    . 'Vi svarar skriftligt via e-post.</p></div></section>',
                    $user, 'partners');
            case 'foretag':
                $u = require_login('login.php');
                $name = trim((string) ($_POST['property_name'] ?? ''));
                if ($name !== '') {
                    db()->prepare('INSERT INTO properties(user_id,name,area,annual_kwh) VALUES(?,?,?,?)')
                        ->execute([$u['id'], $name,
                                   in_array($_POST['area'] ?? '', EB_AREAS, true) ? $_POST['area'] : null,
                                   (float) str_replace(',', '.', (string) ($_POST['annual_kwh'] ?? '0')) ?: null]);
                }
                eb_redirect('foretag.php');
            case 'dashboard':
                $u = require_login('login.php');
                $action = (string) ($_POST['action'] ?? 'profile');
                if ($action === 'profile') {
                    $postcode = preg_replace('/\D/', '', (string) ($_POST['postcode'] ?? ''));
                    $area = in_array($_POST['area'] ?? '', EB_AREAS, true)
                        ? $_POST['area'] : area_from_postcode($postcode);
                    $kwh = (float) str_replace(',', '.', (string) ($_POST['annual_kwh'] ?? '0')) ?: null;
                    $st = db()->prepare('SELECT user_id FROM profiles WHERE user_id = ?');
                    $st->execute([$u['id']]);
                    if ($st->fetch()) {
                        db()->prepare('UPDATE profiles SET postcode=?, area=?, annual_kwh=? WHERE user_id=?')
                            ->execute([$postcode, $area, $kwh, $u['id']]);
                    } else {
                        db()->prepare('INSERT INTO profiles(user_id,postcode,area,annual_kwh) VALUES(?,?,?,?)')
                            ->execute([$u['id'], $postcode, $area, $kwh]);
                    }
                } elseif ($action === 'alert') {
                    $area = in_array($_POST['area'] ?? '', EB_AREAS, true) ? $_POST['area'] : 'SE3';
                    $threshold = (float) str_replace(',', '.', (string) ($_POST['threshold_ore'] ?? '0'));
                    $st = db()->prepare('SELECT COUNT(*) FROM price_alerts WHERE user_id = ? AND active = 1');
                    $st->execute([$u['id']]);
                    if ($threshold > 0 && (int) $st->fetchColumn() < 20) {
                        db()->prepare('INSERT INTO price_alerts(user_id,area,threshold_ore,active,created_at) VALUES(?,?,?,1,?)')
                            ->execute([$u['id'], $area, $threshold, now_iso()]);
                    }
                } elseif ($action === 'alert_delete') {
                    db()->prepare('UPDATE price_alerts SET active = 0 WHERE id = ? AND user_id = ?')
                        ->execute([(int) ($_POST['alert_id'] ?? 0), $u['id']]);
                } elseif ($action === 'switch') {
                    $productId = (int) ($_POST['product_id'] ?? 0);
                    $st = db()->prepare('SELECT id FROM products WHERE id = ? AND active = 1');
                    $st->execute([$productId]);
                    if ($st->fetch()) {
                        db()->prepare('INSERT INTO switch_requests(user_id,product_id,status,consent_at,created_at) VALUES(?,?,\'requested\',?,?)')
                            ->execute([$u['id'], $productId, now_iso(), now_iso()]);
                    }
                } elseif ($action === 'delete') {
                    // GDPR-radering: persondata bort, betalningar anonymiseras (bokföring 7 år).
                    $pdo = db();
                    foreach (['profiles', 'saved_contracts', 'analyses', 'price_alerts',
                              'switch_requests', 'consents', 'password_resets', 'sessions'] as $t) {
                        $pdo->prepare("DELETE FROM $t WHERE user_id = ?")->execute([$u['id']]);
                    }
                    $st = $pdo->prepare('SELECT id FROM properties WHERE user_id = ?');
                    $st->execute([$u['id']]);
                    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $pid) {
                        $pdo->prepare('DELETE FROM property_periods WHERE property_id = ?')->execute([$pid]);
                    }
                    $pdo->prepare('DELETE FROM properties WHERE user_id = ?')->execute([$u['id']]);
                    $pdo->prepare('UPDATE payments SET user_id = NULL WHERE user_id = ?')->execute([$u['id']]);
                    $pdo->prepare('DELETE FROM subscriptions WHERE user_id = ?')->execute([$u['id']]);
                    $pdo->prepare('UPDATE partners SET user_id = NULL, email = NULL, contact_name = NULL WHERE user_id = ?')
                        ->execute([$u['id']]);
                    $pdo->prepare('DELETE FROM users WHERE id = ?')->execute([$u['id']]);
                    logout_user();
                    eb_redirect('./');
                }
                eb_redirect('dashboard.php');
            case 'admin':
                $u = require_role('admin');
                $action = (string) ($_POST['action'] ?? '');
                if ($action === 'approve_partner' || $action === 'reject_partner') {
                    $partnerId = (int) ($_POST['partner_id'] ?? 0);
                    $st = db()->prepare('SELECT * FROM partners WHERE id = ?');
                    $st->execute([$partnerId]);
                    $partner = $st->fetch(PDO::FETCH_ASSOC);
                    if ($partner && $partner['status'] === 'pending') {
                        if ($action === 'approve_partner') {
                            $refCode = $partner['ref_code'] ?: 'EB-' . strtoupper(bin2hex(random_bytes(4)));
                            db()->prepare("UPDATE partners SET status = 'approved', ref_code = ? WHERE id = ?")
                                ->execute([$refCode, $partnerId]);
                        } else {
                            db()->prepare("UPDATE partners SET status = 'rejected' WHERE id = ?")
                                ->execute([$partnerId]);
                        }
                    }
                } elseif ($action === 'mark_commission_paid') {
                    db()->prepare("UPDATE commissions SET status = 'paid', updated_at = ? WHERE id = ? AND status = 'earned'")
                        ->execute([now_iso(), (int) ($_POST['commission_id'] ?? 0)]);
                } elseif ($action === 'config') {
                    foreach (['premium_price_kr_month', 'premium_trial_days', 'spot_assumption_ore'] as $key) {
                        if (isset($_POST[$key]) && is_numeric($_POST[$key])) {
                            set_config($key, (string) $_POST[$key]);
                        }
                    }
                }
                eb_redirect('admin.php');
            default:
                http_response_code(404);
                eb_page('Sidan finns inte',
                    '<section class="wrap"><div class="card"><h1>Sidan finns inte</h1></div></section>', $user);
        }
    }
    http_response_code(405);
    echo 'Method not allowed';
} catch (Throwable $e) {
    error_log('EnergyBridge portal: ' . get_class($e) . ' ' . $e->getMessage());
    http_response_code(500);
    echo layout('Fel', '<section class="wrap"><div class="card"><h1>Något gick fel</h1>'
        . '<p>Försök igen om en stund. Felet är loggat utan dina uppgifter.</p></div></section>',
        ['user' => $user ?? null]);
}

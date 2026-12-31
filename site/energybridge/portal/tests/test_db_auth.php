<?php
declare(strict_types=1);

/**
 * CLI-test för lib/db.php + lib/auth.php mot temporär SQLite.
 * Kör: php tests/test_db_auth.php   (exit 0 = allt grönt)
 */

require_once dirname(__DIR__) . '/lib/view.php'; // esc()/csrf_field()
require_once dirname(__DIR__) . '/lib/auth.php';

$passed = 0;
$failed = 0;

function check(string $name, bool $condition): void
{
    global $passed, $failed;
    if ($condition) {
        $passed++;
        echo "PASS  {$name}\n";
    } else {
        $failed++;
        echo "FAIL  {$name}\n";
    }
}

$tmpDb = sys_get_temp_dir() . '/eb-test-' . bin2hex(random_bytes(6)) . '.sqlite';
$config = ['db' => ['driver' => 'sqlite', 'path' => $tmpDb]];

try {
    /* --- Init + seed --- */
    $pdo = init_db($config);
    check('init_db returnerar PDO (sqlite)', $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite');

    $tables = $pdo->query(
        "SELECT name FROM sqlite_master WHERE type='table'"
    )->fetchAll(PDO::FETCH_COLUMN);
    $expected = [
        'users', 'sessions', 'profiles', 'saved_contracts', 'analyses',
        'price_alerts', 'switch_requests', 'organizations', 'offices',
        'partners', 'products', 'commission_rules', 'conversions',
        'commissions', 'consents', 'properties', 'property_periods',
        'config', 'price_cache', 'payments', 'subscriptions',
        'webhook_events', 'email_outbox', 'alert_events', 'password_resets',
        'rate_limits',
    ];
    check('alla 25 Python-tabeller + rate_limits finns',
        array_diff($expected, $tables) === []);

    check('seed config premium 29 kr', get_config('premium_price_kr_month') === '29');
    check('seed config trial 14 dagar', get_config('premium_trial_days') === '14');
    check('seed config spot-antagande 80', get_config('spot_assumption_ore') === '80');
    check('get_config default vid saknad nyckel', get_config('saknas', 'x') === 'x');

    set_config('premium_price_kr_month', '29');
    set_config('test_nyckel', 'värde');
    check('set_config/get_config roundtrip', get_config('test_nyckel') === 'värde');
    set_config('test_nyckel', 'nytt');
    check('set_config uppdaterar befintlig', get_config('test_nyckel') === 'nytt');

    $products = $pdo->query('SELECT * FROM products')->fetchAll();
    check('6 TEST-produkter seedade', count($products) === 6);
    check('alla produkter is_test_data=1 + TEST-namn',
        array_reduce($products, fn($ok, $p) => $ok
            && (int)$p['is_test_data'] === 1
            && str_starts_with((string)$p['supplier'], 'TEST'), true));
    $rules = $pdo->query('SELECT * FROM commission_rules')->fetchAll();
    check('5 TEST-provisionsregler is_test_data=1',
        count($rules) === 5
        && array_reduce($rules, fn($ok, $r) => $ok && (int)$r['is_test_data'] === 1, true));

    // Idempotent: andra init ska inte dubblera seed.
    eb_db_reset();
    init_db($config);
    check('init idempotent (produkter fortfarande 6)',
        (int)db()->query('SELECT COUNT(*) FROM products')->fetchColumn() === 6);
    check('init idempotent (regler fortfarande 5)',
        (int)db()->query('SELECT COUNT(*) FROM commission_rules')->fetchColumn() === 5);

    /* --- Användare + lösenord --- */
    $userId = create_user('Test@Example.se', 'hemligt-losenord-1');
    check('create_user returnerar id', $userId > 0);
    $row = db()->query('SELECT * FROM users WHERE id = ' . $userId)->fetch();
    check('e-post normaliserad till gemener', $row['email'] === 'test@example.se');
    check('lösenord hashat (ej klartext, password_verify ok)',
        $row['pw_hash'] !== 'hemligt-losenord-1'
        && password_verify('hemligt-losenord-1', (string)$row['pw_hash']));

    try {
        create_user('test@example.se', 'annat-losenord-123');
        check('dubblett-e-post avvisas', false);
    } catch (InvalidArgumentException $e) {
        check('dubblett-e-post avvisas generiskt', $e->getMessage() === EB_ERR_REGISTER);
    }
    try {
        create_user('kort@example.se', 'kort');
        check('för kort lösenord avvisas', false);
    } catch (InvalidArgumentException) {
        check('för kort lösenord avvisas', true);
    }

    /* --- Login rätt/fel --- */
    $wrong = attempt_login('test@example.se', 'fel-losenord-123', '192.0.2.1');
    check('login fel lösenord nekas generiskt',
        $wrong['ok'] === false && $wrong['error'] === EB_ERR_LOGIN);
    $unknown = attempt_login('finns-inte@example.se', 'vad-som-helst-123', '192.0.2.1');
    check('login okänd e-post samma generiska fel',
        $unknown['ok'] === false && $unknown['error'] === EB_ERR_LOGIN);

    $login = attempt_login('test@example.se', 'hemligt-losenord-1', '192.0.2.1');
    check('login rätt lösenord ok + token', $login['ok'] === true && !empty($login['token']));
    check('användare utan pw_hash utåt', !isset($login['user']['pw_hash']));

    // Sessionstoken lagras hashad, aldrig i klartext.
    $stored = db()->query('SELECT token FROM sessions')->fetchColumn();
    check('sessionstoken sha256-hashad i DB',
        $stored === hash('sha256', $login['token']) && $stored !== $login['token']);

    // Cookie-alternativ: HttpOnly, SameSite=Lax, 7 dagar.
    $opts = eb_cookie_options(time() + EB_SESSION_TTL);
    check('cookie HttpOnly + SameSite=Lax',
        $opts['httponly'] === true && $opts['samesite'] === 'Lax');
    $_SERVER['HTTPS'] = 'on';
    check('cookie Secure vid HTTPS', eb_cookie_options(time())['secure'] === true);
    unset($_SERVER['HTTPS']);

    // current_user via cookie (login_user satte $_COOKIE).
    eb_auth_reset_cache();
    $me = current_user();
    check('current_user från session-cookie',
        $me !== null && $me['email'] === 'test@example.se');

    /* --- CSRF inloggad --- */
    $csrf = csrf_token();
    check('CSRF-token från session (64 hex)', (bool)preg_match('/^[a-f0-9]{64}$/', $csrf));
    check('verify_csrf rätt token', verify_csrf($csrf) === true);
    check('verify_csrf fel token nekas', verify_csrf(str_repeat('0', 64)) === false);
    check('verify_csrf tom nekas', verify_csrf('') === false && verify_csrf(null) === false);
    check('csrf_field innehåller token', str_contains(csrf_field($csrf), $csrf));

    /* --- Rotation vid login --- */
    $oldToken = $login['token'];
    $login2 = attempt_login('test@example.se', 'hemligt-losenord-1', '192.0.2.1');
    check('andra login ger ny token (rotation)',
        $login2['ok'] === true && $login2['token'] !== $oldToken);
    $_COOKIE[EB_SESSION_COOKIE] = $oldToken;
    eb_auth_reset_cache();
    check('gammal token ogiltig efter rotation', current_user() === null);
    $_COOKIE[EB_SESSION_COOKIE] = $login2['token'];
    eb_auth_reset_cache();
    check('ny token giltig', current_user() !== null);

    /* --- require_login / require_role (CLI kastar) --- */
    check('require_login ok inloggad', require_login()['id'] === $userId);
    check('require_role customer ok', require_role('customer')['id'] === $userId);
    try {
        require_role('admin');
        check('require_role admin nekas för customer', false);
    } catch (RuntimeException $e) {
        check('require_role admin nekas för customer (403)', $e->getCode() === 403);
    }
    logout_user();
    eb_auth_reset_cache();
    check('logout tömmer session', current_user() === null);
    try {
        require_login();
        check('require_login nekas utloggad', false);
    } catch (RuntimeException $e) {
        check('require_login nekas utloggad (401)', $e->getCode() === 401);
    }

    /* --- Anonym CSRF (före login) --- */
    unset($_COOKIE[EB_CSRF_COOKIE]);
    $anon = csrf_token();
    check('anonym CSRF-token skapas + cookie sätts',
        (bool)preg_match('/^[a-f0-9]{64}$/', $anon)
        && ($_COOKIE[EB_CSRF_COOKIE] ?? '') === $anon);
    check('anonym verify_csrf rätt/fel',
        verify_csrf($anon) === true && verify_csrf(str_repeat('1', 64)) === false);

    /* --- Rate limiting --- */
    create_user('spam@example.se', 'riktigt-losenord-1');
    $blockedAt = null;
    for ($i = 1; $i <= 6; $i++) {
        $r = attempt_login('spam@example.se', 'fel-' . $i . '-losenord', '198.51.100.7');
        if (($r['error'] ?? '') === EB_ERR_RATE_LIMIT) {
            $blockedAt = $i;
            break;
        }
    }
    check('rate limit triggas efter 5 misslyckade login', $blockedAt === 6);
    $stillBlocked = attempt_login('spam@example.se', 'riktigt-losenord-1', '198.51.100.7');
    check('rätt lösenord blockeras under rate limit',
        $stillBlocked['ok'] === false && $stillBlocked['error'] === EB_ERR_RATE_LIMIT);
    $otherIp = attempt_login('spam@example.se', 'riktigt-losenord-1', '198.51.100.8');
    check('annan IP ej blockerad (nyckel IP+e-post)', $otherIp['ok'] === true);
    logout_user();

    /* --- Lösenordsåterställning --- */
    $resetToken = create_password_reset('test@example.se', '192.0.2.9');
    check('reset-token skapas', is_string($resetToken) && strlen($resetToken) === 64);
    check('reset okänd e-post ger null (generiskt utåt)',
        create_password_reset('saknas@example.se', '192.0.2.9') === null);
    check('reset-token inlöses + nytt lösenord',
        consume_password_reset((string)$resetToken, 'nytt-losenord-456') === true);
    check('reset-token engångs (andra inlösen nekas)',
        consume_password_reset((string)$resetToken, 'annat-losenord-789') === false);
    check('login med nytt lösenord efter reset',
        attempt_login('test@example.se', 'nytt-losenord-456', '192.0.2.10')['ok'] === true);
    logout_user();

    /* --- Priscache roundtrip --- */
    $points = [
        ['area' => 'SE3', 'ts' => '2026-12-31T00:00:00+01:00',
         'price_ore_per_kwh' => 85.5, 'source' => 'test', 'unit' => 'ore/kWh',
         'currency' => 'SEK', 'quality' => 'ok'],
        ['area' => 'SE3', 'ts' => '2026-12-31T01:00:00+01:00',
         'price_ore_per_kwh' => 90.25, 'source' => 'test', 'unit' => 'ore/kWh',
         'currency' => 'SEK', 'quality' => 'ok'],
        ['area' => 'SE4', 'ts' => '2026-12-31T00:00:00+01:00',
         'price_ore_per_kwh' => 110.0, 'source' => 'test', 'unit' => 'ore/kWh',
         'currency' => 'SEK', 'quality' => 'ok'],
    ];
    check('cache_prices sätter in 3', cache_prices($points) === 3);
    check('cache_prices dubbletter ignoreras', cache_prices($points) === 0);
    $cached = cached_prices('SE3', '2026-12-31');
    check('cached_prices roundtrip SE3 (2 punkter, sorterade)',
        count($cached) === 2
        && (float)$cached[0]['price_ore_per_kwh'] === 85.5
        && (float)$cached[1]['price_ore_per_kwh'] === 90.25);
    check('cached_prices annan dag tom', cached_prices('SE3', '2026-12-30') === []);

    /* --- esc + headers --- */
    check('esc() XSS-skydd',
        esc('<script>alert("x")</script>')
            === '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'
        && esc(null) === '');
    $headers = security_headers();
    $joined = implode("\n", $headers);
    check('säkerhetsheaders CSP/nosniff/frame',
        str_contains($joined, 'Content-Security-Policy:')
        && str_contains($joined, 'X-Content-Type-Options: nosniff')
        && str_contains($joined, "frame-ancestors 'none'"));
    check('ingen HSTS utan HTTPS', !str_contains($joined, 'Strict-Transport-Security'));
} finally {
    eb_db_reset();
    foreach ([$tmpDb, $tmpDb . '-wal', $tmpDb . '-shm', $tmpDb . '-journal'] as $f) {
        if (is_file($f)) {
            unlink($f);
        }
    }
}

echo str_repeat('-', 50) . "\n";
echo "Resultat: {$passed} PASS, {$failed} FAIL\n";
exit($failed === 0 ? 0 : 1);

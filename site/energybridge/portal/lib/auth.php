<?php
declare(strict_types=1);

/**
 * EnergyBridge portal — autentisering och säkerhet.
 *
 * - Lösenord: password_hash/password_verify (PASSWORD_DEFAULT).
 * - Sessioner i DB: cookien bär en slumpad token, DB lagrar bara
 *   sha256-hashen. Cookie HttpOnly + SameSite=Lax + Secure vid HTTPS,
 *   7 dagars livslängd, rotation (ny token) vid varje inloggning.
 * - CSRF: token per session; före inloggning anonym double-submit-cookie.
 * - Rate limiting i DB-tabellen rate_limits per IP+e-post för
 *   login/register/reset. Felmeddelanden är generiska (avslöjar aldrig
 *   om e-posten finns).
 *
 * Config (portal/.config.php, server-only), alla nycklar valfria:
 *   'auth' => ['cookie_path' => '/energybridge/portal/',
 *              'login_path' => '/energybridge/portal/login',
 *              'force_secure_cookie' => true]
 */

require_once __DIR__ . '/db.php';

if (PHP_SAPI !== 'cli'
    && realpath((string)($_SERVER['SCRIPT_FILENAME'] ?? '')) === __FILE__) {
    http_response_code(404);
    exit;
}

const EB_SESSION_COOKIE = 'eb_session';
const EB_CSRF_COOKIE = 'eb_csrf';
const EB_SESSION_TTL = 7 * 24 * 3600;      // 7 dagar
const EB_RESET_TTL = 3600;                  // 1 timme
const EB_MIN_PASSWORD_LENGTH = 10;

/** Generiskt inloggningsfel — samma oavsett orsak. */
const EB_ERR_LOGIN = 'Fel e-post eller lösenord.';
const EB_ERR_RATE_LIMIT = 'För många försök. Vänta en stund och försök igen.';
const EB_ERR_REGISTER = 'Kontot kunde inte skapas. Kontrollera uppgifterna och försök igen.';

/** HTML-escape för utskrift (XSS-skydd). Använd alltid vid echo av data. */
// esc() definieras i lib/view.php (enda definitionen, undviker kollision).

function eb_auth_config(string $key, mixed $default = null): mixed
{
    $config = eb_load_config();
    return $config['auth'][$key] ?? $default;
}

function eb_is_https(): bool
{
    $https = strtolower((string)($_SERVER['HTTPS'] ?? ''));
    return $https === 'on' || $https === '1'
        || (int)($_SERVER['SERVER_PORT'] ?? 0) === 443;
}

/**
 * Säkerhetsheaders. Returnerar header-listan (testbar) och skickar den
 * när det går (ej CLI, headers ej redan skickade). HSTS endast över HTTPS.
 *
 * @return array<int,string>
 */
function security_headers(): array
{
    $headers = [
        "Content-Security-Policy: default-src 'self'; base-uri 'self'; "
            . "form-action 'self'; frame-ancestors 'none'; object-src 'none'; "
            . "img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
            . "script-src 'self'",
        'X-Content-Type-Options: nosniff',
        'X-Frame-Options: DENY',
        'Referrer-Policy: strict-origin-when-cross-origin',
        'Permissions-Policy: camera=(), microphone=(), geolocation=()',
        'Cross-Origin-Opener-Policy: same-origin',
    ];
    if (eb_is_https()) {
        $headers[] = 'Strict-Transport-Security: max-age=31536000; includeSubDomains';
    }
    if (PHP_SAPI !== 'cli' && !headers_sent()) {
        foreach ($headers as $header) {
            header($header);
        }
    }
    return $headers;
}

/** Klient-IP från REMOTE_ADDR. Forwarded-headers litas aldrig på. */
function client_ip(): string
{
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    return filter_var($ip, FILTER_VALIDATE_IP) !== false ? $ip : '0.0.0.0';
}

function normalize_email(string $email): string
{
    return strtolower(trim($email));
}

/* ------------------------------------------------------------------ */
/* Rate limiting                                                       */
/* ------------------------------------------------------------------ */

/**
 * Policy per bucket: [max försök, fönster i sekunder, räkna bara misslyckade].
 * Login räknar misslyckade försök; register/reset räknar alla försök.
 */
function eb_rate_policy(string $bucket): array
{
    return match ($bucket) {
        'login' => [5, 900, true],
        'register' => [5, 3600, false],
        'reset' => [3, 3600, false],
        default => [10, 900, false],
    };
}

function eb_rate_key(string $bucket, string $ip, string $email): string
{
    return hash('sha256', $bucket . '|' . $ip . '|' . normalize_email($email));
}

/** True om försöket får göras (gränsen ej nådd i fönstret). */
function rate_limit_allowed(string $bucket, string $ip, string $email): bool
{
    [$max, $window, $failuresOnly] = eb_rate_policy($bucket);
    $sql = 'SELECT COUNT(*) FROM rate_limits
            WHERE bucket = ? AND key_hash = ? AND attempted_at >= ?'
        . ($failuresOnly ? ' AND success = 0' : '');
    $stmt = db()->prepare($sql);
    $stmt->execute([$bucket, eb_rate_key($bucket, $ip, $email), time() - $window]);
    return (int)$stmt->fetchColumn() < $max;
}

function rate_limit_record(string $bucket, string $ip, string $email, bool $success): void
{
    db()->prepare(
        'INSERT INTO rate_limits(bucket, key_hash, attempted_at, success)
         VALUES(?, ?, ?, ?)'
    )->execute([$bucket, eb_rate_key($bucket, $ip, $email), time(), $success ? 1 : 0]);
    // Opportunistisk städning av gamla rader (äldre än ett dygn).
    if (random_int(1, 50) === 1) {
        db()->prepare('DELETE FROM rate_limits WHERE attempted_at < ?')
            ->execute([time() - 86400]);
    }
}

/** Rensa misslyckade försök efter lyckad inloggning. */
function rate_limit_clear(string $bucket, string $ip, string $email): void
{
    db()->prepare('DELETE FROM rate_limits WHERE bucket = ? AND key_hash = ?')
        ->execute([$bucket, eb_rate_key($bucket, $ip, $email)]);
}

/* ------------------------------------------------------------------ */
/* Användare                                                           */
/* ------------------------------------------------------------------ */

/** Hämta användare på e-post (inkl. pw_hash — internt bruk). */
function eb_find_user_by_email(string $email): ?array
{
    $stmt = db()->prepare('SELECT * FROM users WHERE email = ?');
    $stmt->execute([normalize_email($email)]);
    $user = $stmt->fetch();
    return $user === false ? null : $user;
}

/** Ta bort hemliga fält innan användarraden lämnas utåt. */
function eb_public_user(array $user): array
{
    unset($user['pw_hash'], $user['salt']);
    $user['id'] = (int)$user['id'];
    return $user;
}

/**
 * Skapa användare (lågnivå, ingen rate limit). Kastar
 * InvalidArgumentException med generisk text vid ogiltig indata eller
 * upptagen e-post — avslöjar inte vilket.
 */
function create_user(string $email, string $password, string $role = 'customer'): int
{
    $email = normalize_email($email);
    if (filter_var($email, FILTER_VALIDATE_EMAIL) === false
        || strlen($password) < EB_MIN_PASSWORD_LENGTH
        || !in_array($role, ['customer', 'partner', 'admin'], true)) {
        throw new InvalidArgumentException(EB_ERR_REGISTER);
    }
    try {
        db()->prepare(
            "INSERT INTO users(email, pw_hash, salt, role, created_at)
             VALUES(?, ?, '', ?, ?)"
        )->execute([
            $email,
            password_hash($password, PASSWORD_DEFAULT),
            $role,
            now_iso(),
        ]);
    } catch (PDOException) {
        // Unik e-post eller annat DB-fel — samma generiska svar.
        throw new InvalidArgumentException(EB_ERR_REGISTER);
    }
    return (int)db()->lastInsertId();
}

/**
 * Registrering med rate limit (IP+e-post).
 *
 * @return array{ok:bool, user_id?:int, error?:string}
 */
function register_user(string $email, string $password, ?string $ip = null): array
{
    $ip ??= client_ip();
    if (!rate_limit_allowed('register', $ip, $email)) {
        return ['ok' => false, 'error' => EB_ERR_RATE_LIMIT];
    }
    rate_limit_record('register', $ip, $email, false);
    try {
        $userId = create_user($email, $password);
    } catch (InvalidArgumentException $e) {
        return ['ok' => false, 'error' => $e->getMessage()];
    }
    return ['ok' => true, 'user_id' => $userId];
}

/**
 * Verifiera inloggningsuppgifter. Null vid fel — samma svar för okänd
 * e-post och fel lösenord, och dummy-verify jämnar ut svarstiden.
 */
function verify_credentials(string $email, string $password): ?array
{
    $user = eb_find_user_by_email($email);
    if ($user === null) {
        // Dummy-hash så okänd e-post tar lika lång tid som fel lösenord.
        static $dummy = null;
        $dummy ??= password_hash(bin2hex(random_bytes(16)), PASSWORD_DEFAULT);
        password_verify($password, $dummy);
        return null;
    }
    if (!password_verify($password, (string)$user['pw_hash'])) {
        return null;
    }
    if (password_needs_rehash((string)$user['pw_hash'], PASSWORD_DEFAULT)) {
        db()->prepare('UPDATE users SET pw_hash = ? WHERE id = ?')
            ->execute([password_hash($password, PASSWORD_DEFAULT), $user['id']]);
    }
    return eb_public_user($user);
}

/* ------------------------------------------------------------------ */
/* Sessioner                                                           */
/* ------------------------------------------------------------------ */

/** Cookie-alternativ för sessions-/CSRF-cookies (testbar ren funktion). */
function eb_cookie_options(int $expires): array
{
    return [
        'expires' => $expires,
        'path' => (string)eb_auth_config('cookie_path', '/energybridge/portal/'),
        'secure' => eb_is_https() || (bool)eb_auth_config('force_secure_cookie', false),
        'httponly' => true,
        'samesite' => 'Lax',
    ];
}

function eb_set_cookie(string $name, string $value, int $expires): void
{
    if (PHP_SAPI === 'cli') {
        return; // CLI/tester sätter $_COOKIE manuellt.
    }
    setcookie($name, $value, eb_cookie_options($expires));
}

/**
 * Skapa session för användaren och sätt cookie. Rotation: eventuell
 * befintlig session från cookien ogiltigförklaras alltid, så en stulen
 * eller fixerad token aldrig överlever en inloggning.
 * Returnerar klartext-token (DB lagrar bara sha256-hashen).
 */
function login_user(int $userId): string
{
    $oldToken = (string)($_COOKIE[EB_SESSION_COOKIE] ?? '');
    if ($oldToken !== '') {
        db()->prepare('DELETE FROM sessions WHERE token = ?')
            ->execute([hash('sha256', $oldToken)]);
    }
    // Städa utgångna sessioner opportunistiskt.
    db()->prepare('DELETE FROM sessions WHERE expires_at < ?')->execute([now_iso()]);

    $token = bin2hex(random_bytes(32));
    $csrf = bin2hex(random_bytes(32));
    $expires = time() + EB_SESSION_TTL;
    db()->prepare(
        'INSERT INTO sessions(token, user_id, csrf, expires_at) VALUES(?, ?, ?, ?)'
    )->execute([
        hash('sha256', $token),
        $userId,
        $csrf,
        gmdate('Y-m-d\TH:i:s+00:00', $expires),
    ]);
    eb_set_cookie(EB_SESSION_COOKIE, $token, $expires);
    $_COOKIE[EB_SESSION_COOKIE] = $token;
    $GLOBALS['eb_current_user'] = null;
    $GLOBALS['eb_current_session'] = null;
    return $token;
}

/** Logga ut: radera sessionen i DB och töm cookien. */
function logout_user(): void
{
    $token = (string)($_COOKIE[EB_SESSION_COOKIE] ?? '');
    if ($token !== '') {
        db()->prepare('DELETE FROM sessions WHERE token = ?')
            ->execute([hash('sha256', $token)]);
    }
    eb_set_cookie(EB_SESSION_COOKIE, '', time() - 3600);
    unset($_COOKIE[EB_SESSION_COOKIE]);
    $GLOBALS['eb_current_user'] = null;
    $GLOBALS['eb_current_session'] = null;
}

/** Aktuell sessionsrad utifrån cookie, eller null. Cachas per request. */
function eb_current_session(): ?array
{
    if (($GLOBALS['eb_current_session'] ?? null) !== null) {
        return $GLOBALS['eb_current_session'] ?: null;
    }
    $token = (string)($_COOKIE[EB_SESSION_COOKIE] ?? '');
    $session = null;
    if ($token !== '') {
        $stmt = db()->prepare(
            'SELECT * FROM sessions WHERE token = ? AND expires_at >= ?'
        );
        $stmt->execute([hash('sha256', $token), now_iso()]);
        $row = $stmt->fetch();
        $session = $row === false ? null : $row;
    }
    $GLOBALS['eb_current_session'] = $session ?? false;
    return $session;
}

/** Inloggad användare (utan hemliga fält) eller null. */
function current_user(): ?array
{
    if (($GLOBALS['eb_current_user'] ?? null) !== null) {
        return $GLOBALS['eb_current_user'] ?: null;
    }
    $user = null;
    $session = eb_current_session();
    if ($session !== null) {
        $stmt = db()->prepare('SELECT * FROM users WHERE id = ?');
        $stmt->execute([(int)$session['user_id']]);
        $row = $stmt->fetch();
        $user = $row === false ? null : eb_public_user($row);
    }
    $GLOBALS['eb_current_user'] = $user ?? false;
    return $user;
}

/** Nollställ auth-cachen (tester / efter cookie-byte i samma process). */
function eb_auth_reset_cache(): void
{
    $GLOBALS['eb_current_user'] = null;
    $GLOBALS['eb_current_session'] = null;
}

/**
 * Hela inloggningsflödet med rate limit (IP+e-post) och generiska fel.
 *
 * @return array{ok:bool, user?:array, token?:string, error?:string}
 */
function attempt_login(string $email, string $password, ?string $ip = null): array
{
    $ip ??= client_ip();
    if (!rate_limit_allowed('login', $ip, $email)) {
        return ['ok' => false, 'error' => EB_ERR_RATE_LIMIT];
    }
    $user = verify_credentials($email, $password);
    if ($user === null) {
        rate_limit_record('login', $ip, $email, false);
        return ['ok' => false, 'error' => EB_ERR_LOGIN];
    }
    rate_limit_clear('login', $ip, $email);
    $token = login_user((int)$user['id']);
    return ['ok' => true, 'user' => $user, 'token' => $token];
}

/**
 * Kräv inloggning. Webben: redirect till login-sidan och avsluta.
 * CLI (tester): kastar RuntimeException med kod 401.
 */
function require_login(?string $redirectUrl = null): array
{
    $user = current_user();
    if ($user !== null) {
        return $user;
    }
    if (PHP_SAPI === 'cli') {
        throw new RuntimeException('Inloggning krävs.', 401);
    }
    $url = $redirectUrl
        ?? (string)eb_auth_config('login_path', '/energybridge/portal/login');
    header('Location: ' . $url, true, 302);
    exit;
}

/**
 * Kräv någon av angivna roller. Webben: 403-svar och avsluta.
 * CLI (tester): kastar RuntimeException med kod 401/403.
 *
 * @param string|array<int,string> $roles
 */
function require_role(string|array $roles): array
{
    $user = require_login();
    if (in_array($user['role'], (array)$roles, true)) {
        return $user;
    }
    if (PHP_SAPI === 'cli') {
        throw new RuntimeException('Otillräcklig behörighet.', 403);
    }
    http_response_code(403);
    security_headers();
    echo '403 — Otillräcklig behörighet.';
    exit;
}

/* ------------------------------------------------------------------ */
/* CSRF                                                                */
/* ------------------------------------------------------------------ */

/**
 * CSRF-token för formulär. Inloggad: sessionens token. Anonym:
 * double-submit — slumpad token i HttpOnly-cookie som formuläret
 * speglar i dolt fält; servern jämför fält mot cookie.
 */
function csrf_token(): string
{
    $session = eb_current_session();
    if ($session !== null) {
        return (string)$session['csrf'];
    }
    $token = (string)($_COOKIE[EB_CSRF_COOKIE] ?? '');
    if (!preg_match('/^[a-f0-9]{64}$/', $token)) {
        $token = bin2hex(random_bytes(32));
        eb_set_cookie(EB_CSRF_COOKIE, $token, time() + EB_SESSION_TTL);
        $_COOKIE[EB_CSRF_COOKIE] = $token;
    }
    return $token;
}

/** Dolt formulärfält med CSRF-token. */
// csrf_field($token) definieras i lib/view.php; anropa csrf_field(csrf_token()).

/** Verifiera inskickad CSRF-token (konstant tid). */
function verify_csrf(?string $submitted): bool
{
    if ($submitted === null || $submitted === '') {
        return false;
    }
    $session = eb_current_session();
    $expected = $session !== null
        ? (string)$session['csrf']
        : (string)($_COOKIE[EB_CSRF_COOKIE] ?? '');
    return $expected !== '' && hash_equals($expected, $submitted);
}

/* ------------------------------------------------------------------ */
/* Lösenordsåterställning                                              */
/* ------------------------------------------------------------------ */

/**
 * Skapa återställningstoken för e-posten. Returnerar klartext-token
 * (skickas via mejl av anroparen) eller null om kontot saknas/rate
 * limit nåtts — anroparen svarar alltid generiskt utåt.
 * Endast sha256-hash lagras i DB.
 */
function create_password_reset(string $email, ?string $ip = null): ?string
{
    $ip ??= client_ip();
    if (!rate_limit_allowed('reset', $ip, $email)) {
        return null;
    }
    rate_limit_record('reset', $ip, $email, false);
    $user = eb_find_user_by_email($email);
    if ($user === null) {
        return null;
    }
    $token = bin2hex(random_bytes(32));
    db()->prepare(
        'INSERT INTO password_resets(user_id, token_hash, expires_at, created_at)
         VALUES(?, ?, ?, ?)'
    )->execute([
        (int)$user['id'],
        hash('sha256', $token),
        gmdate('Y-m-d\TH:i:s+00:00', time() + EB_RESET_TTL),
        now_iso(),
    ]);
    return $token;
}

/**
 * Lös in återställningstoken: sätter nytt lösenord, markerar token
 * använd och ogiltigförklarar alla användarens sessioner.
 */
function consume_password_reset(string $token, string $newPassword): bool
{
    if (strlen($newPassword) < EB_MIN_PASSWORD_LENGTH) {
        return false;
    }
    $stmt = db()->prepare(
        'SELECT * FROM password_resets
         WHERE token_hash = ? AND used_at IS NULL AND expires_at >= ?'
    );
    $stmt->execute([hash('sha256', $token), now_iso()]);
    $reset = $stmt->fetch();
    if ($reset === false) {
        return false;
    }
    db()->prepare('UPDATE users SET pw_hash = ? WHERE id = ?')
        ->execute([password_hash($newPassword, PASSWORD_DEFAULT), (int)$reset['user_id']]);
    db()->prepare('UPDATE password_resets SET used_at = ? WHERE id = ?')
        ->execute([now_iso(), (int)$reset['id']]);
    db()->prepare('DELETE FROM sessions WHERE user_id = ?')
        ->execute([(int)$reset['user_id']]);
    eb_auth_reset_cache();
    return true;
}

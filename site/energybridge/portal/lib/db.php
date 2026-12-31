<?php
declare(strict_types=1);

/**
 * EnergyBridge portal — databaslager (PDO).
 *
 * Port av Python-backendens eb/db.py (schema v5) till PHP 8.3 för
 * Simply.com delad hosting. Stödjer SQLite (standard, ingen config
 * krävs) och MySQL via server-only config i portal/.config.php:
 *
 *   <?php return [
 *       'db' => ['driver' => 'sqlite', 'path' => 'data/energybridge.sqlite'],
 *       // eller:
 *       // 'db' => ['driver' => 'mysql', 'host' => '...', 'port' => 3306,
 *       //          'dbname' => '...', 'user' => '...', 'pass' => '...'],
 *   ];
 *
 * Utan .config.php används SQLite-filen portal/data/energybridge.sqlite.
 * Inga hemligheter får ligga i repo — .config.php är gitignore:ad.
 *
 * Utöver Python-schemats tabeller finns rate_limits (auth-spärren i
 * lib/auth.php) och schema_migrations (paritet med Python).
 */

// Direktåtkomst via webben ska aldrig köra biblioteksfilen.
if (PHP_SAPI !== 'cli'
    && realpath((string)($_SERVER['SCRIPT_FILENAME'] ?? '')) === __FILE__) {
    http_response_code(404);
    exit;
}

/** Portalens rotkatalog (förälder till lib/). */
function eb_portal_dir(): string
{
    return dirname(__DIR__);
}

/**
 * Läs portal/.config.php (server-only, returnerar array — samma mönster
 * som site/flagships/api/stripe-webhook.php). Saknas filen eller är den
 * trasig returneras tom array och standardvärden gäller.
 */
function eb_load_config(): array
{
    static $config = null;
    if ($config !== null) {
        return $config;
    }
    $file = eb_portal_dir() . '/.config.php';
    $loaded = is_file($file) ? require $file : null;
    $config = is_array($loaded) ? $loaded : [];
    return $config;
}

/** UTC-tid i ISO 8601 med sekunder, samma format som Python now_iso(). */
function now_iso(): string
{
    return gmdate('Y-m-d\TH:i:s+00:00');
}

/**
 * Skapa PDO-anslutning utifrån config. Relativ SQLite-sökväg tolkas
 * relativt portal-katalogen. Kastar PDOException vid fel — anroparen
 * (index.php) visar generiskt fel, aldrig detaljer för besökaren.
 */
function eb_connect(array $config): PDO
{
    $db = is_array($config['db'] ?? null) ? $config['db'] : [];
    $driver = strtolower((string)($db['driver'] ?? 'sqlite'));
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];

    if ($driver === 'mysql') {
        $host = (string)($db['host'] ?? 'localhost');
        $port = (int)($db['port'] ?? 3306);
        $dbname = (string)($db['dbname'] ?? '');
        $charset = (string)($db['charset'] ?? 'utf8mb4');
        if ($dbname === '') {
            throw new InvalidArgumentException('MySQL-config saknar dbname.');
        }
        $dsn = "mysql:host={$host};port={$port};dbname={$dbname};charset={$charset}";
        return new PDO($dsn, (string)($db['user'] ?? ''), (string)($db['pass'] ?? ''), $options);
    }

    if ($driver !== 'sqlite') {
        throw new InvalidArgumentException('Okänd db-driver: ' . $driver);
    }
    $path = (string)($db['path'] ?? 'data/energybridge.sqlite');
    if ($path !== ':memory:' && !str_starts_with($path, '/')) {
        $path = eb_portal_dir() . '/' . $path;
    }
    if ($path !== ':memory:') {
        $dir = dirname($path);
        if (!is_dir($dir)) {
            mkdir($dir, 0700, true);
        }
    }
    $pdo = new PDO('sqlite:' . $path, null, null, $options);
    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec('PRAGMA busy_timeout = 5000');
    if ($path !== ':memory:') {
        $pdo->exec('PRAGMA journal_mode = WAL');
        $pdo->exec('PRAGMA synchronous = NORMAL');
    }
    return $pdo;
}

/**
 * Schema: alla tabeller från eb/db.py. Platshållare översätts per driver:
 * {PK} autoinkrementerande primärnyckel, {INT}, {REAL}, {STR} kort sträng
 * (indexerbar/unik även i MySQL), {TS} ISO-tidsstämpel som text.
 * TEXT behålls för långa fält (body, result_json) i båda drivrutinerna.
 * users.salt finns kvar för schemaparitet; PHP:s password_hash bäddar in
 * saltet i hashen, så kolumnen lämnas tom ('').
 *
 * @return array<string,string> tabellnamn => DDL med platshållare
 */
function eb_schema(): array
{
    return [
        'users' => "CREATE TABLE IF NOT EXISTS users(
            id {PK}, email {STR} UNIQUE NOT NULL, pw_hash {STR} NOT NULL,
            salt {STR} NOT NULL DEFAULT '', role {STR} NOT NULL DEFAULT 'customer',
            attributed_partner_id {INT}, consent_at {TS},
            premium_status {STR} DEFAULT 'none', created_at {TS} NOT NULL)",
        'sessions' => "CREATE TABLE IF NOT EXISTS sessions(
            token {STR} PRIMARY KEY, user_id {INT} NOT NULL, csrf {STR} NOT NULL,
            expires_at {TS} NOT NULL)",
        'profiles' => "CREATE TABLE IF NOT EXISTS profiles(
            user_id {INT} PRIMARY KEY, postcode {STR}, area {STR},
            housing_type {STR}, annual_kwh {REAL}, heating {STR})",
        'saved_contracts' => "CREATE TABLE IF NOT EXISTS saved_contracts(
            id {PK}, user_id {INT} NOT NULL, name {STR}, type {STR},
            markup_ore {REAL} DEFAULT 0, fixed_ore {REAL},
            monthly_fee_kr {REAL} DEFAULT 0, binding_end {TS},
            break_fee_kr {REAL} DEFAULT 0, grid_monthly_kr {REAL} DEFAULT 0,
            grid_ore_per_kwh {REAL} DEFAULT 0, created_at {TS} NOT NULL)",
        'analyses' => "CREATE TABLE IF NOT EXISTS analyses(
            id {PK}, user_id {INT} NOT NULL, result_json TEXT NOT NULL,
            created_at {TS} NOT NULL)",
        'price_alerts' => "CREATE TABLE IF NOT EXISTS price_alerts(
            id {PK}, user_id {INT} NOT NULL, area {STR} NOT NULL,
            threshold_ore {REAL} NOT NULL, active {INT} DEFAULT 1,
            created_at {TS} NOT NULL)",
        'switch_requests' => "CREATE TABLE IF NOT EXISTS switch_requests(
            id {PK}, user_id {INT} NOT NULL, product_id {INT},
            status {STR} DEFAULT 'requested', consent_at {TS},
            created_at {TS} NOT NULL)",
        'organizations' => "CREATE TABLE IF NOT EXISTS organizations(
            id {PK}, name {STR} NOT NULL)",
        'offices' => "CREATE TABLE IF NOT EXISTS offices(
            id {PK}, org_id {INT}, name {STR} NOT NULL)",
        'partners' => "CREATE TABLE IF NOT EXISTS partners(
            id {PK}, user_id {INT}, company {STR} NOT NULL,
            orgnr {STR} NOT NULL, category {STR} NOT NULL, contact_name {STR},
            email {STR}, status {STR} DEFAULT 'pending', ref_code {STR} UNIQUE,
            org_id {INT}, office_id {INT}, created_at {TS} NOT NULL)",
        'products' => "CREATE TABLE IF NOT EXISTS products(
            id {PK}, supplier {STR}, name {STR} NOT NULL, type {STR} NOT NULL,
            markup_ore {REAL} DEFAULT 0, fixed_ore {REAL},
            monthly_fee_kr {REAL} DEFAULT 0, binding_months {INT} DEFAULT 0,
            is_test_data {INT} DEFAULT 1, active {INT} DEFAULT 1)",
        'commission_rules' => "CREATE TABLE IF NOT EXISTS commission_rules(
            id {PK}, category {STR} NOT NULL, event {STR} NOT NULL,
            amount_kr {REAL} NOT NULL, is_test_data {INT} DEFAULT 1,
            active {INT} DEFAULT 1)",
        'conversions' => "CREATE TABLE IF NOT EXISTS conversions(
            id {PK}, customer_user_id {INT} NOT NULL, partner_id {INT},
            product_id {INT}, status {STR} DEFAULT 'lead',
            created_at {TS} NOT NULL, qualified_at {TS})",
        'commissions' => "CREATE TABLE IF NOT EXISTS commissions(
            id {PK}, conversion_id {INT} NOT NULL, partner_id {INT} NOT NULL,
            amount_kr {REAL} NOT NULL, status {STR} DEFAULT 'pending',
            created_at {TS} NOT NULL, updated_at {TS})",
        'consents' => "CREATE TABLE IF NOT EXISTS consents(
            id {PK}, user_id {INT}, partner_id {INT}, kind {STR},
            created_at {TS} NOT NULL)",
        'properties' => "CREATE TABLE IF NOT EXISTS properties(
            id {PK}, user_id {INT} NOT NULL, name {STR} NOT NULL,
            area {STR}, annual_kwh {REAL})",
        'property_periods' => "CREATE TABLE IF NOT EXISTS property_periods(
            id {PK}, property_id {INT} NOT NULL, period {STR} NOT NULL,
            kwh {REAL} NOT NULL, cost_kr {REAL} NOT NULL)",
        'config' => "CREATE TABLE IF NOT EXISTS config(
            `key` {STR} PRIMARY KEY, value {STR} NOT NULL)",
        'price_cache' => "CREATE TABLE IF NOT EXISTS price_cache(
            id {PK}, area {STR} NOT NULL, ts {TS} NOT NULL,
            price_ore_per_kwh {REAL} NOT NULL, source {STR}, unit {STR},
            currency {STR}, quality {STR}, fetched_at {TS} NOT NULL,
            UNIQUE(area, ts, source))",
        'payments' => "CREATE TABLE IF NOT EXISTS payments(
            id {PK}, user_id {INT}, amount_kr {REAL}, status {STR},
            provider {STR}, provider_ref {STR}, provider_event_id {STR},
            created_at {TS} NOT NULL)",
        'subscriptions' => "CREATE TABLE IF NOT EXISTS subscriptions(
            id {PK}, user_id {INT} UNIQUE NOT NULL, stripe_customer_id {STR},
            stripe_subscription_id {STR} UNIQUE,
            status {STR} NOT NULL DEFAULT 'incomplete', trial_end {TS},
            current_period_end {TS}, cancel_at_period_end {INT} DEFAULT 0,
            started_at {TS}, withdrawn_at {TS}, updated_at {TS})",
        'webhook_events' => "CREATE TABLE IF NOT EXISTS webhook_events(
            event_id {STR} PRIMARY KEY, type {STR}, processed_at {TS} NOT NULL)",
        'email_outbox' => "CREATE TABLE IF NOT EXISTS email_outbox(
            id {PK}, user_id {INT}, kind {STR} NOT NULL,
            recipient {STR} NOT NULL, subject {STR} NOT NULL, body TEXT NOT NULL,
            status {STR} NOT NULL DEFAULT 'draft', dedupe_key {STR} UNIQUE,
            created_at {TS} NOT NULL, sent_at {TS})",
        'alert_events' => "CREATE TABLE IF NOT EXISTS alert_events(
            id {PK}, alert_id {INT} NOT NULL, user_id {INT} NOT NULL,
            event_date {TS} NOT NULL, kind {STR} NOT NULL, detail TEXT,
            created_at {TS} NOT NULL, UNIQUE(alert_id, event_date, kind))",
        'password_resets' => "CREATE TABLE IF NOT EXISTS password_resets(
            id {PK}, user_id {INT} NOT NULL, token_hash {STR} UNIQUE NOT NULL,
            expires_at {TS} NOT NULL, used_at {TS}, created_at {TS} NOT NULL)",
        // Extra utöver Python-schemat: rate limiting för auth (lib/auth.php).
        // key_hash = sha256(bucket|ip|email) — inga klartext-IP/e-post lagras.
        'rate_limits' => "CREATE TABLE IF NOT EXISTS rate_limits(
            id {PK}, bucket {STR} NOT NULL, key_hash {STR} NOT NULL,
            attempted_at {INT} NOT NULL, success {INT} NOT NULL DEFAULT 0)",
        'schema_migrations' => "CREATE TABLE IF NOT EXISTS schema_migrations(
            version {INT} PRIMARY KEY, applied_at {TS} NOT NULL)",
    ];
}

/** Översätt schema-platshållare till drivrutinspecifik DDL. */
function eb_ddl(string $sql, string $driver): string
{
    if ($driver === 'mysql') {
        $sql = strtr($sql, [
            '{PK}' => 'INT AUTO_INCREMENT PRIMARY KEY',
            '{INT}' => 'INT',
            '{REAL}' => 'DOUBLE',
            '{STR}' => 'VARCHAR(191)',
            '{TS}' => 'VARCHAR(40)',
        ]);
        return $sql . ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
    }
    return strtr($sql, [
        '{PK}' => 'INTEGER PRIMARY KEY AUTOINCREMENT',
        '{INT}' => 'INTEGER',
        '{REAL}' => 'REAL',
        '{STR}' => 'TEXT',
        '{TS}' => 'TEXT',
    ]);
}

/**
 * Skapa index idempotent. MySQL saknar CREATE INDEX IF NOT EXISTS,
 * så existensen kontrolleras mot information_schema där.
 */
function eb_create_index(PDO $pdo, string $driver, string $name, string $table, string $columns, bool $unique = false): void
{
    if ($driver === 'mysql') {
        $stmt = $pdo->prepare(
            'SELECT COUNT(*) FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?'
        );
        $stmt->execute([$table, $name]);
        if ((int)$stmt->fetchColumn() > 0) {
            return;
        }
        $pdo->exec(sprintf(
            'CREATE %sINDEX %s ON %s(%s)',
            $unique ? 'UNIQUE ' : '',
            $name,
            $table,
            $columns
        ));
        return;
    }
    // SQLite: partiellt unikt index för payments så flera NULL tillåts
    // (i MySQL tillåter UNIQUE redan flera NULL).
    $where = ($unique && $table === 'payments') ? ' WHERE provider_event_id IS NOT NULL' : '';
    $pdo->exec(sprintf(
        'CREATE %sINDEX IF NOT EXISTS %s ON %s(%s)%s',
        $unique ? 'UNIQUE ' : '',
        $name,
        $table,
        $columns,
        $where
    ));
}

/** INSERT som ignorerar dubbletter, drivrutinsanpassad syntax. */
function eb_insert_ignore(PDO $pdo, string $driver, string $sql, array $params): int
{
    if ($driver === 'mysql') {
        $sql = preg_replace('/^INSERT\s+INTO/i', 'INSERT IGNORE INTO', $sql) ?? $sql;
    } else {
        $sql = preg_replace('/^INSERT\s+INTO/i', 'INSERT OR IGNORE INTO', $sql) ?? $sql;
    }
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    return $stmt->rowCount();
}

/**
 * Standardkonfiguration (samma som db.py DEFAULT_CONFIG).
 * energy_tax_ore sätts medvetet inte: satsen är datumstyrd i
 * beräkningslagret; admin kan sätta nyckeln som uttrycklig override.
 */
function eb_default_config(): array
{
    return [
        'premium_price_kr_month' => '29', // Alexanders beslut 2026-12-22, inkl. moms
        'premium_trial_days' => '14',
        'spot_assumption_ore' => '80',     // används bara märkt som antagande
    ];
}

/** TESTDATA — inga verkliga erbjudanden, inga verkliga leverantörer. */
function eb_test_products(): array
{
    return [
        ['TEST Leverantör A', 'TEST Rörligt Bas', 'rorligt', 6.0, null, 39.0, 0],
        ['TEST Leverantör B', 'TEST Rörligt Låg avgift', 'rorligt', 9.0, null, 0.0, 0],
        ['TEST Leverantör C', 'TEST Fast 12 mån', 'fast', 0.0, 95.0, 29.0, 12],
        ['TEST Leverantör D', 'TEST Fast 36 mån', 'fast', 0.0, 88.0, 29.0, 36],
        ['TEST Leverantör E', 'TEST Kvartspris', 'tim', 4.0, null, 49.0, 0],
        ['TEST Leverantör F', 'TEST Rörligt Premium', 'rorligt', 12.0, null, 59.0, 0],
    ];
}

/** TESTDATA — exempelprovisioner, ej avtalade ersättningar. */
function eb_test_commission_rules(): array
{
    return [
        ['maklare', 'qualified_contract', 300.0],
        ['flyttfirma', 'qualified_contract', 250.0],
        ['partner', 'qualified_contract', 200.0],
        ['maklare', 'premium_customer', 100.0],
        ['partner', 'premium_customer', 75.0],
    ];
}

/**
 * Initiera databasen idempotent: tabeller, index, seed (config +
 * tydligt märkt TEST-data, is_test_data=1) och ev. admin från
 * config/miljö. Kan köras vid varje request; gör ingenting om allt
 * redan finns. Sätter den globala anslutningen som db() returnerar.
 */
function init_db(?array $config = null): PDO
{
    $config ??= eb_load_config();
    $pdo = eb_connect($config);
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);

    foreach (eb_schema() as $ddl) {
        $pdo->exec(eb_ddl($ddl, $driver));
    }
    // Index från Python-migrationerna v2/v5 + rate_limits.
    eb_create_index($pdo, $driver, 'idx_sessions_user', 'sessions', 'user_id');
    eb_create_index($pdo, $driver, 'idx_conversions_partner', 'conversions', 'partner_id');
    eb_create_index($pdo, $driver, 'idx_commissions_partner', 'commissions', 'partner_id');
    eb_create_index($pdo, $driver, 'idx_analyses_user', 'analyses', 'user_id');
    eb_create_index($pdo, $driver, 'idx_price_cache_area_ts', 'price_cache', 'area, ts');
    eb_create_index($pdo, $driver, 'idx_password_resets_user', 'password_resets', 'user_id');
    eb_create_index($pdo, $driver, 'idx_payments_event', 'payments', 'provider_event_id', true);
    eb_create_index($pdo, $driver, 'idx_outbox_status', 'email_outbox', 'status, created_at');
    eb_create_index($pdo, $driver, 'idx_alerts_user', 'price_alerts', 'user_id, active');
    eb_create_index($pdo, $driver, 'idx_contracts_user', 'saved_contracts', 'user_id, id');
    eb_create_index($pdo, $driver, 'idx_properties_user', 'properties', 'user_id');
    eb_create_index($pdo, $driver, 'idx_periods_property', 'property_periods', 'property_id');
    eb_create_index($pdo, $driver, 'idx_rate_limits_key', 'rate_limits', 'bucket, key_hash, attempted_at');

    // Schema-version 5 = paritet med Python-backendens SCHEMA_VERSION.
    eb_insert_ignore($pdo, $driver,
        'INSERT INTO schema_migrations(version, applied_at) VALUES(?, ?)',
        [5, now_iso()]);

    foreach (eb_default_config() as $key => $value) {
        eb_insert_ignore($pdo, $driver,
            'INSERT INTO config(`key`, value) VALUES(?, ?)', [$key, $value]);
    }
    // TEST-seed endast i tom tabell, precis som db.py.
    if ((int)$pdo->query('SELECT COUNT(*) FROM products')->fetchColumn() === 0) {
        $stmt = $pdo->prepare(
            'INSERT INTO products(supplier, name, type, markup_ore, fixed_ore,
             monthly_fee_kr, binding_months, is_test_data)
             VALUES(?, ?, ?, ?, ?, ?, ?, 1)'
        );
        foreach (eb_test_products() as $row) {
            $stmt->execute($row);
        }
    }
    if ((int)$pdo->query('SELECT COUNT(*) FROM commission_rules')->fetchColumn() === 0) {
        $stmt = $pdo->prepare(
            'INSERT INTO commission_rules(category, event, amount_kr, is_test_data)
             VALUES(?, ?, ?, 1)'
        );
        foreach (eb_test_commission_rules() as $row) {
            $stmt->execute($row);
        }
    }

    // Admin skapas ENDAST från config/miljö — aldrig standardlösenord.
    $adminEmail = (string)($config['admin']['email']
        ?? getenv('ENERGYBRIDGE_ADMIN_EMAIL') ?: '');
    $adminPw = (string)($config['admin']['password']
        ?? getenv('ENERGYBRIDGE_ADMIN_PASSWORD') ?: '');
    if ($adminEmail !== '' && $adminPw !== '') {
        if (strlen($adminPw) < 12) {
            throw new InvalidArgumentException(
                'Adminlösenordet måste vara minst 12 tecken.');
        }
        $email = strtolower(trim($adminEmail));
        $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ?');
        $stmt->execute([$email]);
        if ($stmt->fetch() === false) {
            $pdo->prepare(
                "INSERT INTO users(email, pw_hash, salt, role, created_at)
                 VALUES(?, ?, '', 'admin', ?)"
            )->execute([$email, password_hash($adminPw, PASSWORD_DEFAULT), now_iso()]);
        }
    }

    $GLOBALS['eb_pdo'] = $pdo;
    $GLOBALS['eb_pdo_config'] = $config;
    return $pdo;
}

/**
 * Global PDO-anslutning (singleton per request). Initierar schema+seed
 * vid första anropet om init_db() inte redan körts.
 */
function db(): PDO
{
    if (($GLOBALS['eb_pdo'] ?? null) instanceof PDO) {
        return $GLOBALS['eb_pdo'];
    }
    return init_db();
}

/** Nollställ singletonen (tester som byter databas). */
function eb_db_reset(): void
{
    $GLOBALS['eb_pdo'] = null;
    $GLOBALS['eb_pdo_config'] = null;
}

/** Drivrutinsnamn för aktiva anslutningen ('sqlite' eller 'mysql'). */
function eb_driver(): string
{
    return db()->getAttribute(PDO::ATTR_DRIVER_NAME);
}

function get_config(string $key, ?string $default = null): ?string
{
    $stmt = db()->prepare('SELECT value FROM config WHERE `key` = ?');
    $stmt->execute([$key]);
    $value = $stmt->fetchColumn();
    return $value === false ? $default : (string)$value;
}

function set_config(string $key, string|int|float $value): void
{
    if (eb_driver() === 'mysql') {
        $sql = 'INSERT INTO config(`key`, value) VALUES(?, ?)
                ON DUPLICATE KEY UPDATE value = VALUES(value)';
    } else {
        $sql = 'INSERT INTO config(`key`, value) VALUES(?, ?)
                ON CONFLICT(`key`) DO UPDATE SET value = excluded.value';
    }
    db()->prepare($sql)->execute([$key, (string)$value]);
}

/**
 * Spara prispunkter i cachen; dubbletter (area, ts, source) ignoreras.
 * Varje punkt: area, ts, price_ore_per_kwh, source, unit, currency, quality.
 * Returnerar antal nyinsatta rader.
 */
function cache_prices(array $points): int
{
    $inserted = 0;
    foreach ($points as $p) {
        $inserted += eb_insert_ignore(db(), eb_driver(),
            'INSERT INTO price_cache(area, ts, price_ore_per_kwh, source, unit,
             currency, quality, fetched_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?)',
            [
                (string)$p['area'],
                (string)$p['ts'],
                (float)$p['price_ore_per_kwh'],
                $p['source'] ?? null,
                $p['unit'] ?? null,
                $p['currency'] ?? null,
                $p['quality'] ?? null,
                now_iso(),
            ]);
    }
    return $inserted;
}

/**
 * Hämtade priser för elområde och dagprefix (t.ex. '2026-12-31'),
 * sorterade på ts. Samma semantik som db.py cached_prices().
 *
 * @return array<int,array<string,mixed>>
 */
function cached_prices(string $area, string $dayPrefix): array
{
    $stmt = db()->prepare(
        'SELECT * FROM price_cache WHERE area = ? AND ts LIKE ? ORDER BY ts'
    );
    $stmt->execute([$area, $dayPrefix . '%']);
    return $stmt->fetchAll();
}

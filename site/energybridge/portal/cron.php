<?php
/**
 * Bevaknings-cron för Simply.com. Körs schemalagt (t.ex. dagligen 07:00
 * och 13:30) via kontrollpanelens cron: php /sökväg/portal/cron.php --fetch
 * Skapar mejlUTKAST i email_outbox — skickar aldrig.
 * Via webben kräver den config-nyckeln cron_key (?key=...) om den sätts.
 */

declare(strict_types=1);

require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/view.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/savings.php';
require __DIR__ . '/lib/prices.php';
require __DIR__ . '/lib/premium.php';
require __DIR__ . '/lib/monitor.php';

init_db();
$config = eb_load_config();
if (PHP_SAPI !== 'cli') {
    $key = (string) ($config['cron_key'] ?? '');
    if ($key === '' || !hash_equals($key, (string) ($_GET['key'] ?? ''))) {
        http_response_code(403);
        echo 'Forbidden';
        exit;
    }
}
$fetch = PHP_SAPI === 'cli'
    ? in_array('--fetch', $argv ?? [], true)
    : (($_GET['fetch'] ?? '') === '1');
$summary = monitor_run(null, $fetch, (string) ($config['base_url'] ?? 'https://freeline.se/energybridge/portal'));
header('Content-Type: application/json; charset=utf-8');
echo json_encode($summary, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT) . "\n";

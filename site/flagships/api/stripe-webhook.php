<?php
// FlagShips Stripe webhook — åtkomstregel godkänd av Alexander 2026-12-16.
// trialing/active (inkl. uppsagd till periodslut) = åtkomst.
// paused/past_due/unpaid/canceled/incomplete/okänd = stängd (fail-closed, strikt utan grace).
// Signing secret läses från server-only config (aldrig i repo):
//   flagships/api/.config.php  med  <?php return ['webhook_secret' => 'whsec_...'];
// Utan config svarar endpointen 503 och bearbetar ingenting.
declare(strict_types=1);

const PLAN_BY_PRODUCT = [
    'prod_Vop21XoetT4Fmt' => 'premium', // 499 kr/mån totalt
    'prod_Vop2Z6qiOQOtov' => 'private', // 2 990 kr/mån totalt
];
const ACCESS_STATUSES = ['trialing', 'active'];

function respond(int $code, array $body): void {
    http_response_code($code);
    header('Content-Type: application/json');
    echo json_encode($body);
    exit;
}

$configFile = __DIR__ . '/.config.php';
$config = is_file($configFile) ? require $configFile : null;
$secret = is_array($config) ? ($config['webhook_secret'] ?? null) : null;

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    // Hälsokoll utan hemligheter.
    respond(200, ['ok' => true, 'service' => 'flagships-stripe-webhook',
                  'config_present' => is_string($secret) && $secret !== '']);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, ['error' => 'method_not_allowed']);
}
if (!is_string($secret) || $secret === '') {
    respond(503, ['error' => 'webhook_not_configured']);
}

$payload = file_get_contents('php://input');
if ($payload === false || strlen($payload) > 1048576) {
    respond(400, ['error' => 'bad_payload']);
}

// Signaturverifiering (Stripe-Signature: t=...,v1=...) med 5 min tolerans.
$header = $_SERVER['HTTP_STRIPE_SIGNATURE'] ?? '';
$timestamp = null; $signatures = [];
foreach (explode(',', $header) as $part) {
    $kv = explode('=', trim($part), 2);
    if (count($kv) !== 2) continue;
    if ($kv[0] === 't') $timestamp = (int)$kv[1];
    if ($kv[0] === 'v1') $signatures[] = $kv[1];
}
if ($timestamp === null || abs(time() - $timestamp) > 300 || !$signatures) {
    respond(400, ['error' => 'bad_signature']);
}
$expected = hash_hmac('sha256', $timestamp . '.' . $payload, $secret);
$valid = false;
foreach ($signatures as $sig) {
    if (hash_equals($expected, $sig)) { $valid = true; break; }
}
if (!$valid) {
    respond(400, ['error' => 'bad_signature']);
}

$event = json_decode($payload, true);
if (!is_array($event) || empty($event['id']) || empty($event['type'])) {
    respond(400, ['error' => 'bad_event']);
}
if (($event['livemode'] ?? false) !== true) {
    respond(200, ['ignored' => 'not_livemode']);
}

$dataDir = __DIR__ . '/data';
if (!is_dir($dataDir)) mkdir($dataDir, 0700, true);
$storeFile = $dataDir . '/entitlements.json';
$lock = fopen($dataDir . '/.lock', 'c');
if ($lock) flock($lock, LOCK_EX);
$store = ['entitlements' => [], 'processed_events' => [], 'alerts' => []];
if (is_file($storeFile)) {
    $decoded = json_decode((string)file_get_contents($storeFile), true);
    if (is_array($decoded)) $store = array_merge($store, $decoded);
}

if (in_array($event['id'], $store['processed_events'], true)) {
    if ($lock) { flock($lock, LOCK_UN); fclose($lock); }
    respond(200, ['duplicate' => true]);
}

$obj = $event['data']['object'] ?? [];
$type = $event['type'];
$result = 'ignored';

if (strpos($type, 'customer.subscription.') === 0 && !empty($obj['id'])) {
    $plan = null;
    foreach (($obj['items']['data'] ?? []) as $item) {
        $product = $item['price']['product'] ?? null;
        if ($product && isset(PLAN_BY_PRODUCT[$product])) $plan = PLAN_BY_PRODUCT[$product];
    }
    if ($plan !== null) {
        $status = $obj['status'] ?? 'incomplete';
        if ($type === 'customer.subscription.deleted') $status = 'canceled';
        $store['entitlements'][$obj['id']] = [
            'subscription_id' => $obj['id'],
            'customer_id' => $obj['customer'] ?? null,
            'plan' => $plan,
            'stripe_status' => $status,
            'cancel_at_period_end' => !empty($obj['cancel_at_period_end']),
            'current_period_end' => $obj['current_period_end'] ?? null,
            'trial_end' => $obj['trial_end'] ?? null,
            'access' => in_array($status, ACCESS_STATUSES, true),
            'updated_at' => gmdate('c'),
            'last_event' => $type,
        ];
        $result = $type . ':' . $status;
    } else {
        $result = 'ignored:non_flagships_product';
    }
} elseif ($type === 'invoice.payment_failed') {
    $store['alerts'][] = ['at' => gmdate('c'), 'type' => $type,
                           'subscription' => $obj['subscription'] ?? null];
    $result = 'alert:payment_failed';
} elseif ($type === 'checkout.session.completed') {
    $result = 'noted:checkout_completed'; // entitlement sätts av subscription-events
}

$store['processed_events'][] = $event['id'];
if (count($store['processed_events']) > 5000) {
    $store['processed_events'] = array_slice($store['processed_events'], -5000);
}
file_put_contents($storeFile, json_encode($store, JSON_PRETTY_PRINT));
if ($lock) { flock($lock, LOCK_UN); fclose($lock); }
respond(200, ['received' => true, 'result' => $result]);

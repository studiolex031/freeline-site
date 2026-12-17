<?php
// MEMORY OS upload relay — phone -> freeline.se -> Core puller.
// Token-authenticated (SHA-256 hash only; the token itself is never stored
// here). Files live in ./data with web access denied, random names, and are
// deleted by the puller after import. No listing without the token.
declare(strict_types=1);

const TOKEN_HASH = 'd80af6b2264dad29a23284dfe3ca4262afcd2d304eee00426ed3f344d2afcd27';
const MAX_BYTES = 52428800; // 50 MB per segment

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function fail(int $code, string $msg): void {
    http_response_code($code);
    echo json_encode(['error' => $msg]);
    exit;
}

$token = $_SERVER['HTTP_X_RELAY_TOKEN'] ?? '';
if (!hash_equals(TOKEN_HASH, hash('sha256', $token))) {
    fail(401, 'unauthorized');
}

$dir = __DIR__ . '/data';
if (!is_dir($dir)) { mkdir($dir, 0700, true); }
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? '';

if ($method === 'POST' && $action === 'upload') {
    $kind = $_SERVER['HTTP_X_KIND'] ?? 'recording';
    if (!in_array($kind, ['recording', 'enroll'], true)) { fail(400, 'bad kind'); }
    if (($_SERVER['HTTP_X_CONSENT'] ?? '') !== 'true') { fail(400, 'consent required'); }
    $body = file_get_contents('php://input');
    if ($body === false || strlen($body) === 0) { fail(400, 'empty body'); }
    if (strlen($body) > MAX_BYTES) { fail(413, 'too large'); }
    $id = bin2hex(random_bytes(16));
    $meta = [
        'id' => $id, 'kind' => $kind,
        'title' => substr($_SERVER['HTTP_X_TITLE'] ?? 'Inspelning', 0, 200),
        'created' => time(), 'bytes' => strlen($body),
    ];
    file_put_contents("$dir/$id.m4a", $body, LOCK_EX);
    file_put_contents("$dir/$id.json", json_encode($meta), LOCK_EX);
    http_response_code(201);
    echo json_encode(['ok' => true, 'id' => $id]);
    exit;
}

if ($method === 'GET' && $action === 'list') {
    $items = [];
    foreach (glob("$dir/*.json") ?: [] as $f) {
        $meta = json_decode((string) file_get_contents($f), true);
        if (is_array($meta)) { $items[] = $meta; }
    }
    usort($items, fn($a, $b) => $a['created'] <=> $b['created']);
    echo json_encode(['items' => $items]);
    exit;
}

if ($method === 'GET' && $action === 'download') {
    $id = preg_replace('/[^a-f0-9]/', '', $_GET['id'] ?? '');
    $path = "$dir/$id.m4a";
    if ($id === '' || !is_file($path)) { fail(404, 'not found'); }
    header('Content-Type: audio/mp4');
    header('Content-Length: ' . filesize($path));
    readfile($path);
    exit;
}

if ($method === 'POST' && $action === 'delete') {
    $id = preg_replace('/[^a-f0-9]/', '', $_GET['id'] ?? '');
    if ($id === '') { fail(400, 'bad id'); }
    @unlink("$dir/$id.m4a");
    @unlink("$dir/$id.json");
    echo json_encode(['ok' => true]);
    exit;
}

if ($method === 'GET' && $action === 'health') {
    echo json_encode(['ok' => true, 'service' => 'memory-os-relay']);
    exit;
}

fail(404, 'unknown action');

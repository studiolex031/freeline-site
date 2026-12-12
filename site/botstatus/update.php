<?php
// Botstatus-mottagare: tar emot status-JSON från uppdateringsskriptet på
// botens VM (POST med X-Botstatus-Token) och skriver status.json bredvid
// denna fil. Endast sha256-hashen av token finns här, aldrig token själv.
// Deployen speglar repot utan --delete, så status.json på servern rörs
// inte av vanliga deploys.
declare(strict_types=1);

const TOKEN_HASH = '0991b4811c3dce0f90692e8f8323143098a22359ebcf67a3916f7e3b0d3f15f0';
const MAX_BYTES = 262144; // 256 KB räcker gott för status + terminal

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'method']);
    exit;
}

$token = $_SERVER['HTTP_X_BOTSTATUS_TOKEN'] ?? '';
if (!is_string($token) || !hash_equals(TOKEN_HASH, hash('sha256', $token))) {
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' => 'auth']);
    exit;
}

$body = file_get_contents('php://input', false, null, 0, MAX_BYTES + 1);
if ($body === false || strlen($body) > MAX_BYTES) {
    http_response_code(413);
    echo json_encode(['ok' => false, 'error' => 'size']);
    exit;
}

$data = json_decode($body, true);
if (!is_array($data) || !isset($data['generatedAt']) || !isset($data['bot'])) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'json']);
    exit;
}

// Atomisk skrivning: tempfil + rename, så sidan aldrig läser halv fil.
$dir = __DIR__;
$tmp = $dir . '/status.json.tmp-' . bin2hex(random_bytes(6));
if (file_put_contents($tmp, $body, LOCK_EX) === false || !rename($tmp, $dir . '/status.json')) {
    @unlink($tmp);
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'write']);
    exit;
}

echo json_encode(['ok' => true, 'bytes' => strlen($body)]);

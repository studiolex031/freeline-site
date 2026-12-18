<?php
header('Content-Type: application/json');
$email = filter_input(INPUT_POST, 'email', FILTER_VALIDATE_EMAIL);
if (!$email) { http_response_code(400); echo json_encode(['ok'=>false]); exit; }
$dir = __DIR__ . '/data';
if (!is_dir($dir)) mkdir($dir, 0755, true);
$id = bin2hex(random_bytes(16));
file_put_contents("$dir/$id.json", json_encode(['email'=>$email,'ts'=>time()]));
echo json_encode(['ok'=>true]);

<?php
// Serverar Solle-spriteatlasen (WebP) från base64 — repot kan bara
// ta emot textfiler, så atlasen lagras kodad och avkodas här.
$file = __DIR__ . '/solle-atlas.b64.txt';
header('Content-Type: image/webp');
header('Cache-Control: public, max-age=604800');
header('Content-Length: ' . (string) (int) (filesize($file) * 3 / 4));
echo base64_decode(file_get_contents($file));

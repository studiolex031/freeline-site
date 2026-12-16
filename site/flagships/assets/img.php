<?php
// Serves binary images committed as <file>.b64 text (the GitHub snapshot push
// path carries UTF-8 only, and the integration cannot modify workflows).
// .htaccess rewrites the pretty image URLs here; if a real binary file is
// uploaded later via FTPS/git it takes precedence (!-f condition there).
$files = [
  'og-flagships.jpg' => 'image/jpeg',
  'favicon.png' => 'image/png',
  'apple-touch-icon.png' => 'image/png',
  'flagships-logo.webp' => 'image/webp',
  'flagships-logo-900.webp' => 'image/webp',
  'kapten-svartvit.webp' => 'image/webp',
];
$f = $_GET['f'] ?? '';
if (!isset($files[$f])) { http_response_code(404); exit; }
$b64 = @file_get_contents(__DIR__ . '/' . $f . '.b64');
if ($b64 === false) { http_response_code(404); exit; }
$data = base64_decode($b64, true);
if ($data === false) { http_response_code(500); exit; }
$etag = '"' . sha1($data) . '"';
header('Content-Type: ' . $files[$f]);
header('Content-Length: ' . strlen($data));
header('Cache-Control: public, max-age=604800');
header('ETag: ' . $etag);
if (($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $etag) { http_response_code(304); exit; }
echo $data;

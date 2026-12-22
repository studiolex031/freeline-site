<?php
$files = ['sidan-fore.mp3','sidan-efter.mp3'];
$f = $_GET['f'] ?? '';
if (!in_array($f, $files, true)) { http_response_code(404); exit; }
$b64 = @file_get_contents(__DIR__ . '/' . $f . '.b64');
if ($b64 === false) { http_response_code(404); exit; }
$data = base64_decode(trim($b64), true);
if ($data === false) { http_response_code(500); exit; }
$len = strlen($data);
$etag = '"' . sha1($data) . '"';
header('Content-Type: audio/mpeg');
header('Accept-Ranges: bytes');
header('Cache-Control: public, max-age=604800');
header('ETag: ' . $etag);
if (($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $etag && empty($_SERVER['HTTP_RANGE'])) { http_response_code(304); exit; }
$start = 0; $end = $len - 1;
if (!empty($_SERVER['HTTP_RANGE']) && preg_match('/bytes=(\d*)-(\d*)/', $_SERVER['HTTP_RANGE'], $m)) {
  if ($m[1] !== '') $start = (int)$m[1];
  if ($m[2] !== '') $end = min((int)$m[2], $len - 1);
  if ($start > $end || $start >= $len) { http_response_code(416); header("Content-Range: bytes */$len"); exit; }
  http_response_code(206);
  header("Content-Range: bytes $start-$end/$len");
}
header('Content-Length: ' . ($end - $start + 1));
echo substr($data, $start, $end - $start + 1);

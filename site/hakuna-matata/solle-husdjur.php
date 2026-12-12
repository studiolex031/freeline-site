<?php
// Serverar Solle-APK:n som riktig Android-installationsfil.
// APK:n lagras som base64-text i repot (binärfiler kan inte pushas via
// GitHub-snapshot och workflow-filer kan inte ändras av integrationen),
// avkodas här och skickas med korrekt MIME-typ + filnamn så att
// Paketinstalleraren öppnas direkt på telefonen.
$b64 = @file_get_contents(__DIR__ . '/solle-husdjur.b64.txt');
$apk = $b64 === false ? false : base64_decode(preg_replace('/\s+/', '', $b64), true);
if ($apk === false || strlen($apk) < 1000) {
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Solle-APK saknas just nu. Prova reservlänken på freeline.se/hakuna-matata/';
    exit;
}
header('Content-Type: application/vnd.android.package-archive');
header('Content-Disposition: attachment; filename="solle-husdjur.apk"');
header('Content-Length: ' . strlen($apk));
header('Cache-Control: no-cache');
echo $apk;

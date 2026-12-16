<?php
// PULS DUELL — online-backend.
// Serverauktoritativt: servern äger poäng, streak, specialrundor och avgörande.
// Identitet via Google Identity Services ID-token (verifieras server-side),
// därefter egen sessionstoken. Rum och sessioner lagras som JSON-filer
// under data/ med flock-låsning. Bara hashar av tokens och Google-sub lagras.
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

$CONFIG = require __DIR__ . '/config.php';
if (getenv('PULS_GOOGLE_CLIENT_ID')) { $CONFIG['google_client_id'] = getenv('PULS_GOOGLE_CLIENT_ID'); }
if (getenv('PULS_DATA_DIR')) { $CONFIG['data_dir'] = getenv('PULS_DATA_DIR'); }
$DATA_DIR = $CONFIG['data_dir'];
$ROOMS_DIR = $DATA_DIR . '/rooms';
$SESSIONS_DIR = $DATA_DIR . '/sessions';
$MOCK_AUTH = getenv('PULS_ALLOW_MOCK_AUTH') === '1'; // endast lokal miljöflagga

foreach ([$DATA_DIR, $ROOMS_DIR, $SESSIONS_DIR] as $dir) {
    if (!is_dir($dir)) { @mkdir($dir, 0775, true); }
}

function now_ms(): int { return (int) round(microtime(true) * 1000); }

function fail(int $status, string $code, string $message): void {
    http_response_code($status);
    echo json_encode(['ok' => false, 'error' => $code, 'message' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

function ok(array $data): void {
    $data['ok'] = true;
    $data['server_now'] = now_ms();
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || $raw === '') { return []; }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

// Same-origin-skydd: om Origin/Referer skickas måste värden matcha Host.
function check_same_origin(): void {
    $host = $_SERVER['HTTP_HOST'] ?? '';
    foreach (['HTTP_ORIGIN', 'HTTP_REFERER'] as $key) {
        if (!empty($_SERVER[$key])) {
            $originHost = parse_url($_SERVER[$key], PHP_URL_HOST);
            $originPort = parse_url($_SERVER[$key], PHP_URL_PORT);
            $expected = $originPort ? $originHost . ':' . $originPort : $originHost;
            if ($expected !== $host && $originHost !== parse_url('http://' . $host, PHP_URL_HOST)) {
                fail(403, 'bad_origin', 'Otillåten origin.');
            }
            return;
        }
    }
}

function clean_name($name): string {
    $name = is_string($name) ? trim($name) : '';
    $name = preg_replace('/[^\p{L}\p{N} ._\-]/u', '', $name);
    $name = preg_replace('/\s+/', ' ', $name);
    if (function_exists('mb_substr')) { $name = mb_substr($name, 0, 24); }
    else { $name = substr($name, 0, 24); }
    return $name !== '' ? $name : 'Spelare';
}

function clean_picture($url): ?string {
    if (!is_string($url) || $url === '') { return null; }
    if (strpos($url, 'https://') !== 0 || strlen($url) > 500) { return null; }
    return $url;
}

function random_token(): string { return bin2hex(random_bytes(32)); }
function token_hash(string $token): string { return hash('sha256', $token); }

/* ---------- Sessioner ---------- */

function session_path(string $token): string {
    global $SESSIONS_DIR;
    return $SESSIONS_DIR . '/' . token_hash($token) . '.json';
}

function create_session(string $sub, string $name, ?string $picture): array {
    global $CONFIG;
    $token = random_token();
    $session = [
        'sub_hash' => hash('sha256', 'puls-duell:' . $sub),
        'name' => clean_name($name),
        'picture' => clean_picture($picture),
        'created_at' => now_ms(),
        'expires_at' => now_ms() + (int) $CONFIG['session_ttl_seconds'] * 1000,
    ];
    file_put_contents(session_path($token), json_encode($session), LOCK_EX);
    return ['token' => $token, 'session' => $session];
}

function require_session(array $in): array {
    $token = $in['session'] ?? '';
    if (!is_string($token) || strlen($token) < 32) {
        fail(401, 'no_session', 'Du är inte inloggad.');
    }
    $path = session_path($token);
    if (!is_file($path)) { fail(401, 'bad_session', 'Sessionen är ogiltig. Logga in igen.'); }
    $session = json_decode((string) file_get_contents($path), true);
    if (!is_array($session) || ($session['expires_at'] ?? 0) < now_ms()) {
        @unlink($path);
        fail(401, 'session_expired', 'Sessionen har gått ut. Logga in igen.');
    }
    return $session;
}

/* ---------- Google-verifiering ---------- */

// Verifierar ID-token mot Googles tokeninfo-endpoint och kontrollerar
// aud/iss/exp/sub. Returnerar [sub, name, picture] eller avslutar med fel.
function verify_google_token(string $idToken): array {
    global $CONFIG, $MOCK_AUTH;
    $clientId = $CONFIG['google_client_id'] ?? '';
    if ($clientId === '' || strpos($clientId, 'DIN_GOOGLE_CLIENT_ID') === 0) {
        fail(503, 'google_not_configured', 'Google-inloggning är inte konfigurerad ännu (client ID saknas).');
    }
    // Endast lokalt testläge: mockade claims från fil som miljön pekar på.
    // Kräver PULS_ALLOW_MOCK_AUTH=1 och kan inte aktiveras via requesten.
    $claimsFile = getenv('PULS_MOCK_GOOGLE_CLAIMS_FILE');
    if ($MOCK_AUTH && $claimsFile && is_file($claimsFile)) {
        $claims = json_decode((string) file_get_contents($claimsFile), true);
        if (!is_array($claims)) { fail(401, 'bad_google_token', 'Ogiltig Google-token.'); }
        return validate_google_claims($claims, $clientId);
    }
    $url = 'https://oauth2.googleapis.com/tokeninfo?id_token=' . urlencode($idToken);
    $response = null;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8]);
        $response = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        if ($response === false || $status !== 200) {
            fail(401, 'bad_google_token', 'Google-inloggningen kunde inte verifieras.');
        }
    } else {
        $ctx = stream_context_create(['http' => ['timeout' => 8, 'ignore_errors' => true]]);
        $response = @file_get_contents($url, false, $ctx);
        if ($response === false) {
            fail(502, 'google_unreachable', 'Kunde inte nå Google för verifiering.');
        }
    }
    $claims = json_decode((string) $response, true);
    if (!is_array($claims)) { fail(401, 'bad_google_token', 'Ogiltig Google-token.'); }
    return validate_google_claims($claims, $clientId);
}

// Ren validering av claims — separat funktion så testerna kan mocka verifieraren.
function validate_google_claims(array $claims, string $clientId): array {
    if (($claims['aud'] ?? '') !== $clientId) {
        fail(401, 'bad_audience', 'Google-token är utfärdad för en annan app.');
    }
    $iss = $claims['iss'] ?? '';
    if ($iss !== 'accounts.google.com' && $iss !== 'https://accounts.google.com') {
        fail(401, 'bad_issuer', 'Google-token har fel utfärdare.');
    }
    if ((int) ($claims['exp'] ?? 0) <= time()) {
        fail(401, 'token_expired', 'Google-token har gått ut. Logga in igen.');
    }
    $sub = $claims['sub'] ?? '';
    if (!is_string($sub) || $sub === '') {
        fail(401, 'bad_subject', 'Google-token saknar användar-id.');
    }
    return [$sub, clean_name($claims['name'] ?? 'Spelare'), clean_picture($claims['picture'] ?? null)];
}

/* ---------- Rumslagring ---------- */

function room_path(string $code): string {
    global $ROOMS_DIR;
    return $ROOMS_DIR . '/' . $code . '.json';
}

function valid_code($code): ?string {
    if (!is_string($code)) { return null; }
    $code = strtoupper(trim($code));
    return preg_match('/^[A-HJ-KM-NP-Z2-9]{4}$/', $code) ? $code : null;
}

function generate_code(): string {
    $alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // utan I, L, O, 0, 1
    for ($attempt = 0; $attempt < 50; $attempt++) {
        $code = '';
        for ($i = 0; $i < 4; $i++) { $code .= $alphabet[random_int(0, strlen($alphabet) - 1)]; }
        if (!is_file(room_path($code))) { return $code; }
    }
    fail(500, 'code_collision', 'Kunde inte skapa rumskod. Försök igen.');
}

// Läser, låser, låter $fn ändra rummet och skriver tillbaka atomiskt under lås.
// $fn returnerar [rum|null, resultat]. null-rum = radera filen.
function with_room(string $code, callable $fn) {
    $path = room_path($code);
    $handle = @fopen($path, 'c+');
    if ($handle === false) { fail(500, 'storage_error', 'Kunde inte öppna rummet.'); }
    flock($handle, LOCK_EX);
    $raw = stream_get_contents($handle);
    $room = $raw ? json_decode($raw, true) : null;
    try {
        [$room, $result] = $fn(is_array($room) ? $room : null);
    } catch (Throwable $e) {
        flock($handle, LOCK_UN); fclose($handle);
        throw $e;
    }
    if ($room === null) {
        flock($handle, LOCK_UN); fclose($handle);
        @unlink($path);
    } else {
        $room['updated_at'] = now_ms();
        rewind($handle); ftruncate($handle, 0);
        fwrite($handle, json_encode($room, JSON_UNESCAPED_UNICODE));
        fflush($handle);
        flock($handle, LOCK_UN); fclose($handle);
    }
    return $result;
}

function cleanup_old_rooms(): void {
    global $ROOMS_DIR, $CONFIG;
    $ttl = (int) $CONFIG['room_ttl_seconds'] * 1000;
    foreach (glob($ROOMS_DIR . '/*.json') ?: [] as $file) {
        if (filemtime($file) !== false && (time() - filemtime($file)) * 1000 > $ttl) {
            @unlink($file);
        }
    }
}

function new_player(array $session): array {
    return [
        'sub_hash' => $session['sub_hash'],
        'name' => $session['name'],
        'picture' => $session['picture'],
        'token_hash' => '',
        'ready' => false,
        'rematch' => false,
        'left' => false,
        'last_seen' => now_ms(),
        'score' => 0, 'streak' => 0, 'best_ms' => null, 'longest_streak' => 0,
    ];
}

function find_seat_by_token(array $room, string $token): ?int {
    if ($token === '') { return null; }
    foreach ($room['players'] as $i => $p) {
        if ($p['token_hash'] !== '' && hash_equals($p['token_hash'], token_hash($token))) { return $i; }
    }
    return null;
}

function find_seat_by_sub(array $room, string $subHash): ?int {
    foreach ($room['players'] as $i => $p) {
        if (hash_equals($p['sub_hash'], $subHash)) { return $i; }
    }
    return null;
}

/* ---------- Spellogik (serverauktoritativ) ---------- */

function reset_match(array &$room): void {
    foreach ($room['players'] as $i => $p) {
        $room['players'][$i]['score'] = 0;
        $room['players'][$i]['streak'] = 0;
        $room['players'][$i]['best_ms'] = null;
        $room['players'][$i]['longest_streak'] = 0;
        $room['players'][$i]['rematch'] = false;
        $room['players'][$i]['left'] = false;
    }
    $room['round'] = 0;
    $room['result'] = null;
    $room['match_winner'] = null;
    $room['round_state'] = null;
}

function start_round(array &$room): void {
    $room['round']++;
    $now = now_ms();
    $special = null;
    if ($room['round'] >= 5 && random_int(1, 100) <= 25) {
        $special = random_int(0, 1) === 0 ? 'double' : 'steal';
    }
    $announceMs = $special ? 900 : 0;
    $waitMs = random_int(1200, 3800);
    $goAt = $now + $announceMs + $waitMs;
    $fakeAt = null;
    if (random_int(1, 100) <= 35) {
        $earliest = $now + $announceMs + 450;
        $latest = $goAt - 550;
        if ($latest > $earliest) { $fakeAt = random_int($earliest, $latest); }
    }
    $scores = [$room['players'][0]['score'], $room['players'][1]['score']];
    $underdog = null;
    if (abs($scores[0] - $scores[1]) >= 5) { $underdog = $scores[0] < $scores[1] ? 0 : 1; }
    $room['special'] = $special;
    $room['underdog_seat'] = $underdog;
    $room['phase'] = 'waiting';
    $room['result'] = null;
    $room['round_state'] = [
        'go_at' => $goAt,
        'fake_at' => $fakeAt,
        'announce_until' => $now + $announceMs,
        'taps' => [null, null],
    ];
}

// Avgör rundan. $winner = 0|1|null (null = ingen hann, rundan spelas om utan poäng).
function resolve_round(array &$room, ?int $winner, string $reason): void {
    $taps = $room['round_state']['taps'];
    $reactions = [
        ($taps[0] && $taps[0]['type'] === 'valid') ? $taps[0]['reaction_ms'] : null,
        ($taps[1] && $taps[1]['type'] === 'valid') ? $taps[1]['reaction_ms'] : null,
    ];
    $points = 0; $stolen = 0;
    if ($winner !== null) {
        $loser = 1 - $winner;
        $newStreak = $room['players'][$winner]['streak'] + 1;
        $room['players'][$winner]['streak'] = $newStreak;
        $room['players'][$winner]['longest_streak'] = max($room['players'][$winner]['longest_streak'], $newStreak);
        $room['players'][$loser]['streak'] = 0;
        if ($reactions[$winner] !== null) {
            $best = $room['players'][$winner]['best_ms'];
            $room['players'][$winner]['best_ms'] = $best === null ? $reactions[$winner] : min($best, $reactions[$winner]);
        }
        if ($room['special'] === 'steal') {
            $points = 1;
            $stolen = min(2, $room['players'][$loser]['score']);
            $room['players'][$loser]['score'] -= $stolen;
        } else {
            $points = $newStreak >= 5 ? 3 : ($newStreak >= 3 ? 2 : 1);
            if ($room['underdog_seat'] === $winner) { $points += 1; }
            if ($room['special'] === 'double') { $points *= 2; }
        }
        $room['players'][$winner]['score'] += $points;
    }
    $diff = ($reactions[0] !== null && $reactions[1] !== null)
        ? abs($reactions[0] - $reactions[1]) : null;
    $matchOver = false;
    if ($winner !== null) {
        $s = [$room['players'][0]['score'], $room['players'][1]['score']];
        if (max($s) >= $room['target'] && $s[0] !== $s[1]) {
            $matchOver = true;
            $room['match_winner'] = $s[0] > $s[1] ? 0 : 1;
            $room['series'][$room['match_winner']]++;
        }
    }
    $room['result'] = [
        'round' => $room['round'],
        'winner' => $winner,
        'reason' => $reason, // fastest | early | timeout | no_tap | left
        'reactions' => $reactions,
        'diff_ms' => $diff,
        'points' => $points,
        'stolen' => $stolen,
        'special' => $room['special'],
        'match_over' => $matchOver,
    ];
    $room['phase'] = 'result';
    $room['result_until'] = now_ms() + 1600;
}

// Driver tillståndsmaskinen framåt vid varje anrop (polling).
function tick(array &$room): void {
    $now = now_ms();
    if ($room['phase'] === 'lobby') {
        if (count($room['players']) === 2
            && $room['players'][0]['ready'] && $room['players'][1]['ready']
            && !$room['players'][0]['left'] && !$room['players'][1]['left']) {
            reset_match($room);
            $room['phase'] = 'countdown';
            $room['countdown_until'] = $now + 3000;
        }
        return;
    }
    if ($room['phase'] === 'countdown') {
        if ($now >= $room['countdown_until']) { start_round($room); }
        return;
    }
    if ($room['phase'] === 'waiting') {
        $taps = $room['round_state']['taps'];
        $goAt = $room['round_state']['go_at'];
        // För tidigt tryck avgör direkt: motståndaren tar rundan.
        foreach ([0, 1] as $seat) {
            if ($taps[$seat] && $taps[$seat]['type'] === 'early') {
                resolve_round($room, 1 - $seat, 'early');
                return;
            }
        }
        $valid = [];
        foreach ([0, 1] as $seat) {
            if ($taps[$seat] && $taps[$seat]['type'] === 'valid') { $valid[] = $seat; }
        }
        if (count($valid) === 2) {
            $winner = $taps[0]['reaction_ms'] <= $taps[1]['reaction_ms'] ? 0 : 1;
            resolve_round($room, $winner, 'fastest');
            return;
        }
        if (count($valid) === 1) {
            $seat = $valid[0];
            // Vänta ca 900 ms på motståndarens tryck så lägsta reaktionstid
            // avgör — inte vems paket som råkade komma först.
            if ($now >= $taps[$seat]['arrival_at'] + 900 || $now >= $goAt + 2500) {
                resolve_round($room, $seat, 'fastest');
            }
            return;
        }
        if ($now >= $goAt + 2500) { resolve_round($room, null, 'no_tap'); }
        return;
    }
    if ($room['phase'] === 'result') {
        if ($now >= $room['result_until']) {
            if (!empty($room['result']['match_over'])) {
                $room['phase'] = 'finished';
            } else {
                start_round($room);
            }
        }
        return;
    }
    if ($room['phase'] === 'finished') {
        if (count($room['players']) === 2
            && $room['players'][0]['rematch'] && $room['players'][1]['rematch']) {
            reset_match($room);
            $room['players'][0]['ready'] = true;
            $room['players'][1]['ready'] = true;
            $room['phase'] = 'countdown';
            $room['countdown_until'] = $now + 3000;
        }
        return;
    }
}

function public_state(array $room, ?int $yourSeat): array {
    $now = now_ms();
    $players = [];
    foreach ($room['players'] as $i => $p) {
        $players[] = [
            'seat' => $i,
            'name' => $p['name'],
            'picture' => $p['picture'],
            'ready' => $p['ready'],
            'rematch' => $p['rematch'],
            'left' => $p['left'],
            'connected' => ($now - $p['last_seen']) < 6000 && !$p['left'],
            'score' => $p['score'],
            'streak' => $p['streak'],
            'best_ms' => $p['best_ms'],
            'longest_streak' => $p['longest_streak'],
        ];
    }
    $rs = $room['round_state'] ?? null;
    return [
        'code' => $room['code'],
        'target' => $room['target'],
        'phase' => $room['phase'],
        'round' => $room['round'],
        'players' => $players,
        'your_seat' => $yourSeat,
        'series' => $room['series'],
        'special' => $room['special'] ?? null,
        'underdog_seat' => $room['underdog_seat'] ?? null,
        'countdown_until' => $room['countdown_until'] ?? null,
        'result' => $room['result'] ?? null,
        'result_until' => $room['result_until'] ?? null,
        'match_winner' => $room['match_winner'] ?? null,
        'go_at' => $rs['go_at'] ?? null,
        'fake_at' => $rs['fake_at'] ?? null,
        'announce_until' => $rs['announce_until'] ?? null,
        'tapped' => $rs ? [$rs['taps'][0] !== null, $rs['taps'][1] !== null] : [false, false],
    ];
}

/* ---------- Actions ---------- */

check_same_origin();
$in = body();
$action = $in['action'] ?? '';
if (!is_string($action)) { $action = ''; }

if ($action === 'config') {
    $clientId = $CONFIG['google_client_id'] ?? '';
    ok([
        'google_client_id' => (strpos($clientId, 'DIN_GOOGLE_CLIENT_ID') === 0) ? null : $clientId,
        'mock_auth' => $MOCK_AUTH,
    ]);
}

if ($action === 'ping') {
    ok(['pong' => true]);
}

if ($action === 'auth') {
    if (!empty($in['mock']) && $MOCK_AUTH) {
        // Endast lokalt testläge (miljöflagga). Namnet saneras som vanligt.
        $sub = 'mock:' . clean_name($in['mock_name'] ?? 'Testare');
        $created = create_session($sub, $in['mock_name'] ?? 'Testare', null);
    } elseif (!empty($in['mock']) && !$MOCK_AUTH) {
        fail(403, 'mock_disabled', 'Testinloggning är avstängd.');
    } else {
        $idToken = $in['id_token'] ?? '';
        if (!is_string($idToken) || $idToken === '') {
            fail(400, 'no_token', 'Ingen Google-token skickades.');
        }
        [$sub, $name, $picture] = verify_google_token($idToken);
        $created = create_session($sub, $name, $picture);
    }
    ok([
        'session' => $created['token'],
        'player' => ['name' => $created['session']['name'], 'picture' => $created['session']['picture']],
    ]);
}

if ($action === 'me') {
    $session = require_session($in);
    ok(['player' => ['name' => $session['name'], 'picture' => $session['picture']]]);
}

if ($action === 'logout') {
    $token = $in['session'] ?? '';
    if (is_string($token) && strlen($token) >= 32) { @unlink(session_path($token)); }
    ok(['logged_out' => true]);
}

if ($action === 'create') {
    $session = require_session($in);
    $target = (int) ($in['target'] ?? 15);
    if (!in_array($target, [10, 15, 21], true)) { $target = 15; }
    cleanup_old_rooms();
    $code = generate_code();
    $playerToken = random_token();
    $player = new_player($session);
    $player['token_hash'] = token_hash($playerToken);
    $room = [
        'code' => $code,
        'created_at' => now_ms(),
        'updated_at' => now_ms(),
        'target' => $target,
        'phase' => 'lobby',
        'round' => 0,
        'players' => [$player],
        'series' => [0, 0],
        'special' => null,
        'underdog_seat' => null,
        'countdown_until' => null,
        'result' => null,
        'result_until' => null,
        'match_winner' => null,
        'round_state' => null,
    ];
    with_room($code, function ($existing) use ($room) {
        if ($existing !== null) { fail(409, 'code_taken', 'Rumskoden är upptagen. Försök igen.'); }
        return [$room, true];
    });
    ok(['code' => $code, 'player_token' => $playerToken, 'state' => public_state($room, 0)]);
}

if ($action === 'join') {
    $session = require_session($in);
    $code = valid_code($in['code'] ?? null);
    if ($code === null) { fail(400, 'bad_code', 'Rumskoden ska vara 4 tecken.'); }
    $result = with_room($code, function ($room) use ($session) {
        if ($room === null) { fail(404, 'room_not_found', 'Rummet finns inte. Kontrollera koden.'); }
        $seat = find_seat_by_sub($room, $session['sub_hash']);
        $playerToken = random_token();
        if ($seat !== null) {
            // Samma Google-konto återinträder på sin egen plats (ny token).
            $room['players'][$seat]['token_hash'] = token_hash($playerToken);
            $room['players'][$seat]['name'] = $session['name'];
            $room['players'][$seat]['picture'] = $session['picture'];
            $room['players'][$seat]['left'] = false;
            $room['players'][$seat]['last_seen'] = now_ms();
        } else {
            if (count($room['players']) >= 2) {
                fail(409, 'room_full', 'Rummet är fullt — två spelare spelar redan.');
            }
            $player = new_player($session);
            $player['token_hash'] = token_hash($playerToken);
            $room['players'][] = $player;
            $seat = count($room['players']) - 1;
        }
        tick($room);
        return [$room, ['player_token' => $playerToken, 'seat' => $seat, 'state' => public_state($room, $seat)]];
    });
    ok(['code' => $code, 'player_token' => $result['player_token'], 'state' => $result['state']]);
}

// Alla övriga actions kräver rum + spelartoken.
$roomActions = ['state', 'ready', 'tap', 'rematch', 'leave'];
if (in_array($action, $roomActions, true)) {
    $code = valid_code($in['code'] ?? null);
    if ($code === null) { fail(400, 'bad_code', 'Rumskoden ska vara 4 tecken.'); }
    $playerToken = is_string($in['player_token'] ?? null) ? $in['player_token'] : '';
    $result = with_room($code, function ($room) use ($action, $in, $playerToken) {
        if ($room === null) { fail(404, 'room_not_found', 'Rummet finns inte längre.'); }
        $seat = find_seat_by_token($room, $playerToken);
        if ($seat === null) { fail(401, 'bad_player_token', 'Du är inte spelare i det här rummet.'); }
        $room['players'][$seat]['last_seen'] = now_ms();
        $room['players'][$seat]['left'] = false;

        if ($action === 'ready') {
            if ($room['phase'] === 'lobby') { $room['players'][$seat]['ready'] = true; }
        } elseif ($action === 'rematch') {
            if ($room['phase'] === 'finished') { $room['players'][$seat]['rematch'] = true; }
        } elseif ($action === 'leave') {
            if ($room['phase'] === 'lobby' || $room['phase'] === 'finished') {
                array_splice($room['players'], $seat, 1);
                foreach ($room['players'] as $i => $p) { $room['players'][$i]['ready'] = false; $room['players'][$i]['rematch'] = false; }
                if (count($room['players']) === 0) { return [null, ['left' => true, 'state' => null]]; }
                $room['phase'] = 'lobby';
                $room['result'] = null; $room['match_winner'] = null; $room['round_state'] = null;
                return [$room, ['left' => true, 'state' => null]];
            }
            // Lämnar mitt i match: motståndaren vinner matchen.
            $room['players'][$seat]['left'] = true;
            $winner = 1 - $seat;
            $room['match_winner'] = $winner;
            $room['series'][$winner]++;
            $room['result'] = [
                'round' => $room['round'], 'winner' => $winner, 'reason' => 'left',
                'reactions' => [null, null], 'diff_ms' => null, 'points' => 0,
                'stolen' => 0, 'special' => null, 'match_over' => true,
            ];
            $room['phase'] = 'finished';
            return [$room, ['left' => true, 'state' => public_state($room, $seat)]];
        } elseif ($action === 'tap') {
            tick($room); // avgör ev. timeout före trycket registreras
            if ($room['phase'] === 'waiting' && $room['round_state'] !== null) {
                $round = (int) ($in['round'] ?? -1);
                $reaction = $in['reaction_ms'] ?? null;
                if ($round === $room['round'] && is_numeric($reaction)
                    && $room['round_state']['taps'][$seat] === null) {
                    $reaction = (float) $reaction;
                    $now = now_ms();
                    $goAt = $room['round_state']['go_at'];
                    if ($reaction < -4000 || $reaction > 3000) {
                        fail(400, 'bad_reaction', 'Orimlig reaktionstid.');
                    }
                    if ($reaction >= -50 && $now < $goAt - 250) {
                        // Påstår sig ha tryckt efter NU men paketet kom långt före NU.
                        fail(400, 'bad_reaction', 'Orimlig reaktionstid.');
                    }
                    $type = $reaction < -50 ? 'early' : 'valid';
                    $room['round_state']['taps'][$seat] = [
                        'type' => $type,
                        'reaction_ms' => $type === 'valid' ? (int) round(max(0, $reaction)) : null,
                        'arrival_at' => $now,
                    ];
                }
            }
        }
        tick($room);
        return [$room, ['state' => public_state($room, $seat)]];
    });
    ok($result);
}

fail(400, 'unknown_action', 'Okänd action.');

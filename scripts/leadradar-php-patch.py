#!/usr/bin/env python3
"""LeadRadar PHP pause patch (approved 2026-12-28, GODKANNANDEPAKET-LEADRADAR-PHP).

Reads the server copy of leadradar/index.php, locks anchors A-D, and writes a
patched copy. The report JSON contains only booleans, counts, line numbers and
include filenames -- never source lines or secret values. On a material anchor
deviation it exits 2 and writes no patched output (deploy must stop).
"""
import json
import re
import sys

TOP_BLOCK = r'''
// --- LeadRadar paus 2026-12-28 (GODKANNANDEPAKET-LEADRADAR-PHP) ---
if (is_file(__DIR__ . '/pause-config.php')) {
    require_once __DIR__ . '/pause-config.php';
}
if (!defined('LEADRADAR_REGISTRATION_PAUSED')) {
    define('LEADRADAR_REGISTRATION_PAUSED', true);
}
if (!function_exists('leadradar_stats_consent')) {
    function leadradar_stats_consent(): bool {
        $raw = $_COOKIE['fl_cookie_consent'] ?? '';
        return is_string($raw) && str_contains(urldecode($raw), 'stats=1');
    }
}
// 1) Blockera ny registrering server-side under pausen (före DB-skrivning).
if (LEADRADAR_REGISTRATION_PAUSED
    && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST'
    && (($_POST['action'] ?? '') === 'register')) {
    http_response_code(410);
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><html lang="sv"><head><meta charset="utf-8">'
       . '<meta name="robots" content="noindex,nofollow">'
       . '<title>LeadRadar är pausad</title></head><body>'
       . '<h1>LeadRadar är pausad</h1>'
       . '<p>Nyregistrering är stängd tills vidare. Befintliga kunder kan '
       . '<a href="index.php">logga in</a>.</p>'
       . '<p><a href="/integritet/">Integritet och cookies</a></p>'
       . '</body></html>';
    exit;
}
// 2) lr_vid raderas vid avslag/återkallelse. Live 2026-12-28: lr_vid
// sätts i en include efter toppblocket, så output buffering + shutdown
// tar bort lr_vid Set-Cookie (bevarar övriga cookies) utan stats-samtycke.
if (!leadradar_stats_consent()) {
    if (!headers_sent()) { ob_start(); }
    register_shutdown_function(static function (): void {
        if (headers_sent()) { return; }
        $keep = [];
        foreach (headers_list() as $h) {
            if (stripos($h, 'Set-Cookie:') === 0) {
                if (stripos($h, 'Set-Cookie: lr_vid=') !== 0) { $keep[] = $h; }
            }
        }
        header_remove('Set-Cookie');
        foreach ($keep as $h) { header($h, false); }
    });
}
if (!leadradar_stats_consent() && !empty($_COOKIE['lr_vid'])) {
    setcookie('lr_vid', '', [
        'expires' => time() - 3600, 'path' => '/',
        'secure' => true, 'httponly' => true, 'samesite' => 'Lax',
    ]);
}
__SHUTDOWN_FOOTER__
// --- Slut LeadRadar paus ---
'''

SHUTDOWN_FOOTER = r'''
// Consent/footer + dölj registerformulär (mallen saknar HTML-</body>).
register_shutdown_function(static function (): void {
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST'
        && (($_POST['action'] ?? '') === 'register')) {
        return;
    }
    echo '<span class="cc-footer-links"><button type="button" data-cc-settings>'
       . 'Cookieinställningar</button>'
       . '<a href="/integritet/">Integritet och cookies</a></span>'
       . '<script src="/assets/cookie-consent.js?v=1"></script>';
    if (LEADRADAR_REGISTRATION_PAUSED) {
        echo '<script id="lr-hide-register">(function(){var i=document.querySelector'
           . '(\'input[name="action"][value="register"]\');'
           . 'if(i&&i.form){var p=document.createElement("p");'
           . 'p.textContent="Nyregistrering är pausad tills vidare.";'
           . 'i.form.replaceWith(p);}})();</script>';
    }
});
'''

FOOTER_HTML = (
    '<span class="cc-footer-links"><button type="button" data-cc-settings>'
    'Cookieinställningar</button>'
    '<a href="/integritet/">Integritet och cookies</a></span>'
    '<script src="/assets/cookie-consent.js?v=1"></script>\n'
)

HIDE_SCRIPT_HTML = (
    '<?php if (LEADRADAR_REGISTRATION_PAUSED): ?>'
    '<script id="lr-hide-register">(function(){var i=document.querySelector'
    '(\'input[name="action"][value="register"]\');'
    'if(i&&i.form){var p=document.createElement("p");'
    'p.textContent="Nyregistrering är pausad tills vidare.";'
    'i.form.replaceWith(p);}})();</script>'
    '<?php endif; ?>\n'
)


def line_of(src, pos):
    return src.count('\n', 0, pos) + 1


def balanced(src, open_pos):
    """Return index just past the matching close paren for src[open_pos]=='('."""
    depth = 0
    quote = None
    i = open_pos
    while i < len(src):
        c = src[i]
        if quote:
            if c == '\\':
                i += 2
                continue
            if c == quote:
                quote = None
        elif c in ('"', "'"):
            quote = c
        elif c == '(':
            depth += 1
        elif c == ')':
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return None


def in_php_region(src, pos):
    last_open = src.rfind('<?php', 0, pos)
    last_close = src.rfind('?>', 0, pos)
    return last_open > last_close


def find_form(src, action):
    pat = re.compile(
        r'<form\b[^>]*>.*?</form\s*>', re.IGNORECASE | re.DOTALL)
    needle = re.compile(
        r'name\s*=\s*["\']action["\'][^>]*value\s*=\s*["\']' + action + r'["\']'
        r'|value\s*=\s*["\']' + action + r'["\'][^>]*name\s*=\s*["\']action["\']',
        re.IGNORECASE)
    for m in pat.finditer(src):
        if needle.search(m.group(0)):
            return m
    return None


def main():
    orig_path, patched_path, report_path = sys.argv[1], sys.argv[2], sys.argv[3]
    raw = open(orig_path, 'rb').read()
    report = {'original_bytes': len(raw), 'deviations': [], 'notes': []}
    try:
        src = raw.decode('utf-8')
    except UnicodeDecodeError:
        report['deviations'].append('NOT_UTF8')
        json.dump(report, open(report_path, 'w'), indent=1)
        return 2

    dev = report['deviations']
    notes = report['notes']

    report['already_patched'] = 'LEADRADAR_REGISTRATION_PAUSED' in src
    if report['already_patched']:
        dev.append('ALREADY_PATCHED')

    stripped = src.lstrip('\ufeff \t\r\n')
    report['starts_with_php'] = stripped.startswith('<?php')
    if not report['starts_with_php']:
        dev.append('NOT_PHP_START')
    php_open = src.find('<?php')
    insert_at = php_open + len('<?php')
    m = re.match(r'\s*declare\s*\(\s*strict_types\s*=\s*1\s*\)\s*;',
                 src[insert_at:])
    report['strict_types'] = bool(m)
    if m:
        insert_at += m.end()
    report['anchor_a_line'] = line_of(src, insert_at)

    # Includes (filenames only, for local stubbing; never opened here).
    includes = []
    for m in re.finditer(
            r'\b(?:require|include)(?:_once)?\b\s*\(?\s*'
            r'(?:__DIR__\s*\.\s*)?["\']([^"\']+\.php)["\']', src):
        includes.append(m.group(1))
    report['includes'] = includes

    # Anchor C: session_start
    sessions = list(re.finditer(r'\bsession_start\s*\(', src))
    report['session_start_count'] = len(sessions)
    session_stmt = None
    if len(sessions) > 1:
        dev.append('SESSION_START_COUNT')
    elif len(sessions) == 0:
        # Live 2026-12-28: session_start lives in an include, not index.php.
        # Anchor C is then a no-op; top block still gates registration.
        notes.append('session_start_in_include_anchor_c_noop')
    else:
        s = sessions[0]
        open_pos = src.find('(', s.start())
        end = balanced(src, open_pos)
        args = src[open_pos + 1:end - 1] if end else ''
        report['anchor_c_line'] = line_of(src, s.start())
        report['session_args_nonempty'] = bool(args.strip())
        if not end or not src[end:].lstrip().startswith(';'):
            dev.append('SESSION_START_NO_SEMICOLON')
        else:
            semi = src.find(';', end)
            session_stmt = (s.start(), semi + 1, args)

    report['csrf_present'] = 'csrf' in src.lower()
    report['session_var_occurrences'] = len(re.findall(r'\$_SESSION\b', src))

    # Anchor B: lr_vid setcookie
    lr_stmts = []
    for m in re.finditer(r'\bsetcookie\s*\(', src):
        open_pos = src.find('(', m.start())
        end = balanced(src, open_pos)
        if not end:
            continue
        head = src[open_pos + 1:open_pos + 60]
        if re.match(r'\s*["\']lr_vid["\']', head):
            semi = src.find(';', end)
            if semi != -1 and src[end:semi].strip() == '':
                lr_stmts.append((m.start(), semi + 1))
    report['lr_vid_setcookie_count'] = len(lr_stmts)
    report['lr_vid_occurrences'] = len(re.findall(r'lr_vid', src))
    if len(lr_stmts) > 1:
        dev.append('LR_VID_SETCOOKIE_COUNT')
    elif len(lr_stmts) == 0:
        # Live 2026-12-28: lr_vid is never set in index.php. Anchor B is a
        # no-op; top block still deletes lr_vid without stats consent.
        notes.append('lr_vid_absent_anchor_b_noop')
    else:
        report['anchor_b_line'] = line_of(src, lr_stmts[0][0])

    # Anchor D: forms + body
    reg_form = find_form(src, 'register')
    login_form = find_form(src, 'login')
    report['register_form_found'] = bool(reg_form)
    report['login_form_found'] = bool(login_form)
    if not reg_form:
        dev.append('REGISTER_FORM_NOT_FOUND')
    if not login_form:
        dev.append('LOGIN_FORM_NOT_FOUND')
    if reg_form:
        report['anchor_d_line'] = line_of(src, reg_form.start())
        report['register_form_in_html'] = not in_php_region(src, reg_form.start())
    body_pos = src.rfind('</body>')
    report['body_close_found'] = body_pos != -1
    report['body_close_in_html'] = (
        body_pos != -1 and not in_php_region(src, body_pos))
    report['consent_already_present'] = 'cookie-consent.js' in src

    if dev:
        json.dump(report, open(report_path, 'w'), indent=1)
        return 2

    # --- Build edits (offset, end, replacement), applied back to front. ---
    edits = []
    shutdown_needed = not report['body_close_in_html']

    # Anchor D
    if report['register_form_in_html']:
        edits.append((reg_form.start(), reg_form.start(),
                      '<?php if (!LEADRADAR_REGISTRATION_PAUSED): ?>\n'))
        edits.append((reg_form.end(), reg_form.end(),
                      '\n<?php else: ?><p>Nyregistrering är pausad tills '
                      'vidare.</p><?php endif; ?>'))
        notes.append('register_form_php_wrapped')
    else:
        notes.append('register_form_js_fallback')

    if report['body_close_in_html']:
        footer = '' if report['consent_already_present'] else FOOTER_HTML
        if not report['register_form_in_html']:
            footer += HIDE_SCRIPT_HTML
        if footer:
            edits.append((body_pos, body_pos, footer))
        notes.append('footer_inserted_before_body')
    else:
        notes.append('footer_shutdown_fallback')

    # Anchor B: gate original lr_vid setcookie on stats consent (if present).
    if lr_stmts:
        b_start, b_end = lr_stmts[0]
        edits.append((b_start, b_end,
                      'if (leadradar_stats_consent()) { '
                      + src[b_start:b_end] + ' }'))

    # Anchor C: session handling (only when session_start is in this file).
    if session_stmt is not None:
      c_start, c_end, c_args = session_stmt
      orig_call = src[c_start:c_end]
      if report['csrf_present']:
          # CSRF token needs a session on the login form: keep unconditional
          # start (necessary functional cookie), only harden cookie params.
          if report['session_args_nonempty']:
              replacement = orig_call
              notes.append('session_unconditional_csrf_args_kept')
          else:
              replacement = (
                  "session_set_cookie_params(['lifetime' => 0, 'path' => '/', "
                  "'secure' => true, 'httponly' => true, 'samesite' => 'Lax']);\n"
                  + orig_call)
              notes.append('session_unconditional_csrf')
          report['session_mode'] = 'unconditional_csrf'
      else:
          params = ('' if report['session_args_nonempty'] else
                    "session_set_cookie_params(['lifetime' => 0, 'path' => '/', "
                    "'secure' => true, 'httponly' => true, "
                    "'samesite' => 'Lax']);\n    ")
          replacement = (
              "$__lr_needs_session = (($_POST['action'] ?? '') === 'login')\n"
              "    || (($_GET['action'] ?? '') === 'logout')\n"
              "    || !empty($_COOKIE[session_name()]);\n"
              "if ($__lr_needs_session && session_status() === PHP_SESSION_NONE) {\n"
              "    " + params + orig_call + "\n"
              "}\n"
              "if (!isset($_SESSION) || !is_array($_SESSION)) { $_SESSION = []; }")
          report['session_mode'] = 'needs_based'
          notes.append('session_needs_based')
      edits.append((c_start, c_end, replacement))

    # Anchor A: top block.
    top = TOP_BLOCK.replace(
        '__SHUTDOWN_FOOTER__', SHUTDOWN_FOOTER if shutdown_needed else '')
    edits.append((insert_at, insert_at, top))

    patched = src
    for start, end, text in sorted(edits, key=lambda e: e[0], reverse=True):
        patched = patched[:start] + text + patched[end:]

    report['patched_bytes'] = len(patched.encode('utf-8'))
    with open(patched_path, 'w', encoding='utf-8') as f:
        f.write(patched)
    json.dump(report, open(report_path, 'w'), indent=1)
    return 0


if __name__ == '__main__':
    sys.exit(main())

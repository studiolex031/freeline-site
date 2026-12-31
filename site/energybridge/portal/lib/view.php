<?php
/**
 * EnergyBridge portal — vyer/layout.
 *
 * Uttrycket är exakt v2-designen från den statiska sajten
 * (site/energybridge/index.html, varumärkeslyftet 2026-12-31):
 * djup marinblå #04101f/#051426, champagne-guld #c9a35c/#f0d49a,
 * smaragd #22c58b, Georgia-rubriker, tvåfärgad logotyp
 * (Energy guld + Bridge smaragd), hero-bild som fast bakgrund,
 * glaskort med guldlinje och knappar med 14px radie i guldgradient.
 *
 * Ingen DB-åtkomst här — endast rendering av strängar.
 */

declare(strict_types=1);

/** Escapa för HTML-kontext (text och attribut). */
function esc($value): string
{
    if ($value === null) {
        return '';
    }
    if (is_bool($value)) {
        return $value ? 'Ja' : 'Nej';
    }
    return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Tvåfärgad logotyp: Energy i guld, Bridge i smaragd (Georgia). */
function logo_html(bool $footer = false): string
{
    if ($footer) {
        return '<div class="foot-brand"><b>Energy</b><i>Bridge</i></div>';
    }
    $bolt = '<span class="bolt" aria-hidden="true"><svg class="icon" viewBox="0 0 24 24" fill="none"'
        . ' stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"'
        . ' aria-hidden="true" focusable="false"><path d="M13 2 4.5 13.5H11L9.8 22 19 10h-6.5z"/></svg></span>';
    return '<a class="brand" href="./">' . $bolt
        . '<span class="wordmark"><b>Energy</b><i>Bridge</i>'
        . '<small>BILLIGARE EL · SE1–SE4</small></span></a>';
}

/** Dolt CSRF-fält för formulär. */
function csrf_field($csrf): string
{
    return '<input type="hidden" name="csrf" value="' . esc($csrf) . '">';
}

/** Alert-ruta. $type: info|success|error|warning. */
function alert_box($message, string $type = 'info'): string
{
    if ($message === null || $message === '' || $message === []) {
        return '';
    }
    if (is_array($message)) {
        $out = '';
        foreach ($message as $m) {
            $out .= alert_box($m, $type);
        }
        return $out;
    }
    $allowed = ['info', 'success', 'error', 'warning'];
    if (!in_array($type, $allowed, true)) {
        $type = 'info';
    }
    $role = ($type === 'error') ? ' role="alert"' : ' role="status"';
    return '<div class="alert alert-' . $type . '"' . $role . '>' . esc($message) . '</div>';
}

/**
 * Flash-meddelanden. Accepterar sträng, ['type'=>..,'message'=>..]
 * eller lista av sådana.
 */
function flash_html($flash): string
{
    if ($flash === null || $flash === '' || $flash === []) {
        return '';
    }
    if (is_string($flash)) {
        return alert_box($flash, 'success');
    }
    if (is_array($flash) && isset($flash['message'])) {
        return alert_box($flash['message'], (string) ($flash['type'] ?? 'info'));
    }
    if (is_array($flash)) {
        $out = '';
        foreach ($flash as $item) {
            $out .= flash_html($item);
        }
        return $out;
    }
    return '';
}

/**
 * Generiskt formfält med label.
 * $opts: type, value, placeholder, required, autocomplete, min, max,
 *        step, help, options (för select: värde=>text), rows (textarea),
 *        checked (checkbox).
 */
function form_field(string $name, string $label, array $opts = []): string
{
    $type = (string) ($opts['type'] ?? 'text');
    $id = 'f-' . preg_replace('/[^a-zA-Z0-9_-]/', '-', $name);
    $value = $opts['value'] ?? '';
    $required = !empty($opts['required']) ? ' required' : '';
    $help = !empty($opts['help'])
        ? '<small class="field-help">' . esc($opts['help']) . '</small>' : '';

    if ($type === 'checkbox') {
        $checked = !empty($opts['checked']) ? ' checked' : '';
        return '<label class="check" for="' . esc($id) . '">'
            . '<input type="checkbox" id="' . esc($id) . '" name="' . esc($name) . '" value="1"'
            . $checked . $required . '> ' . esc($label) . '</label>' . $help;
    }

    $html = '<div class="field"><label for="' . esc($id) . '">' . esc($label) . '</label>';

    if ($type === 'select') {
        $html .= '<select id="' . esc($id) . '" name="' . esc($name) . '"' . $required . '>';
        foreach (($opts['options'] ?? []) as $optValue => $optLabel) {
            $selected = ((string) $optValue === (string) $value) ? ' selected' : '';
            $html .= '<option value="' . esc($optValue) . '"' . $selected . '>'
                . esc($optLabel) . '</option>';
        }
        $html .= '</select>';
    } elseif ($type === 'textarea') {
        $rows = (int) ($opts['rows'] ?? 4);
        $placeholder = isset($opts['placeholder'])
            ? ' placeholder="' . esc($opts['placeholder']) . '"' : '';
        $html .= '<textarea id="' . esc($id) . '" name="' . esc($name) . '" rows="' . $rows . '"'
            . $placeholder . $required . '>' . esc($value) . '</textarea>';
    } else {
        $attrs = '';
        foreach (['placeholder', 'autocomplete', 'min', 'max', 'step', 'inputmode', 'pattern'] as $attr) {
            if (isset($opts[$attr])) {
                $attrs .= ' ' . $attr . '="' . esc($opts[$attr]) . '"';
            }
        }
        // Lösenord fylls aldrig i förväg.
        $val = ($type === 'password') ? '' : ' value="' . esc($value) . '"';
        $html .= '<input type="' . esc($type) . '" id="' . esc($id) . '" name="' . esc($name) . '"'
            . $val . $attrs . $required . '>';
    }

    return $html . $help . '</div>';
}

/** Bekväm genväg för textfält. */
function field_text(string $name, string $label, $value = '', array $opts = []): string
{
    return form_field($name, $label, array_merge($opts, ['type' => 'text', 'value' => $value]));
}

function field_email(string $name, string $label, $value = '', array $opts = []): string
{
    return form_field($name, $label, array_merge(
        ['autocomplete' => 'email', 'placeholder' => 'namn@exempel.se'],
        $opts,
        ['type' => 'email', 'value' => $value]
    ));
}

function field_password(string $name, string $label, array $opts = []): string
{
    return form_field($name, $label, array_merge(
        ['autocomplete' => 'current-password'],
        $opts,
        ['type' => 'password']
    ));
}

function field_number(string $name, string $label, $value = '', array $opts = []): string
{
    return form_field($name, $label, array_merge(
        ['inputmode' => 'decimal'],
        $opts,
        ['type' => 'number', 'value' => $value]
    ));
}

function field_select(string $name, string $label, array $options, $value = '', array $opts = []): string
{
    return form_field($name, $label, array_merge($opts, [
        'type' => 'select', 'options' => $options, 'value' => $value,
    ]));
}

function field_textarea(string $name, string $label, $value = '', array $opts = []): string
{
    return form_field($name, $label, array_merge($opts, ['type' => 'textarea', 'value' => $value]));
}

/**
 * Tabell i v2-stil (guld rubrikrad, guldlinje, hover).
 * $rows: lista av rader; varje cell är sträng (escapas) eller
 * ['html' => '...'] för redan renderad HTML (t.ex. knappar).
 */
function data_table(array $headers, array $rows, string $emptyText = 'Inget att visa ännu.'): string
{
    if ($rows === []) {
        return '<p class="muted">' . esc($emptyText) . '</p>';
    }
    $html = '<div class="table-wrap"><table><thead><tr>';
    foreach ($headers as $header) {
        $html .= '<th>' . esc($header) . '</th>';
    }
    $html .= '</tr></thead><tbody>';
    foreach ($rows as $row) {
        $html .= '<tr>';
        foreach ((array) $row as $cell) {
            if (is_array($cell) && isset($cell['html'])) {
                $html .= '<td>' . $cell['html'] . '</td>';
            } else {
                $html .= '<td>' . esc($cell) . '</td>';
            }
        }
        $html .= '</tr>';
    }
    return $html . '</tbody></table></div>';
}

/** Prisplatta: stort Georgia-pris i guld + enhet + notering. */
function price_plate($amount, string $unit = '', string $note = ''): string
{
    $html = '<p class="price-big">' . esc($amount);
    if ($unit !== '') {
        $html .= ' <small>' . esc($unit) . '</small>';
    }
    $html .= '</p>';
    if ($note !== '') {
        $html .= '<p class="muted">' . esc($note) . '</p>';
    }
    return $html;
}

/** Liten märkning, t.ex. TESTDATA eller Reklam. */
function badge(string $text, string $variant = ''): string
{
    $class = 'badge' . ($variant !== '' ? ' badge-' . preg_replace('/[^a-z-]/', '', $variant) : '');
    return '<span class="' . $class . '">' . esc($text) . '</span>';
}

/** Inline-CSS, extraherad/förenklad från index.html (v2-uttrycket). */
function portal_css(): string
{
    return <<<'CSS'
:root{--bg:#04101f;--bg2:#051426;--surface:rgba(8,30,56,.88);--surface2:rgba(16,48,86,.85);--surface3:rgba(16,48,86,.95);
--ink:#f2f6fb;--ink2:#dce8f4;--ink3:#b3c6da;
--line:rgba(201,163,92,.35);--line2:rgba(201,163,92,.5);
--gold:#c9a35c;--gold2:#f0d49a;--gold-dim:rgba(201,163,92,.16);
--emerald:#22c58b;--emerald2:#5eeab0;--emerald-dim:rgba(34,197,139,.14);
--red:#ff7a6b;--shadow:0 30px 70px rgba(0,0,0,.45);
--font:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;
--serif:Georgia,"Times New Roman",serif;
--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
*{box-sizing:border-box}
html{scroll-behavior:smooth;color-scheme:dark;scrollbar-color:rgba(201,163,92,.55) #04101f;scrollbar-width:thin}
::-webkit-scrollbar{width:10px;height:10px}
::-webkit-scrollbar-track{background:#04101f}
::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--gold),#7a5c28);border-radius:8px;border:2px solid #04101f}
::selection{background:var(--gold2);color:#241a04}
body{margin:0;background:#04101f;color:var(--ink);font-family:var(--font);line-height:1.6;font-size:16px;-webkit-font-smoothing:antialiased;overflow-x:hidden}
body::before{content:"";position:fixed;inset:0;z-index:-2;background:url('../v2/assets/hero-energybridge.jpg') center/cover no-repeat;transform:scale(1.02)}
body::after{content:"";position:fixed;inset:0;z-index:-1;background:linear-gradient(180deg,rgba(4,16,31,.3) 0%,rgba(4,16,31,.74) 55%,rgba(4,16,31,.95) 100%),linear-gradient(90deg,rgba(4,16,31,.88) 0%,rgba(4,16,31,.35) 55%,rgba(4,16,31,.05) 100%)}
header,main,footer{position:relative;z-index:2}
h1,h2,h3{font-family:var(--serif);font-weight:normal;color:var(--ink)}
h1{font-size:clamp(38px,6vw,64px);line-height:1.05;margin:.15em 0 .45em}
h1 em,h2 em{font-style:italic;background:linear-gradient(92deg,var(--gold2),#fff3d6 55%,var(--gold));-webkit-background-clip:text;background-clip:text;color:transparent}
h2{font-size:clamp(24px,3.4vw,36px);line-height:1.15;margin:1.5em 0 .55em}
h3{font-size:20px;margin:.2em 0 .45em}
p{color:var(--ink2)}
a{color:var(--gold2);text-underline-offset:3px;transition:color .15s}
main a:not(.btn):hover,footer a:hover{color:var(--gold2)}
:focus-visible{outline:2px solid var(--gold2);outline-offset:3px}
.muted{color:var(--ink3)}
.lede{font-size:clamp(16.5px,2.4vw,19.5px);line-height:1.62;color:var(--ink2);max-width:56ch;text-shadow:0 2px 18px rgba(0,0,0,.7)}
.lede strong{color:var(--ink)}
.eyebrow,.dateline,.kicker{font-family:var(--mono);font-size:11.5px;letter-spacing:.28em;text-transform:uppercase;color:var(--emerald);margin:0 0 14px}
header{position:sticky;top:0;z-index:20;display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;padding:16px clamp(20px,5vw,64px);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);background:linear-gradient(180deg,rgba(4,16,31,.78),rgba(4,16,31,.25));border-bottom:1px solid rgba(201,163,92,.25)}
.brand{display:flex;align-items:center;gap:11px;font-family:var(--serif);font-weight:normal;font-size:27px;letter-spacing:.02em;color:var(--ink)!important;text-decoration:none}
.brand .bolt{width:36px;height:36px;border-radius:10px;display:grid;place-items:center;flex:none;background:linear-gradient(92deg,var(--gold),var(--gold2));color:#241a04;box-shadow:0 10px 30px rgba(201,163,92,.4)}
.brand .bolt .icon{width:19px;height:19px}
.brand .wordmark b,.foot-brand b{color:var(--gold2);font-weight:normal}
.brand .wordmark i,.foot-brand i{color:var(--emerald);font-style:normal}
.brand small{display:block;font-family:var(--mono);font-weight:500;font-size:9.5px;letter-spacing:.28em;color:var(--ink3);text-transform:uppercase;margin-top:1px}
.pill{display:inline-flex;align-items:center;gap:8px;font-family:var(--mono);font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--gold2);border:1px solid var(--gold);border-radius:999px;padding:8px 13px;background:rgba(5,20,38,.55);backdrop-filter:blur(8px);white-space:nowrap}
.pill .dot,.badge .dot{width:7px;height:7px;border-radius:50%;background:var(--emerald);box-shadow:0 0 0 4px rgba(34,197,139,.18)}
nav{display:flex;gap:4px 8px;flex-wrap:wrap;margin-left:auto;align-items:center}
nav a{color:var(--ink2);text-decoration:none;font-size:14.5px;font-weight:600;padding:10px 11px;border-radius:999px;min-height:44px;display:inline-flex;align-items:center;white-space:nowrap}
nav a:hover,nav a.active{color:var(--ink);background:rgba(255,255,255,.05)}
main{max-width:1180px;margin:0 auto;padding:34px 20px 84px}
.hero{padding:40px 0 18px}
.hero h1{font-size:clamp(46px,7vw,84px);line-height:1.04;text-shadow:0 6px 44px rgba(0,0,0,.55)}
.actions{display:flex;gap:12px;flex-wrap:wrap;margin:30px 0 24px}
.trust{display:flex;gap:9px;flex-wrap:wrap;margin-top:6px}
.trust span{border:1px solid var(--line);background:rgba(5,20,38,.55);backdrop-filter:blur(8px);color:var(--ink2);border-radius:999px;padding:7px 13px;font-size:11.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase}
.trust span:before{content:"✓ ";color:var(--emerald2);font-weight:800}
.microtrust{color:var(--ink3);font-size:13.5px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:48px;border-radius:14px;background:linear-gradient(92deg,var(--gold),var(--gold2));color:#241a04;font-weight:800;padding:16px 28px;font-size:16.5px;text-decoration:none;border:1px solid transparent;cursor:pointer;font-family:inherit;box-shadow:0 18px 44px rgba(201,163,92,.4);transition:box-shadow .25s,transform .18s}
.btn:hover{color:#241a04;box-shadow:0 22px 54px rgba(201,163,92,.5)}
.btn.secondary{background:linear-gradient(92deg,#159a6c,var(--emerald));color:#fff;box-shadow:0 16px 40px rgba(34,197,139,.32)}
.btn.secondary:hover{color:#fff}
.btn.ghost{border:1px solid rgba(255,255,255,.45);color:#fff;background:rgba(5,20,38,.45);backdrop-filter:blur(8px);box-shadow:none}
.btn.small{min-height:40px;padding:9px 18px;font-size:14.5px}
.btn.danger{background:linear-gradient(92deg,#b3402f,#ff7a6b);color:#fff;box-shadow:0 16px 40px rgba(255,122,107,.28)}
.card,.form-card,.glass,.band{background:linear-gradient(180deg,rgba(16,48,86,.85),rgba(7,28,52,.94));border:1px solid var(--line);border-radius:22px;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:0 30px 70px rgba(0,0,0,.42);padding:26px}
.card:hover{border-color:rgba(240,212,154,.75);box-shadow:0 34px 80px rgba(0,0,0,.5)}
.band{padding:38px;margin:34px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px;margin:22px 0}
.grid-2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;margin:22px 0}
.form-card{max-width:560px;margin:26px auto}
.form-card.wide{max-width:760px}
.field{margin:0 0 16px}
label{display:block;letter-spacing:.12em;text-transform:uppercase;font-size:12px;color:#d7e5f2;margin:0 0 7px;font-weight:600}
label.check{display:flex;gap:10px;align-items:flex-start;letter-spacing:normal;text-transform:none;font-size:15px;font-weight:400;color:var(--ink2)}
label.check input{width:auto;margin-top:4px}
input,select,textarea{width:100%;background:rgba(3,14,28,.75);border:1px solid rgba(179,198,218,.35);border-radius:12px;color:#fff;padding:13px 14px;font-size:16px;font-family:inherit}
input:focus,select:focus,textarea:focus{outline:2px solid var(--gold);border-color:var(--gold)}
.field-help{display:block;color:var(--ink3);font-size:13px;margin-top:6px}
form .btn{margin-top:6px}
.alert{border-radius:14px;padding:15px 18px;margin:0 0 18px;border:1px solid var(--line);background:rgba(5,20,38,.65);color:var(--ink2);backdrop-filter:blur(8px)}
.alert-success{border-color:rgba(34,197,139,.55);background:var(--emerald-dim);color:#d9fff0}
.alert-error{border-color:rgba(255,122,107,.6);background:rgba(255,122,107,.12);color:#ffe3de}
.alert-warning{border-color:var(--line2);background:var(--gold-dim);color:#fff3d6}
.badge{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--gold);color:var(--gold2);background:rgba(5,20,38,.55);backdrop-filter:blur(8px);letter-spacing:.14em;text-transform:uppercase;font-family:var(--mono);font-size:11px;border-radius:999px;padding:5px 11px}
.badge-test{border-color:var(--red);color:#ffb3a7}
.badge-reklam{border-color:rgba(179,198,218,.6);color:var(--ink2)}
.badge-emerald{border-color:var(--emerald);color:var(--emerald2)}
.price-big{font-family:var(--serif);font-weight:normal;color:var(--gold2);font-size:clamp(34px,5vw,48px);line-height:1.1;margin:.1em 0}
.price-big small{color:var(--ink3);font-size:16px;font-family:var(--font)}
.table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:18px;background:linear-gradient(180deg,rgba(16,48,86,.85),rgba(7,28,52,.94));backdrop-filter:blur(12px);margin:18px 0}
table{width:100%;border-collapse:collapse;font-size:15px}
th{color:var(--gold2);border-bottom:1px solid rgba(201,163,92,.45);text-align:left;padding:13px 16px;font-family:var(--mono);font-size:11.5px;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}
td{border-bottom:1px solid rgba(179,198,218,.16);padding:12px 16px;color:var(--ink2);vertical-align:top}
tbody tr{transition:background .15s}
tbody tr:hover td{background:rgba(201,163,92,.07)}
tbody tr:last-child td{border-bottom:0}
.stat-num{font-family:var(--serif);font-size:36px;color:var(--gold2);line-height:1.1}
.offer{margin:0 0 18px}
.offer-head{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}
hr{border:0;border-top:1px solid rgba(201,163,92,.35);margin:28px 0}
footer{border-top:1px solid rgba(201,163,92,.25);background:linear-gradient(180deg,rgba(4,16,31,.25),rgba(4,16,31,.85));backdrop-filter:blur(10px);padding:0 clamp(20px,5vw,64px) 34px}
.foot-grid{max-width:1180px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:28px;border-top:1px solid rgba(201,163,92,.25);padding-top:34px}
.foot-brand{font-family:var(--serif);font-weight:normal;font-size:24px;letter-spacing:.02em;margin-bottom:10px}
footer h4{color:var(--gold2);letter-spacing:.22em;text-transform:uppercase;font-size:11.5px;margin:0 0 14px}
footer a{display:block;color:var(--ink2);text-decoration:none;padding:5px 0;font-size:14.5px}
.foot-bottom{max-width:1180px;margin:28px auto 0;border-top:1px solid rgba(201,163,92,.18);padding-top:20px;color:var(--ink3);font-size:13.5px;display:flex;flex-wrap:wrap;gap:8px 22px}
.foot-bottom a{display:inline;padding:0}
@media(max-width:700px){body::before{background-position:74% center}header{padding:14px 18px}.brand{font-size:23px}.hero h1{font-size:42px;line-height:1.08}.btn{padding:15px 20px}nav{flex:1 1 100%;margin-left:0;overflow-x:auto;flex-wrap:nowrap;scrollbar-width:none;max-width:100%}nav::-webkit-scrollbar{display:none}.card,.form-card,.band{padding:20px}}
@media(max-width:380px){.hero h1{font-size:37px}}
@media(prefers-reduced-motion:reduce){body::before{transform:none}html{scroll-behavior:auto}}
CSS;
}

/**
 * Hela HTML-sidan i v2-uttryck.
 *
 * $opts:
 *   user        – inloggad användare (array/objekt/sann) → nav visar "Konto",
 *                 annars "Logga in".
 *   flash       – flash-meddelande(n), se flash_html().
 *   description – meta description.
 *   active      – aktiv nav-nyckel: elpriser|jamfor|premium|partners|foretag|konto.
 */
function layout(string $title, string $content, array $opts = []): string
{
    $user = $opts['user'] ?? null;
    $active = (string) ($opts['active'] ?? '');
    $description = (string) ($opts['description']
        ?? 'Billigare el. Mer kvar till livet. Jämför ditt elavtal gratis — EnergyBridge räknar på din verkliga totalkostnad i SE1–SE4 och rankar billigast för dig först.');

    $navItems = [
        'elpriser' => ['elpriser.php', 'Elpriser'],
        'jamfor'   => ['jamfor.php', 'Jämför'],
        'premium'  => ['premium.php', 'Premium'],
        'partners' => ['partners.php', 'Partners'],
        'foretag'  => ['foretag.php', 'Företag'],
    ];
    $nav = '';
    foreach ($navItems as $key => [$href, $label]) {
        $class = ($key === $active) ? ' class="active"' : '';
        $nav .= '<a href="' . esc($href) . '"' . $class . '>' . esc($label) . '</a>';
    }
    if ($user) {
        $class = ($active === 'konto') ? ' class="active"' : '';
        $nav .= '<a href="dashboard.php"' . $class . '>Konto</a>';
    } else {
        $class = ($active === 'konto') ? ' class="active"' : '';
        $nav .= '<a href="login.php"' . $class . '>Logga in</a>';
    }

    $flash = flash_html($opts['flash'] ?? null);

    return '<!DOCTYPE html><html lang="sv"><head><meta charset="utf-8">'
        . '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        . '<meta name="color-scheme" content="dark">'
        . '<meta name="theme-color" content="#04101f">'
        . '<meta name="description" content="' . esc($description) . '">'
        . '<link rel="icon" type="image/svg+xml" href="../static/favicon.svg">'
        . '<link rel="preload" as="image" href="../v2/assets/hero-energybridge.jpg">'
        . '<title>' . esc($title) . ' – EnergyBridge</title>'
        . '<style>' . portal_css() . '</style></head><body>'
        . '<header>' . logo_html()
        . '<span class="pill"><span class="dot"></span>Spotpriser SE1–SE4</span>'
        . '<nav>' . $nav . '</nav></header>'
        . '<main>' . $flash . $content . '</main>'
        . '<footer><div class="foot-grid">'
        . '<div>' . logo_html(true)
        . '<p>Vänta smart. Betala mindre. Bron mellan dagens elpris och din '
        . 'verkliga kostnad — för hushåll, företag och partners i hela Sverige, SE1–SE4.</p></div>'
        . '<div><h4>Kund</h4>'
        . '<a href="elpriser.php">Dagens elpriser</a>'
        . '<a href="jamfor.php">Jämför ditt avtal</a>'
        . '<a href="premium.php">Bevakning &amp; Premium</a>'
        . '<a href="' . ($user ? 'dashboard.php' : 'login.php') . '">'
        . ($user ? 'Mitt konto' : 'Logga in') . '</a></div>'
        . '<div><h4>Partner</h4>'
        . '<a href="partners.php">Bli partner</a>'
        . '<a href="maklare.php">För fastighetsmäklare</a>'
        . '<a href="foretag.php">Företag &amp; fastigheter</a></div>'
        . '<div><h4>Kontakt</h4>'
        . '<a href="../">EnergyBridge startsida</a>'
        . '<a href="../premium.html">Premium 29 kr/mån</a>'
        . '<a href="mailto:freeline031@gmail.com">freeline031@gmail.com</a>'
        . '<a href="/integritet/">Integritetspolicy</a></div>'
        . '</div>'
        . '<div class="foot-bottom">'
        . '<span>Elpriser från <a href="https://www.elprisetjustnu.se" rel="noopener">Elpriset just nu.se</a></span>'
        . '<span><a href="/integritet/">Integritet</a></span>'
        . '<span>Inga automatiska avtalsbyten — du godkänner alltid själv.</span>'
        . '</div></footer></body></html>';
}

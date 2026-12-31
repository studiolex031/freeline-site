<?php
/**
 * Bevakningsmotor — port av eb/monitor.py.
 * Schemalagd priskontroll + mejlUTKAST i email_outbox. Skickar aldrig.
 * Körs via cron.php (Simply.com cron) eller CLI: php cron.php --fetch
 */

declare(strict_types=1);

const EB_EXPIRY_MILESTONES = [30, 7, 0];
const EB_TRIAL_END_DAYS = 3;

function monitor_draft(int $userId, string $kind, string $recipient, string $subject, string $body, string $dedupeKey): int
{
    return eb_insert_ignore(db(), eb_driver(),
        'INSERT INTO email_outbox(user_id,kind,recipient,subject,body,status,dedupe_key,created_at) VALUES(?,?,?,?,?,\'draft\',?,?)',
        [$userId, $kind, $recipient, $subject, $body, $dedupeKey, now_iso()]);
}

function monitor_run(?string $today = null, bool $fetch = false, string $baseUrl = 'https://freeline.se/energybridge/portal'): array
{
    $today ??= date('Y-m-d');
    $pdo = db();
    $summary = ['date' => $today, 'alerts_checked' => 0, 'price_drafts' => 0,
                'expiry_drafts' => 0, 'trial_drafts' => 0,
                'areas_without_data' => [], 'fetch_errors' => []];
    $alerts = $pdo->query(
        'SELECT a.*, u.email FROM price_alerts a JOIN users u ON u.id = a.user_id WHERE a.active = 1'
    )->fetchAll(PDO::FETCH_ASSOC);
    $areas = array_values(array_unique(array_column($alerts, 'area')));
    sort($areas);
    $pointsByArea = [];
    foreach ($areas as $area) {
        $points = cached_prices($area, $today);
        if (!$points && $fetch) {
            try {
                cache_prices(fetch_day($today, $area));
                $points = cached_prices($area, $today);
            } catch (Throwable $e) { // data saknas — fabricera aldrig
                $summary['fetch_errors'][] = $area . ': ' . get_class($e);
            }
        }
        if (!$points) {
            $summary['areas_without_data'][] = $area;
        }
        $pointsByArea[$area] = $points;
    }
    foreach ($alerts as $alert) {
        $summary['alerts_checked']++;
        $points = $pointsByArea[$alert['area']] ?? [];
        if (!$points) {
            continue;
        }
        $cheapest = $points[0];
        foreach ($points as $p) {
            if ((float) $p['price_ore_per_kwh'] < (float) $cheapest['price_ore_per_kwh']) {
                $cheapest = $p;
            }
        }
        if ((float) $cheapest['price_ore_per_kwh'] > (float) $alert['threshold_ore']) {
            continue;
        }
        $inserted = eb_insert_ignore($pdo, eb_driver(),
            "INSERT INTO alert_events(alert_id,user_id,event_date,kind,detail,created_at) VALUES(?,?,?,'threshold',?,?)",
            [$alert['id'], $alert['user_id'], $today,
             $cheapest['ts'] . ' ' . $cheapest['price_ore_per_kwh'] . ' öre/kWh', now_iso()]);
        if ($inserted === 0) {
            continue;
        }
        $when = strlen((string) $cheapest['ts']) >= 16 ? substr((string) $cheapest['ts'], 11, 5) : '';
        $price = number_format((float) $cheapest['price_ore_per_kwh'], 0, ',', ' ');
        $threshold = number_format((float) $alert['threshold_ore'], 0, ',', ' ');
        $body = "Hej,\n\nPriset i {$alert['area']} går i dag $today ned till $price öre/kWh"
            . ($when ? " kl. $when" : '')
            . " (exkl. moms, påslag och elnät) — under din bevakningströskel $threshold öre/kWh.\n\n"
            . 'Källa: ' . ($cheapest['source'] ?: EB_PRICE_SOURCE_NAME)
            . ", kvartspriser för $today. Priset är spotpris, inte din totalkostnad, "
            . "och ingen besparing utlovas.\n\nSe priserna: $baseUrl/elpriser.php?area={$alert['area']}\n\n"
            . "Vänliga hälsningar\nEnergyBridge — Vänta smart. Betala mindre.\n";
        $summary['price_drafts'] += monitor_draft((int) $alert['user_id'], 'price_alert',
            (string) $alert['email'], "Prisbevakning {$alert['area']}: $price öre/kWh i dag",
            $body, 'alert:' . $alert['id'] . ':' . $today);
    }
    $contracts = $pdo->query(
        'SELECT c.*, u.email FROM saved_contracts c JOIN users u ON u.id = c.user_id '
        . "WHERE c.binding_end IS NOT NULL AND c.binding_end <> '' "
        . 'AND c.id = (SELECT MAX(id) FROM saved_contracts WHERE user_id = c.user_id)'
    )->fetchAll(PDO::FETCH_ASSOC);
    foreach ($contracts as $contract) {
        $end = DateTimeImmutable::createFromFormat('Y-m-d', (string) $contract['binding_end']);
        if (!$end) {
            continue;
        }
        $daysLeft = (int) (new DateTimeImmutable($today))->diff($end)->format('%r%a');
        $milestone = null;
        foreach ([0, 7, 30] as $m) {
            if ($daysLeft >= 0 && $daysLeft <= $m) {
                $milestone = $m;
                break;
            }
        }
        if ($milestone === null) {
            continue;
        }
        $endIso = $end->format('Y-m-d');
        $body = "Hej,\n\nBindningstiden på ditt sparade elavtal går ut $endIso ($daysLeft dagar kvar). "
            . 'Det är ett bra tillfälle att jämföra — billigast för dig rankas alltid först, '
            . "provision påverkar aldrig rankningen, och inget byte sker automatiskt.\n\n"
            . "Jämför gratis: $baseUrl/jamfor.php\n\nVänliga hälsningar\nEnergyBridge\n";
        $summary['expiry_drafts'] += monitor_draft((int) $contract['user_id'], 'binding_expiry',
            (string) $contract['email'], "Din bindningstid går ut $endIso — jämför i tid",
            $body, 'expiry:' . $contract['id'] . ':' . $milestone);
    }
    $trials = $pdo->query(
        "SELECT s.*, u.email FROM subscriptions s JOIN users u ON u.id = s.user_id "
        . "WHERE s.status = 'trialing' AND s.trial_end IS NOT NULL"
    )->fetchAll(PDO::FETCH_ASSOC);
    foreach ($trials as $sub) {
        try {
            $trialEnd = (new DateTimeImmutable((string) $sub['trial_end']))->format('Y-m-d');
        } catch (Exception) {
            continue;
        }
        $daysLeft = (int) (new DateTimeImmutable($today))->diff(new DateTimeImmutable($trialEnd))->format('%r%a');
        if ($daysLeft < 0 || $daysLeft > EB_TRIAL_END_DAYS) {
            continue;
        }
        $price = get_config('premium_price_kr_month', '29');
        $body = "Hej,\n\nDin gratis provperiod för EnergyBridge Premium tar slut $trialEnd. "
            . "Därefter kostar bevakningen $price kr/mån inkl. moms om du fortsätter. "
            . 'Du kan avsluta när som helst på Premium-sidan — inom 14 dagar från start '
            . "gäller ångerrätt med omedelbar verkan.\n\nHantera Premium: $baseUrl/premium.php\n\n"
            . "Vänliga hälsningar\nEnergyBridge\n";
        $summary['trial_drafts'] += monitor_draft((int) $sub['user_id'], 'trial_ending',
            (string) $sub['email'], 'Din gratis provperiod tar snart slut — EnergyBridge Premium',
            $body, 'trial:' . $sub['id'] . ':' . $trialEnd);
    }
    $summary['drafts_created'] = $summary['price_drafts'] + $summary['expiry_drafts'] + $summary['trial_drafts'];
    return $summary;
}

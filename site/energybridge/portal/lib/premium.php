<?php
/**
 * EnergyBridge Premium/Bevakning — port av eb/premium.py.
 *
 * Stripe endast i testläge: checkout skapas bara om config innehåller
 * en sk_test_-nyckel. Utan nyckel används befintlig betalningslänk
 * (29 kr/mån inkl. moms, verifierad 2026-12-22) eller ärligt
 * "inte aktiverat ännu". Ingen livebetalning härifrån.
 * Webhooks med livemode=true avvisas. Ångerrätt online enligt
 * distansavtalslagen: inom 14 dagar omedelbart avslut, därefter
 * uppsägning till periodens slut, med bekräftelsekvitto + mejlutkast.
 */

declare(strict_types=1);

const EB_WITHDRAWAL_DAYS = 14;
const EB_PREMIUM_PAYMENT_LINK = 'https://buy.stripe.com/fZu8wO7fW6MH8f3cCIg7e1b'; // 29 kr/mån inkl. moms

function premium_price_ore(float $priceKr): int
{
    $ore = (int) round($priceKr * 100, 0, PHP_ROUND_HALF_UP);
    if ($ore <= 0) {
        throw new InvalidArgumentException('premiumpriset måste vara positivt');
    }
    return $ore;
}

function premium_checkout_params(int $userId, string $email, float $priceKr, int $trialDays, string $baseUrl): array
{
    $trial = max(0, min(90, $trialDays));
    return [
        'mode' => 'subscription',
        'locale' => 'sv',
        'success_url' => $baseUrl . '/dashboard.php?premium=ok&session_id={CHECKOUT_SESSION_ID}',
        'cancel_url' => $baseUrl . '/premium.php',
        'client_reference_id' => (string) $userId,
        'customer_email' => $email,
        'payment_method_collection' => 'if_required',
        'metadata[user_id]' => (string) $userId,
        'line_items[0][price_data][currency]' => 'sek',
        'line_items[0][price_data][unit_amount]' => (string) premium_price_ore($priceKr),
        'line_items[0][price_data][tax_behavior]' => 'inclusive',
        'line_items[0][price_data][recurring][interval]' => 'month',
        'line_items[0][price_data][product_data][name]' => 'EnergyBridge Bevakning (TEST)',
        'line_items[0][quantity]' => '1',
        'subscription_data[trial_period_days]' => (string) $trial,
        'subscription_data[metadata][user_id]' => (string) $userId,
    ];
}

/** Skapa Stripe Checkout-session i testläge. Returnerar URL eller null. */
function premium_create_checkout(array $user, string $baseUrl): ?string
{
    $config = eb_load_config();
    $key = (string) ($config['stripe']['test_key'] ?? '');
    if (!str_starts_with($key, 'sk_test_')) {
        return null; // ingen testnyckel — anroparen använder betalningslänken
    }
    $price = (float) (get_config('premium_price_kr_month', '29') ?? '29');
    $trial = (int) (get_config('premium_trial_days', '14') ?? '14');
    $params = premium_checkout_params((int) $user['id'], (string) $user['email'], $price, $trial, $baseUrl);
    $ch = curl_init('https://api.stripe.com/v1/checkout/sessions');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => http_build_query($params),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_HTTPHEADER => [
            'Authorization: Bearer ' . $key,
            'Idempotency-Key: eb-checkout-' . $user['id'] . '-' . date('Ymd'),
        ],
    ]);
    $body = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    if ($code !== 200 || !is_string($body)) {
        return null;
    }
    $data = json_decode($body, true);
    return is_array($data) && !empty($data['url']) ? (string) $data['url'] : null;
}

function premium_within_withdrawal(?string $startedAt, ?DateTimeImmutable $now = null): bool
{
    if (!$startedAt) {
        return false;
    }
    try {
        $started = new DateTimeImmutable($startedAt);
    } catch (Exception) {
        return false;
    }
    $now ??= new DateTimeImmutable('now', new DateTimeZone('UTC'));
    return $now <= $started->modify('+' . EB_WITHDRAWAL_DAYS . ' days');
}

/**
 * Online-ångerrätt/avslut. Idempotent, bekräftelse som mejlutkast
 * (skickas aldrig härifrån). Returnerar null om ingen aktiv prenumeration.
 */
function premium_cancel(int $userId, ?DateTimeImmutable $now = null): ?array
{
    $pdo = db();
    $st = $pdo->prepare('SELECT * FROM subscriptions WHERE user_id = ?');
    $st->execute([$userId]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    $st = $pdo->prepare('SELECT email FROM users WHERE id = ?');
    $st->execute([$userId]);
    $user = $st->fetch(PDO::FETCH_ASSOC);
    if (!$row || !$user || in_array($row['status'], ['canceled', 'withdrawn', 'incomplete_expired'], true)) {
        return null;
    }
    $now ??= new DateTimeImmutable('now', new DateTimeZone('UTC'));
    $nowIso = $now->format('Y-m-d\TH:i:sP');
    $reference = 'EB-AVSLUT-' . strtoupper(bin2hex(random_bytes(4)));
    $immediate = premium_within_withdrawal($row['started_at'] ?? null, $now);
    if (!empty($row['cancel_at_period_end']) && !$immediate) {
        return ['kind' => 'cancel_scheduled', 'reference' => $reference,
                'effective' => $row['current_period_end'], 'already' => true];
    }
    if ($immediate) {
        $kind = 'withdrawal';
        $pdo->prepare("UPDATE subscriptions SET status='withdrawn', withdrawn_at=?, cancel_at_period_end=0, updated_at=? WHERE user_id=?")
            ->execute([$nowIso, $nowIso, $userId]);
        $pdo->prepare("UPDATE users SET premium_status='none' WHERE id=?")->execute([$userId]);
        $effective = $nowIso;
    } else {
        $kind = 'cancel_scheduled';
        $pdo->prepare('UPDATE subscriptions SET cancel_at_period_end=1, updated_at=? WHERE user_id=?')
            ->execute([$nowIso, $userId]);
        $pdo->prepare("UPDATE users SET premium_status='cancel_at_period_end' WHERE id=?")->execute([$userId]);
        $effective = $row['current_period_end'];
    }
    $subject = $kind === 'withdrawal'
        ? 'Bekräftelse: ångerrätt utnyttjad — EnergyBridge Premium'
        : 'Bekräftelse: uppsägning av EnergyBridge Premium';
    $body = "Hej,\n\nVi bekräftar att vi $nowIso tog emot din "
        . ($kind === 'withdrawal' ? 'ångerrätt' : 'uppsägning')
        . " för EnergyBridge Premium (referens $reference).\n"
        . ($kind === 'withdrawal'
            ? "Prenumerationen är avslutad med omedelbar verkan. Eventuell återbetalning hanteras enligt villkoren.\n"
            : 'Prenumerationen löper till periodens slut'
              . ($effective ? ' (' . substr((string) $effective, 0, 10) . ')' : '')
              . " och förnyas därefter inte.\n")
        . "\nVänliga hälsningar\nEnergyBridge\n";
    eb_insert_ignore($pdo, eb_driver(),
        'INSERT INTO email_outbox(user_id,kind,recipient,subject,body,status,dedupe_key,created_at) VALUES(?,?,?,?,?,\'draft\',?,?)',
        [$userId, $kind, $user['email'], $subject, $body,
         'cancel:' . $userId . ':' . ($row['stripe_subscription_id'] ?: $row['id']) . ':' . $kind, $nowIso]);
    return ['kind' => $kind, 'reference' => $reference, 'effective' => $effective, 'already' => false];
}

/** Stripe-webhook (testläge). Idempotent via webhook_events. */
function premium_apply_webhook(array $event): array
{
    if (!empty($event['livemode'])) {
        return ['ok' => false, 'error' => 'livemode avvisas i testmiljö'];
    }
    $eventId = (string) ($event['id'] ?? '');
    $type = (string) ($event['type'] ?? '');
    if ($eventId === '') {
        return ['ok' => false, 'error' => 'event-id saknas'];
    }
    $pdo = db();
    $inserted = eb_insert_ignore($pdo, eb_driver(),
        'INSERT INTO webhook_events(event_id,type,processed_at) VALUES(?,?,?)',
        [$eventId, $type, now_iso()]);
    if ($inserted === 0) {
        return ['ok' => true, 'duplicate' => true];
    }
    $obj = $event['data']['object'] ?? [];
    $userId = (int) ($obj['metadata']['user_id'] ?? $obj['client_reference_id'] ?? 0);
    if ($userId <= 0) {
        return ['ok' => true, 'ignored' => 'ingen user_id'];
    }
    $status = match ($type) {
        'checkout.session.completed' => 'trialing',
        'customer.subscription.deleted' => 'canceled',
        'customer.subscription.updated' => (string) ($obj['status'] ?? 'active'),
        'invoice.payment_failed' => 'past_due',
        default => null,
    };
    if ($status === null) {
        return ['ok' => true, 'ignored' => $type];
    }
    $subId = (string) ($obj['subscription'] ?? $obj['id'] ?? '');
    $custId = (string) ($obj['customer'] ?? '');
    $periodEnd = !empty($obj['current_period_end'])
        ? gmdate('Y-m-d\TH:i:sP', (int) $obj['current_period_end']) : null;
    $trialEnd = !empty($obj['trial_end'])
        ? gmdate('Y-m-d\TH:i:sP', (int) $obj['trial_end']) : null;
    $st = $pdo->prepare('SELECT id FROM subscriptions WHERE user_id = ?');
    $st->execute([$userId]);
    if ($st->fetch()) {
        $pdo->prepare('UPDATE subscriptions SET status=?, stripe_customer_id=COALESCE(NULLIF(?, \'\'), stripe_customer_id), stripe_subscription_id=COALESCE(NULLIF(?, \'\'), stripe_subscription_id), trial_end=COALESCE(?, trial_end), current_period_end=COALESCE(?, current_period_end), updated_at=? WHERE user_id=?')
            ->execute([$status, $custId, $subId, $trialEnd, $periodEnd, now_iso(), $userId]);
    } else {
        $pdo->prepare('INSERT INTO subscriptions(user_id,stripe_customer_id,stripe_subscription_id,status,trial_end,current_period_end,started_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
            ->execute([$userId, $custId ?: null, $subId ?: null, $status, $trialEnd, $periodEnd, now_iso(), now_iso()]);
    }
    $premiumStatus = in_array($status, ['trialing', 'active', 'past_due'], true) ? $status : 'none';
    $pdo->prepare('UPDATE users SET premium_status=? WHERE id=?')->execute([$premiumStatus, $userId]);
    return ['ok' => true, 'status' => $status];
}

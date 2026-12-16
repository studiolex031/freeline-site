<?php
// PULS DUELL — serverkonfiguration.
// Google-webbklient för projektet puls-duell (origin https://freeline.se).
// Client ID är publikt och får ligga här;
// någon client secret ska ALDRIG läggas i frontend eller i den här filen.
return [
    'google_client_id' => '91135882801-4t36gcien9qogqeopimmmsrdjf3sjd3v.apps.googleusercontent.com',
    // Mockad inloggning för lokala tester aktiveras ENDAST via miljövariabeln
    // PULS_ALLOW_MOCK_AUTH=1 på servern. Den kan inte slås på via request-parametrar.
    'data_dir' => __DIR__ . '/data',
    'room_ttl_seconds' => 7200,
    'session_ttl_seconds' => 86400,
];

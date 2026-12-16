<?php
// Exempel — kopiera till config.php och fyll i riktigt Google Client ID.
// Skapa webbklienten i Google Cloud Console > APIs & Services > Credentials
// > OAuth client ID > Web application. Authorized JavaScript origins:
//   https://freeline.se
//   http://localhost:8080   (endast för lokalt test, ta bort efteråt om du vill)
// Inga redirect URIs behövs för ID-token-flödet (Google Identity Services).
// Begärda scopes i frontend: openid profile (ingen e-post).
return [
    'google_client_id' => '1234567890-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.apps.googleusercontent.com',
    'data_dir' => __DIR__ . '/data',
    'room_ttl_seconds' => 7200,
    'session_ttl_seconds' => 86400,
];

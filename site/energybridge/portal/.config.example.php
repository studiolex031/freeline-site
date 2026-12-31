<?php
declare(strict_types=1);

/**
 * Mall för portal/.config.php — kopiera till .config.php på servern
 * och fyll i riktiga värden. .config.php är gitignore:ad och blockeras
 * av .htaccess; den får ALDRIG committas eller innehålla värden härifrån.
 *
 * Utan .config.php används SQLite portal/data/energybridge.sqlite.
 */
return [
    'db' => [
        'driver' => 'sqlite',
        'path' => 'data/energybridge.sqlite', // relativ portal-katalogen
        // MySQL-alternativ (Simply.com):
        // 'driver' => 'mysql',
        // 'host' => 'mysql.example.se',
        // 'port' => 3306,
        // 'dbname' => 'energybridge',
        // 'user' => 'energybridge',
        // 'pass' => 'BYT-MIG',
    ],
    'auth' => [
        'cookie_path' => '/energybridge/portal/',
        'login_path' => '/energybridge/portal/login',
        // Sätt true när sajten alltid kör HTTPS, så Secure-flaggan
        // sätts även bakom proxy. Annars sätts den automatiskt vid HTTPS.
        'force_secure_cookie' => false,
    ],
    // Valfritt: skapar admin vid första init om kontot saknas
    // (minst 12 tecken). Ta bort efter första körningen.
    // 'admin' => [
    //     'email' => 'admin@example.se',
    //     'password' => 'BYT-MIG-MINST-12-TECKEN',
    // ],
];

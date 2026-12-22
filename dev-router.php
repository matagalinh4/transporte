<?php
// Roteamento exclusivo do servidor local PHP (php -S 127.0.0.1:8080 -t public dev-router.php).
// A implantação Apache usa public/.htaccess.
$path = rawurldecode((string)parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));

if ($path === '/' || $path === '') {
    header('Content-Type: text/html; charset=utf-8');
    readfile(__DIR__ . '/public/index.html');
    return true;
}

$publicDir = realpath(__DIR__ . '/public');
$candidate = realpath(__DIR__ . '/public' . $path);
if ($publicDir !== false && $candidate !== false && is_file($candidate)
    && str_starts_with($candidate, $publicDir . DIRECTORY_SEPARATOR)
    && strtolower(pathinfo($candidate, PATHINFO_EXTENSION)) !== 'php') {
    return false; // o servidor embutido entrega o arquivo estático (CSS, JS, imagens…)
}

require __DIR__ . '/public/index.php';

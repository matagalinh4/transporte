<?php
// Roteamento exclusivo do servidor local PHP; a implantação Apache usa .htaccess.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (in_array($path, ['/assets/ui.css', '/assets/ui.js'], true)) return false;
if ($path === '/' || $path === '/index.html') {
    header('Content-Type: text/html; charset=utf-8');
    readfile(__DIR__ . '/public/index.html');
    return true;
}
if ($path === '/motorista.html') {
    header('Content-Type: text/html; charset=utf-8');
    readfile(__DIR__ . '/public/motorista.html');
    return true;
}
require __DIR__ . '/public/index.php';

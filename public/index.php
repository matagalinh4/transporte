<?php
error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');

require __DIR__ . '/../src/Config.php';
require __DIR__ . '/../src/Validate.php';
require __DIR__ . '/../src/Database.php';
require __DIR__ . '/../src/Jwt.php';
require __DIR__ . '/../src/Auth.php';
require __DIR__ . '/../src/Inspection.php';
require __DIR__ . '/../src/controllers/AuthController.php';
require __DIR__ . '/../src/controllers/ProfileController.php';
require __DIR__ . '/../src/controllers/TripController.php';
require __DIR__ . '/../src/controllers/ChecklistController.php';
require __DIR__ . '/../src/controllers/OccurrenceController.php';
require __DIR__ . '/../src/controllers/ReviewerController.php';
require __DIR__ . '/../src/controllers/VehicleController.php';
require __DIR__ . '/../src/controllers/DriverController.php';
require __DIR__ . '/../src/controllers/UserController.php';
require __DIR__ . '/../src/controllers/FineController.php';
require __DIR__ . '/../src/controllers/RouteController.php';
require __DIR__ . '/../src/controllers/DashboardController.php';
require __DIR__ . '/../src/controllers/ReportController.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store');
if (function_exists('header_remove')) header_remove('X-Powered-By');

set_exception_handler(function (Throwable $e): void {
    error_log((string)$e);
    if (!headers_sent()) http_response_code(500);
    echo json_encode(['error' => 'Erro interno. Tente novamente ou contate o administrador.']);
});

$method = $_SERVER['REQUEST_METHOD'];
$path   = '/' . trim((string)parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH), '/');
$seg    = array_values(array_filter(explode('/', $path), fn($s) => $s !== ''));
parse_str((string)parse_url($_SERVER['REQUEST_URI'], PHP_URL_QUERY), $query);

$contentType = (string)($_SERVER['CONTENT_TYPE'] ?? '');
$isMultipart = stripos($contentType, 'multipart/form-data') === 0;
$rawBody = file_get_contents('php://input');
$body = [];
if ($isMultipart) {
    $body = $_POST;
} elseif ($rawBody !== false && $rawBody !== '') {
    $decoded = json_decode($rawBody);
    if (json_last_error() !== JSON_ERROR_NONE || !is_object($decoded)) {
        http_response_code(400); echo json_encode(['error' => 'O corpo deve ser um objeto JSON válido']); exit;
    }
    $body = json_decode($rawBody, true);
}

/* ---------- rotas estáticas ---------- */
if ($method === 'GET' && $path === '/health') {
    $db = false;
    try { Database::pdo()->query('SELECT 1'); $db = true; } catch (Throwable $e) {}
    echo json_encode(['ok' => true, 'db' => $db, 'version' => '2.4.0']);
    exit;
}
if ($method === 'POST' && $path === '/auth/register')      { AuthController::register($body); exit; }
if ($method === 'POST' && $path === '/auth/login')         { AuthController::login($body); exit; }
if ($method === 'POST' && $path === '/auth/refresh')       { AuthController::refresh(); exit; }
if ($method === 'GET'  && $path === '/auth/me')            { AuthController::me(); exit; }
if ($method === 'PATCH' && $path === '/profile')           { ProfileController::update($body); exit; }
if ($method === 'POST' && $path === '/profile/photo')      { ProfileController::uploadPhoto(); exit; }
if ($method === 'DELETE' && $path === '/profile/photo')    { ProfileController::removePhoto(); exit; }
if ($method === 'POST' && $path === '/profile/password')   { ProfileController::changePassword($body); exit; }
if ($method === 'GET'  && $path === '/vehicles')           { VehicleController::list(); exit; }
if ($method === 'POST' && $path === '/vehicles')           { VehicleController::create($body); exit; }
if ($method === 'GET'  && $path === '/vehicles/available') { VehicleController::available(); exit; }
if ($method === 'GET'  && $path === '/drivers')            { DriverController::list(); exit; }
if ($method === 'POST' && $path === '/users')              { UserController::create($body); exit; }
if ($method === 'GET'  && $path === '/users')              { UserController::listByRole($query['role'] ?? ''); exit; }
if ($method === 'POST' && $path === '/trips/check-in')     { TripController::checkIn($body); exit; }
if ($method === 'GET'  && $path === '/trips/active')       { TripController::active(); exit; }
if ($method === 'GET'  && $path === '/maintenance/queue')  { ReviewerController::queue(); exit; }
if ($method === 'GET'  && $path === '/occurrences')        { OccurrenceController::list($query); exit; }
if ($method === 'POST' && $path === '/occurrences')        { OccurrenceController::create($body); exit; }
if ($method === 'GET'  && $path === '/fines')              { FineController::list($query); exit; }
if ($method === 'POST' && $path === '/fines')              { FineController::create($body); exit; }
if ($method === 'GET'  && $path === '/routes')             { RouteController::list(); exit; }
if ($method === 'POST' && $path === '/routes')             { RouteController::create($body); exit; }
if ($method === 'GET'  && $path === '/routes/my')          { RouteController::my(); exit; }
if ($method === 'GET'  && $path === '/dashboard/overview') { DashboardController::overview(); exit; }
if ($method === 'GET'  && count($seg) === 2 && $seg[0] === 'reports') { ReportController::run($seg[1], $query); exit; }

/* ---------- 2 segmentos ---------- */
if ($method === 'PATCH' && count($seg) === 2 && $seg[0] === 'vehicles') { VehicleController::update($seg[1], $body); exit; }
if ($method === 'DELETE' && count($seg) === 2 && $seg[0] === 'vehicles') { VehicleController::delete($seg[1]); exit; }
if ($method === 'PATCH' && count($seg) === 2 && $seg[0] === 'users')    { UserController::update($seg[1], $body); exit; }
if ($method === 'PATCH' && count($seg) === 2 && $seg[0] === 'routes')   { RouteController::update($seg[1], $body); exit; }
if ($method === 'DELETE' && count($seg) === 2 && $seg[0] === 'routes')  { RouteController::delete($seg[1]); exit; }

/* ---------- 3 segmentos ---------- */
if ($method === 'GET'   && count($seg) === 3 && $seg[0] === 'vehicles'   && $seg[2] === 'inspection')  { ReviewerController::inspection($seg[1]); exit; }
if ($method === 'POST'  && count($seg) === 3 && $seg[0] === 'trips'      && $seg[2] === 'checklist')   { ChecklistController::submit($seg[1], $body); exit; }
if ($method === 'POST'  && count($seg) === 3 && $seg[0] === 'trips'      && $seg[2] === 'location')    { TripController::location($seg[1], $body); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'trips'      && $seg[2] === 'route-info')  { TripController::updateRouteInfo($seg[1], $body); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'checklists' && $seg[2] === 'validate')    { ReviewerController::validate($seg[1], $body); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'vehicles'   && $seg[2] === 'release')     { ReviewerController::release($seg[1], $body); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'vehicles'   && $seg[2] === 'inactivate')  { VehicleController::inactivate($seg[1]); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'vehicles'   && $seg[2] === 'activate')    { VehicleController::activate($seg[1]); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'vehicles'   && $seg[2] === 'send-to-review') { VehicleController::sendToReview($seg[1]); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'drivers'    && $seg[2] === 'approve')     { DriverController::approve($seg[1]); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'drivers'    && $seg[2] === 'reject')      { DriverController::reject($seg[1]); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'drivers'    && $seg[2] === 'status')      { DriverController::updateStatus($seg[1], $body); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'drivers'    && $seg[2] === 'vehicle')     { DriverController::updateVehicle($seg[1], $body); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'drivers'    && $seg[2] === 'activity')    { DriverController::updateActivity($seg[1], $body); exit; }
if ($method === 'GET'   && count($seg) === 3 && $seg[0] === 'drivers'    && $seg[2] === 'status-history') { DriverController::statusHistory($seg[1]); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'occurrences' && $seg[2] === 'resolve')    { OccurrenceController::resolve($seg[1], $body); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'fines'      && $seg[2] === 'acknowledge') { FineController::acknowledge($seg[1]); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'routes'     && $seg[2] === 'cancel')      { RouteController::cancel($seg[1]); exit; }
if ($method === 'PATCH' && count($seg) === 3 && $seg[0] === 'routes'     && $seg[2] === 'suspend')     { RouteController::suspend($seg[1]); exit; }

http_response_code(404);
echo json_encode(['error' => 'Rota não encontrada']);

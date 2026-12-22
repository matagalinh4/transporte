<?php
require __DIR__ . '/../src/Jwt.php';
require __DIR__ . '/../src/Inspection.php';
require __DIR__ . '/../src/Validate.php';
require __DIR__ . '/../src/controllers/TripController.php';
$count = 0;
function check(string $name, bool $ok): void {
    global $count;
    if (!$ok) throw new RuntimeException($name);
    echo 'OK ' . ++$count . ': ' . $name . PHP_EOL;
}
$secret = str_repeat('test-secret-', 4);
$payload = ['sub' => 'user-123', 'role' => 'DRIVER'];
$valid = Jwt::encode($payload, $secret, 60);
check('Token válido', Jwt::decode($valid, $secret)['sub'] === 'user-123');
check('Assinatura incorreta', Jwt::decode($valid, 'other-secret') === null);
check('Expiração no segundo atual', Jwt::decode(Jwt::encode($payload, $secret, 0), $secret) === null);
check('Token expirado', Jwt::decode(Jwt::encode($payload, $secret, -60), $secret) === null);
check('Sujeito ausente', Jwt::decode(Jwt::encode(['role'=>'DRIVER'], $secret, 60), $secret) === null);
check('Papel desconhecido', Jwt::decode(Jwt::encode(['sub'=>'a','role'=>'UNKNOWN'], $secret, 60), $secret) === null);
function signed(string $header, string $body, string $secret): string {
    $b64 = fn($s) => rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
    $data = $b64($header) . '.' . $b64($body);
    return $data . '.' . $b64(hash_hmac('sha256', $data, $secret, true));
}
check('Algoritmo não suportado', Jwt::decode(signed('{"alg":"none"}', json_encode($payload + ['exp'=>time()+60]), $secret), $secret) === null);
check('Payload escalar', Jwt::decode(signed('{"alg":"HS256"}', '42', $secret), $secret) === null);
check('Expiração textual', Jwt::decode(signed('{"alg":"HS256"}', json_encode($payload + ['exp'=>(string)(time()+60)]), $secret), $secret) === null);
foreach (['', 'abc', 'a.b.c', 'a.b.c.d'] as $token) check('Token malformado: '.$token, Jwt::decode($token, $secret) === null);
check('Inspeção incompleta', !Inspection::validItems(['Freios'=>'OK']));
check('Inspeção não preenchida', !Inspection::validItems(array_fill_keys(Inspection::ITEMS, null)));
check('Inspeção preenchida', Inspection::validItems(array_fill_keys(Inspection::ITEMS, 'OK')));
check('Placa antiga normalizada', Validate::plate('abc-1234'));
check('Placa Mercosul', Validate::plate('ABC1D23'));
check('Placa inválida rejeitada', !Validate::plate('AB1234') && !Validate::plate('1234567'));
check('E-mail normalizado', Validate::normalizeEmail('  Usuario@Exemplo.COM ') === 'usuario@exemplo.com');
check('E-mail válido', Validate::email('a@b.com') && !Validate::email('invalido'));
check('Inteiro estrito', Validate::toInt('42') === 42 && Validate::toInt(7) === 7 && Validate::toInt('4.2') === null && Validate::toInt('abc') === null);
check('Senha entre 6 e 72', Validate::password('123456') && !Validate::password('12345') && !Validate::password(str_repeat('a', 73)));
check('Data AAAA-MM-DD', Validate::dateYmd('2026-12-31') && Validate::dateYmd('2028-02-29') && !Validate::dateYmd('2026-02-30') && !Validate::dateYmd('31/12/2026'));
check('Hora HH:MM', Validate::timeHm('00:00') && Validate::timeHm('09:05') && Validate::timeHm('23:59') && !Validate::timeHm('24:00') && !Validate::timeHm('9:05'));
$emptyRoute = ['route_distance_km' => null, 'departure_time' => null, 'return_time' => null];
$rOk = TripController::normalizeRouteFields(['routeDistanceKm' => '12.5', 'departureTime' => '08:30', 'returnTime' => null], $emptyRoute);
check('Dados opcionais da rota válidos', !isset($rOk['error']) && $rOk['routeDistanceKm'] === 12.5 && $rOk['departureTime'] === '08:30' && $rOk['returnTime'] === null);
check('Distância da rota inválida rejeitada', isset(TripController::normalizeRouteFields(['routeDistanceKm' => -1], $emptyRoute)['error']) && isset(TripController::normalizeRouteFields(['routeDistanceKm' => 'abc'], $emptyRoute)['error']));
check('Horário de saída inválido rejeitado', isset(TripController::normalizeRouteFields(['departureTime' => '25:00'], $emptyRoute)['error']));
$rKeep = TripController::normalizeRouteFields([], ['route_distance_km' => '48.50', 'departure_time' => '08:15:00', 'return_time' => null]);
check('Campos ausentes preservam valores atuais', $rKeep['routeDistanceKm'] === 48.5 && $rKeep['departureTime'] === '08:15' && $rKeep['returnTime'] === null);
$rClear = TripController::normalizeRouteFields(['routeDistanceKm' => '', 'returnTime' => ''], ['route_distance_km' => '48.50', 'departure_time' => '08:15:00', 'return_time' => '18:00:00']);
check('Campos vazios limpam valores opcionais', $rClear['routeDistanceKm'] === null && $rClear['departureTime'] === '08:15' && $rClear['returnTime'] === null);
echo "PASS: $count verificações unitárias\n";

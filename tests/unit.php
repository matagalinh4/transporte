<?php
require __DIR__ . '/../src/Jwt.php';
require __DIR__ . '/../src/Inspection.php';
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
echo "PASS: $count verificações unitárias\n";

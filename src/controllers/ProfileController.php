<?php
/**
 * Perfil do próprio usuário autenticado: dados, foto (avatar) e troca de senha.
 */
class ProfileController {
    private const AVATAR_MAX = 5 * 1024 * 1024; // 5 MB
    private const AVATAR_MIMES = [
        'image/jpeg' => 'jpg',
        'image/png'  => 'png',
        'image/webp' => 'webp',
        'image/gif'  => 'gif',
    ];

    private static function publicUser(array $u): array {
        return [
            'id'              => $u['id'],
            'name'            => $u['name'],
            'email'           => $u['email'],
            'role'            => $u['role'],
            'phone'           => $u['phone'] ?? null,
            'license_number'  => $u['license_number'] ?? null,
            'license_expiry'  => $u['license_expiry'] ?? null,
            'activity_status' => $u['activity_status'] ?? 'ATIVO',
            'avatar_path'     => $u['avatar_path'] ?? null,
        ];
    }

    private static function loadUser(string $id): ?array {
        $st = Database::pdo()->prepare(
            'SELECT id, name, email, phone, license_number, license_expiry, role, status, activity_status, avatar_path FROM users WHERE id = ?'
        );
        $st->execute([$id]);
        $u = $st->fetch();
        return $u ?: null;
    }

    public static function update(array $b): void {
        $u = Auth::user();
        $pdo = Database::pdo();
        $cur = self::loadUser($u['sub']);
        if (!$cur || $cur['status'] !== 'ACTIVE') { http_response_code(401); echo json_encode(['error' => 'Conta inativa']); return; }

        $set = [];
        $vals = [];
        if (array_key_exists('name', $b)) {
            $name = is_string($b['name']) ? trim($b['name']) : '';
            if (!Validate::text($name, 2, 120)) { http_response_code(422); echo json_encode(['error' => 'Informe um nome com 2 a 120 caracteres']); return; }
            $set[] = 'name = ?'; $vals[] = $name;
        }
        if (array_key_exists('email', $b)) {
            if (!is_string($b['email'])) { http_response_code(422); echo json_encode(['error' => 'E-mail inválido']); return; }
            $email = Validate::normalizeEmail($b['email']);
            if (!Validate::email($email)) { http_response_code(422); echo json_encode(['error' => 'E-mail inválido']); return; }
            if ($email !== $cur['email']) {
                $ex = $pdo->prepare('SELECT 1 FROM users WHERE email = ? AND id <> ?');
                $ex->execute([$email, $u['sub']]);
                if ($ex->fetch()) { http_response_code(409); echo json_encode(['error' => 'E-mail já cadastrado por outro usuário']); return; }
            }
            $set[] = 'email = ?'; $vals[] = $email;
        }
        if (array_key_exists('phone', $b)) {
            $phone = $b['phone'] === null ? null : trim((string)$b['phone']);
            if (!Validate::optionalText($phone, 20)) { http_response_code(422); echo json_encode(['error' => 'Telefone inválido']); return; }
            $set[] = 'phone = ?'; $vals[] = ($phone === null || $phone === '') ? null : $phone;
        }
        if ($cur['role'] === 'DRIVER') {
            if (array_key_exists('license_number', $b)) {
                $lic = $b['license_number'] === null ? null : trim((string)$b['license_number']);
                if (!Validate::optionalText($lic, 30)) { http_response_code(422); echo json_encode(['error' => 'CNH inválida']); return; }
                $set[] = 'license_number = ?'; $vals[] = ($lic === null || $lic === '') ? null : $lic;
            }
            if (array_key_exists('license_expiry', $b)) {
                $exp = ($b['license_expiry'] === null || $b['license_expiry'] === '') ? null : (string)$b['license_expiry'];
                if ($exp !== null && !Validate::dateYmd($exp)) { http_response_code(422); echo json_encode(['error' => 'Validade da CNH inválida (use AAAA-MM-DD)']); return; }
                $set[] = 'license_expiry = ?'; $vals[] = $exp;
            }
        }
        if (!$set) { http_response_code(422); echo json_encode(['error' => 'Nada para atualizar']); return; }
        $vals[] = $u['sub'];
        $pdo->prepare('UPDATE users SET ' . implode(', ', $set) . ' WHERE id = ?')->execute($vals);
        echo json_encode(['user' => self::publicUser(self::loadUser($u['sub']))]);
    }

    public static function uploadPhoto(): void {
        $u = Auth::user();
        $file = $_FILES['photo'] ?? null;
        if (!is_array($file) || !isset($file['error'])) {
            http_response_code(422); echo json_encode(['error' => 'Envie uma imagem no campo "photo"']); return;
        }
        $err = (int)$file['error'];
        if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) {
            http_response_code(413); echo json_encode(['error' => 'Foto muito grande (máximo 5 MB)']); return;
        }
        if ($err !== UPLOAD_ERR_OK) {
            http_response_code(422); echo json_encode(['error' => 'Falha no upload da foto']); return;
        }
        $size = (int)($file['size'] ?? 0);
        $tmp = (string)($file['tmp_name'] ?? '');
        if ($size <= 0 || $tmp === '' || !is_uploaded_file($tmp)) {
            http_response_code(422); echo json_encode(['error' => 'Arquivo inválido']); return;
        }
        if ($size > self::AVATAR_MAX) {
            http_response_code(413); echo json_encode(['error' => 'Foto muito grande (máximo 5 MB)']); return;
        }
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = (string)($finfo->file($tmp) ?: '');
        if (!isset(self::AVATAR_MIMES[$mime])) {
            http_response_code(422); echo json_encode(['error' => 'Formato não permitido. Use JPG, PNG, WEBP ou GIF.']); return;
        }
        $ext = self::AVATAR_MIMES[$mime];
        $dir = __DIR__ . '/../../public/uploads/avatars';
        if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
            http_response_code(500); echo json_encode(['error' => 'Diretório de avatares indisponível']); return;
        }
        $name = Database::uuid() . '.' . $ext;
        if (!@move_uploaded_file($tmp, $dir . '/' . $name)) {
            http_response_code(500); echo json_encode(['error' => 'Não foi possível salvar a foto']); return;
        }
        $pdo = Database::pdo();
        $cur = self::loadUser($u['sub']);
        $pdo->prepare('UPDATE users SET avatar_path = ? WHERE id = ?')->execute(['uploads/avatars/' . $name, $u['sub']]);
        if (!empty($cur['avatar_path'])) {
            $base = basename((string)$cur['avatar_path']);
            if ($base !== '' && is_file($dir . '/' . $base)) @unlink($dir . '/' . $base);
        }
        echo json_encode(['user' => self::publicUser(self::loadUser($u['sub']))]);
    }

    public static function removePhoto(): void {
        $u = Auth::user();
        $pdo = Database::pdo();
        $cur = self::loadUser($u['sub']);
        $dir = __DIR__ . '/../../public/uploads/avatars';
        if (!empty($cur['avatar_path'])) {
            $base = basename((string)$cur['avatar_path']);
            if ($base !== '' && is_file($dir . '/' . $base)) @unlink($dir . '/' . $base);
        }
        $pdo->prepare('UPDATE users SET avatar_path = NULL WHERE id = ?')->execute([$u['sub']]);
        echo json_encode(['user' => self::publicUser(self::loadUser($u['sub']))]);
    }

    public static function changePassword(array $b): void {
        $u = Auth::user();
        $current = (string)($b['current_password'] ?? '');
        $new = (string)($b['new_password'] ?? '');
        if ($current === '') { http_response_code(422); echo json_encode(['error' => 'Informe a senha atual']); return; }
        if (!Validate::password($new)) { http_response_code(422); echo json_encode(['error' => 'A nova senha deve ter entre 6 e 72 caracteres']); return; }
        $pdo = Database::pdo();
        $st = $pdo->prepare('SELECT password_hash FROM users WHERE id = ?');
        $st->execute([$u['sub']]);
        $hash = $st->fetchColumn();
        if (!$hash || !password_verify($current, (string)$hash)) {
            http_response_code(422); echo json_encode(['error' => 'Senha atual incorreta']); return;
        }
        $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')
            ->execute([password_hash($new, PASSWORD_BCRYPT, ['cost' => 12]), $u['sub']]);
        echo json_encode(['ok' => true]);
    }
}

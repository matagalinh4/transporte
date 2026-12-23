<?php
/**
 * Ocorrências (problemas relatados) com fotos e vídeos curtos, por motoristas e revisores.
 */
class OccurrenceController {
    private const MAX_FILES  = 4;
    private const IMAGE_MAX  = 8 * 1024 * 1024;   // 8 MB por foto
    private const VIDEO_MAX  = 30 * 1024 * 1024;  // 30 MB por vídeo curto

    private const IMAGE_MIMES = [
        'image/jpeg' => 'jpg',
        'image/png'  => 'png',
        'image/webp' => 'webp',
        'image/gif'  => 'gif',
    ];
    private const VIDEO_MIMES = [
        'video/mp4'       => 'mp4',
        'video/webm'      => 'webm',
        'video/quicktime' => 'mov',
    ];

    public static function list(array $query): void {
        Auth::requireRole('ADMIN', 'REVIEWER');
        $where = [];
        $params = [];
        $status = strtoupper((string)($query['status'] ?? ''));
        if (in_array($status, ['OPEN', 'RESOLVED'], true)) {
            $where[] = 'o.status = ?';
            $params[] = $status;
        }
        $vehicleId = trim((string)($query['vehicle_id'] ?? ''));
        if ($vehicleId !== '') {
            $where[] = 'o.vehicle_id = ?';
            $params[] = $vehicleId;
        }
        $sql = "SELECT o.id, o.vehicle_id, o.trip_id, o.description, o.status, o.created_at, o.resolved_at, o.resolution_notes,
                       v.plate, v.brand, v.model,
                       u.name AS reporter_name, u.role AS reporter_role,
                       ru.name AS resolved_by_name
                  FROM occurrences o
                  JOIN vehicles v ON v.id = o.vehicle_id
                  JOIN users u ON u.id = o.reporter_id
                  LEFT JOIN users ru ON ru.id = o.resolved_by_id"
             . ($where ? ' WHERE ' . implode(' AND ', $where) : '')
             . " ORDER BY FIELD(o.status,'OPEN','RESOLVED'), o.created_at DESC LIMIT 100";
        $pdo = Database::pdo();
        $st = $pdo->prepare($sql);
        $st->execute($params);
        $occurrences = self::attachMedia($pdo, $st->fetchAll());
        echo json_encode(['occurrences' => $occurrences]);
    }

    public static function forVehicle(PDO $pdo, string $vehicleId): array {
        $st = $pdo->prepare(
            "SELECT o.id, o.vehicle_id, o.trip_id, o.description, o.status, o.created_at, o.resolved_at, o.resolution_notes,
                    v.plate, v.brand, v.model,
                    u.name AS reporter_name, u.role AS reporter_role,
                    ru.name AS resolved_by_name
               FROM occurrences o
               JOIN vehicles v ON v.id = o.vehicle_id
               JOIN users u ON u.id = o.reporter_id
               LEFT JOIN users ru ON ru.id = o.resolved_by_id
              WHERE o.vehicle_id = ?
              ORDER BY FIELD(o.status,'OPEN','RESOLVED'), o.created_at DESC LIMIT 10"
        );
        $st->execute([$vehicleId]);
        return self::attachMedia($pdo, $st->fetchAll());
    }

    private static function attachMedia(PDO $pdo, array $occurrences): array {
        if (!$occurrences) return [];
        $ids = array_column($occurrences, 'id');
        $in = implode(',', array_fill(0, count($ids), '?'));
        $st = $pdo->prepare(
            "SELECT id, occurrence_id, kind, file_name, original_name, mime, size_bytes, created_at
               FROM occurrence_media WHERE occurrence_id IN ($in) ORDER BY created_at ASC, id ASC"
        );
        $st->execute($ids);
        $by = [];
        foreach ($st->fetchAll() as $m) { $by[$m['occurrence_id']][] = $m; }
        foreach ($occurrences as &$o) { $o['media'] = $by[$o['id']] ?? []; }
        unset($o);
        return $occurrences;
    }

    public static function create(array $b): void {
        $u = Auth::requireRole('DRIVER', 'REVIEWER');

        $vehicleId = trim((string)($b['vehicleId'] ?? ''));
        $tripId    = isset($b['tripId']) && $b['tripId'] !== '' ? trim((string)$b['tripId']) : null;
        $description = trim((string)($b['description'] ?? ''));

        if ($vehicleId === '') { http_response_code(422); echo json_encode(['error' => 'vehicleId obrigatório']); return; }
        if (!Validate::text($description, 3, 1000)) {
            http_response_code(422); echo json_encode(['error' => 'Descreva o problema com 3 a 1000 caracteres']); return;
        }

        $pdo = Database::pdo();
        $vst = $pdo->prepare('SELECT id, plate, brand, model FROM vehicles WHERE id = ?');
        $vst->execute([$vehicleId]);
        $vehicle = $vst->fetch();
        if (!$vehicle) { http_response_code(404); echo json_encode(['error' => 'Veículo não encontrado']); return; }

        if ($u['role'] === 'DRIVER') {
            if ($tripId !== null) {
                $tst = $pdo->prepare('SELECT id, vehicle_id, driver_id, status FROM trips WHERE id = ?');
                $tst->execute([$tripId]);
                $trip = $tst->fetch();
                if (!$trip) { http_response_code(404); echo json_encode(['error' => 'Viagem não encontrada']); return; }
                if ($trip['driver_id'] !== $u['sub']) { http_response_code(403); echo json_encode(['error' => 'Esta viagem não é sua']); return; }
                if ($trip['vehicle_id'] !== $vehicleId) { http_response_code(422); echo json_encode(['error' => 'O veículo não corresponde à viagem']); return; }
                if ($trip['status'] !== 'ACTIVE') { http_response_code(409); echo json_encode(['error' => 'A viagem não está ativa']); return; }
            } else {
                $open = $pdo->prepare("SELECT id, vehicle_id FROM trips WHERE driver_id = ? AND status = 'ACTIVE' ORDER BY started_at DESC LIMIT 1");
                $open->execute([$u['sub']]);
                $active = $open->fetch();
                if ($active) {
                    if ($active['vehicle_id'] !== $vehicleId) {
                        http_response_code(409); echo json_encode(['error' => 'Use o veículo da sua viagem ativa para relatar o problema']); return;
                    }
                    $tripId = $active['id'];
                }
            }
        } else {
            // Revisor relata diretamente no veículo, sem vínculo com viagem.
            $tripId = null;
        }

        $files = array_values(array_filter(
            self::normalizeFiles($_FILES['media'] ?? null),
            fn($f) => ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE
        ));
        if (count($files) > self::MAX_FILES) {
            http_response_code(422); echo json_encode(['error' => 'Envie no máximo ' . self::MAX_FILES . ' arquivos por ocorrência']); return;
        }

        $uploadsDir = __DIR__ . '/../../public/uploads';
        if (!is_dir($uploadsDir) && !@mkdir($uploadsDir, 0775, true) && !is_dir($uploadsDir)) {
            http_response_code(500); echo json_encode(['error' => 'Diretório de uploads indisponível']); return;
        }

        $storedFiles = [];   // nomes gravados em disco
        $mediaMeta = [];
        $finfo = new finfo(FILEINFO_MIME_TYPE);

        foreach ($files as $file) {
            $err = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
            if ($err !== UPLOAD_ERR_OK) {
                self::cleanup($uploadsDir, $storedFiles);
                if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) {
                    http_response_code(413); echo json_encode(['error' => 'Arquivo muito grande. Limites: foto 8 MB, vídeo 30 MB']);
                } else {
                    http_response_code(422); echo json_encode(['error' => 'Falha no upload de um dos arquivos']); return;
                }
                return;
            }
            $tmp = (string)$file['tmp_name'];
            $size = (int)$file['size'];
            if ($tmp === '' || !is_uploaded_file($tmp)) {
                self::cleanup($uploadsDir, $storedFiles);
                http_response_code(422); echo json_encode(['error' => 'Upload inválido']); return;
            }
            if ($size <= 0) {
                self::cleanup($uploadsDir, $storedFiles);
                http_response_code(422); echo json_encode(['error' => 'Arquivo vazio não é permitido']); return;
            }
            $mime = (string)($finfo->file($tmp) ?: '');
            if (isset(self::IMAGE_MIMES[$mime])) {
                if ($size > self::IMAGE_MAX) {
                    self::cleanup($uploadsDir, $storedFiles);
                    http_response_code(413); echo json_encode(['error' => 'Foto acima de 8 MB']); return;
                }
                $kind = 'IMAGE'; $ext = self::IMAGE_MIMES[$mime];
            } elseif (isset(self::VIDEO_MIMES[$mime])) {
                if ($size > self::VIDEO_MAX) {
                    self::cleanup($uploadsDir, $storedFiles);
                    http_response_code(413); echo json_encode(['error' => 'Vídeo acima de 30 MB. Envie um vídeo mais curto.']); return;
                }
                $kind = 'VIDEO'; $ext = self::VIDEO_MIMES[$mime];
            } else {
                self::cleanup($uploadsDir, $storedFiles);
                http_response_code(422); echo json_encode(['error' => 'Tipo não permitido. Use imagens (JPG, PNG, WEBP, GIF) ou vídeos curtos (MP4, WEBM, MOV).']); return;
            }

            $storedName = Database::uuid() . '.' . $ext;
            if (!@move_uploaded_file($tmp, $uploadsDir . '/' . $storedName)) {
                self::cleanup($uploadsDir, $storedFiles);
                http_response_code(500); echo json_encode(['error' => 'Não foi possível salvar o arquivo']); return;
            }
            $storedFiles[] = $storedName;
            $mediaMeta[] = [
                'kind'          => $kind,
                'file_name'     => 'uploads/' . $storedName,
                'original_name' => substr((string)($file['name'] ?? ''), 0, 255),
                'mime'          => $mime,
                'size_bytes'    => $size,
            ];
        }

        try {
            $pdo->beginTransaction();
            $occId = Database::uuid();
            $pdo->prepare(
                'INSERT INTO occurrences (id, vehicle_id, trip_id, reporter_id, reporter_role, description, status)
                 VALUES (?,?,?,?,?,?,?)'
            )->execute([$occId, $vehicleId, $tripId, $u['sub'], $u['role'], $description, 'OPEN']);

            $insMedia = $pdo->prepare(
                'INSERT INTO occurrence_media (id, occurrence_id, kind, file_name, original_name, mime, size_bytes)
                 VALUES (?,?,?,?,?,?,?)'
            );
            $mediaOut = [];
            foreach ($mediaMeta as $m) {
                $mid = Database::uuid();
                $insMedia->execute([$mid, $occId, $m['kind'], $m['file_name'], $m['original_name'], $m['mime'], $m['size_bytes']]);
                $mediaOut[] = ['id' => $mid] + $m;
            }
            $pdo->commit();
            http_response_code(201);
            echo json_encode([
                'id' => $occId, 'vehicle_id' => $vehicleId, 'trip_id' => $tripId,
                'description' => $description, 'status' => 'OPEN', 'media' => $mediaOut,
            ]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            self::cleanup($uploadsDir, $storedFiles);
            http_response_code(500); echo json_encode(['error' => 'Falha ao registrar ocorrência']);
        }
    }

    public static function resolve(string $id, array $b = []): void {
        $u = Auth::requireRole('ADMIN', 'REVIEWER');
        $notes = trim((string)($b['notes'] ?? ''));
        if (!Validate::text($notes, 3, 1000)) {
            http_response_code(422); echo json_encode(['error' => 'Informe as observações da resolução (obrigatório, 3 a 1000 caracteres)']); return;
        }
        $pdo = Database::pdo();
        $st = $pdo->prepare('SELECT id, status FROM occurrences WHERE id = ?');
        $st->execute([$id]);
        $occ = $st->fetch();
        if (!$occ) { http_response_code(404); echo json_encode(['error' => 'Ocorrência não encontrada']); return; }
        if ($occ['status'] === 'OPEN') {
            $pdo->prepare("UPDATE occurrences SET status = 'RESOLVED', resolved_by_id = ?, resolved_at = NOW(), resolution_notes = ? WHERE id = ?")
                ->execute([$u['sub'], $notes, $id]);
        }
        echo json_encode(['id' => $id, 'status' => 'RESOLVED', 'resolution_notes' => $notes]);
    }

    private static function normalizeFiles(mixed $raw): array {
        if (!is_array($raw) || !isset($raw['name'])) return [];
        if (is_array($raw['name'])) {
            $out = [];
            $count = count($raw['name']);
            for ($i = 0; $i < $count; $i++) {
                $out[] = [
                    'name'     => (string)($raw['name'][$i] ?? ''),
                    'type'     => (string)($raw['type'][$i] ?? ''),
                    'tmp_name' => (string)($raw['tmp_name'][$i] ?? ''),
                    'error'    => (int)($raw['error'][$i] ?? UPLOAD_ERR_NO_FILE),
                    'size'     => (int)($raw['size'][$i] ?? 0),
                ];
            }
            return $out;
        }
        return [[
            'name'     => (string)($raw['name'] ?? ''),
            'type'     => (string)($raw['type'] ?? ''),
            'tmp_name' => (string)($raw['tmp_name'] ?? ''),
            'error'    => (int)($raw['error'] ?? UPLOAD_ERR_NO_FILE),
            'size'     => (int)($raw['size'] ?? 0),
        ]];
    }

    private static function cleanup(string $dir, array $stored): void {
        foreach ($stored as $name) {
            $path = $dir . '/' . $name;
            if (is_file($path)) @unlink($path);
        }
    }
}

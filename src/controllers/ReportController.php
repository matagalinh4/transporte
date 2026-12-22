<?php
class ReportController {

    // monta filtro de período para WHERE (col >= from / col <= to)
    private static function whereRange(array $q, string $col): array {
        $w = []; $p = [];
        if (!empty($q['from'])) { $w[] = "$col >= ?"; $p[] = $q['from'] . ' 00:00:00'; }
        if (!empty($q['to']))   { $w[] = "$col <= ?"; $p[] = $q['to'] . ' 23:59:59'; }
        $sql = $w ? (' WHERE ' . implode(' AND ', $w)) : '';
        return [$sql, $p];
    }
    // mesmo filtro, mas como fragmento "AND ..." para usar em ON de LEFT JOIN
    private static function andRange(array $q, string $col): array {
        $w = []; $p = [];
        if (!empty($q['from'])) { $w[] = "$col >= ?"; $p[] = $q['from'] . ' 00:00:00'; }
        if (!empty($q['to']))   { $w[] = "$col <= ?"; $p[] = $q['to'] . ' 23:59:59'; }
        $sql = $w ? (' AND ' . implode(' AND ', $w)) : '';
        return [$sql, $p];
    }

    public static function run(string $type, array $q): void {
        Auth::requireRole('ADMIN');
        $pdo = Database::pdo();
        switch ($type) {
            case 'summary':        self::summary($pdo, $q); break;
            case 'by-driver':      self::byDriver($pdo, $q); break;
            case 'driver-ranking': self::driverRanking($pdo, $q); break;
            case 'driver-hours':   self::driverHours($pdo, $q); break;
            case 'fines':          self::fines($pdo, $q); break;
            case 'by-vehicle':     self::byVehicle($pdo, $q); break;
            case 'by-hour':        self::byHour($pdo, $q); break;
            case 'by-day':         self::byDay($pdo, $q); break;
            case 'by-week':        self::byWeek($pdo, $q); break;
            case 'by-month':       self::byMonth($pdo, $q); break;
            case 'revisions':      self::revisions($pdo, $q); break;
            case 'driver-vehicle': self::driverVehicle($pdo, $q); break;
            case 'driver-detail':   self::driverDetail($pdo, $q); break;
            case 'vehicle-detail':  self::vehicleDetail($pdo, $q); break;
            case 'reviewer-detail': self::reviewerDetail($pdo, $q); break;
            default:
                http_response_code(404);
                echo json_encode(['error' => 'Relatório desconhecido']);
        }
    }

    private static function summary(PDO $pdo, array $q): void {
        [$w, $p] = self::whereRange($q, 'started_at');
        $st = $pdo->prepare(
            "SELECT COUNT(*) total_trips,
                    SUM(status='COMPLETED') completed,
                    SUM(status='ACTIVE') active,
                    SUM(status='ABORTED') aborted,
                    COALESCE(SUM(CASE WHEN status='COMPLETED' THEN end_odometer-start_odometer END),0) total_km,
                    COALESCE(SUM(CASE WHEN status='COMPLETED' THEN TIMESTAMPDIFF(MINUTE,started_at,ended_at) END),0) total_min
               FROM trips" . $w);
        $st->execute($p);
        $trips = $st->fetch();

        $vs = $pdo->query("SELECT status, COUNT(*) c FROM vehicles GROUP BY status")->fetchAll();
        $byStatus = [];
        foreach ($vs as $r) $byStatus[$r['status']] = (int)$r['c'];

        $drivers = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE role='DRIVER' AND status='ACTIVE'")->fetchColumn();
        $reviewers = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE role='REVIEWER' AND status='ACTIVE'")->fetchColumn();

        [$wi, $pi] = self::whereRange($q, 'created_at');
        $insp = ['total' => 0, 'approved' => 0];
        try {
            $si = $pdo->prepare("SELECT COUNT(*) total, COALESCE(SUM(approved=1),0) approved FROM inspections" . $wi);
            $si->execute($pi);
            $insp = $si->fetch();
        } catch (Throwable $e) {}
        $openMaint = 0;
        try { $openMaint = (int)$pdo->query("SELECT COUNT(*) FROM maintenance_orders WHERE is_open=1")->fetchColumn(); } catch (Throwable $e) {}

        echo json_encode(['type' => 'summary', 'trips' => $trips, 'vehiclesByStatus' => $byStatus,
            'activeDrivers' => $drivers, 'activeReviewers' => $reviewers,
            'inspections' => $insp, 'openMaintenance' => $openMaint]);
    }

    private static function byDriver(PDO $pdo, array $q): void {
        [$and, $p] = self::andRange($q, 't.started_at');
        $sql = "SELECT u.id, u.name,
                       COUNT(t.id) trips,
                       COALESCE(SUM(CASE WHEN t.status='COMPLETED' THEN t.end_odometer-t.start_odometer END),0) km,
                       COALESCE(SUM(CASE WHEN t.status='COMPLETED' THEN COALESCE(t.route_distance_km,0) END),0) route_km,
                       COALESCE(SUM(CASE WHEN t.status='COMPLETED' THEN TIMESTAMPDIFF(MINUTE,t.started_at,t.ended_at) END),0) minutes,
                       MAX(t.started_at) last_trip
                  FROM users u
                  LEFT JOIN trips t ON t.driver_id = u.id" . $and . "
                 WHERE u.role='DRIVER'
                 GROUP BY u.id, u.name
                 ORDER BY trips DESC, km DESC";
        $st = $pdo->prepare($sql); $st->execute($p);
        echo json_encode(['type' => 'by-driver', 'rows' => $st->fetchAll()]);
    }

    /** Ranking de motoristas por quilometragem (maior km rodados no período). */
    private static function driverRanking(PDO $pdo, array $q): void {
        [$and, $p] = self::andRange($q, 't.started_at');
        $sql = "SELECT u.id, u.name,
                       COUNT(t.id) trips,
                       COALESCE(SUM(CASE WHEN t.status='COMPLETED' THEN t.end_odometer-t.start_odometer END),0) km,
                       COALESCE(SUM(CASE WHEN t.status='COMPLETED' THEN COALESCE(t.route_distance_km,0) END),0) route_km,
                       COALESCE(SUM(CASE WHEN t.status='COMPLETED' THEN TIMESTAMPDIFF(MINUTE,t.started_at,t.ended_at) END),0) minutes,
                       MAX(t.started_at) last_trip
                  FROM users u
                  LEFT JOIN trips t ON t.driver_id = u.id" . $and . "
                 WHERE u.role='DRIVER'
                 GROUP BY u.id, u.name
                HAVING trips > 0
                 ORDER BY km DESC, route_km DESC, trips DESC, u.name, u.id";
        $st = $pdo->prepare($sql);
        $st->execute($p);
        $rows = $st->fetchAll();
        $tot = ['drivers' => count($rows), 'trips' => 0, 'km' => 0.0, 'route_km' => 0.0, 'minutes' => 0];
        foreach ($rows as &$r) {
            $trips = (int)$r['trips'];
            $r['avg_km'] = $trips > 0 ? round(((float)$r['km']) / $trips, 1) : 0;
            $tot['trips'] += $trips;
            $tot['km'] += (float)$r['km'];
            $tot['route_km'] += (float)$r['route_km'];
            $tot['minutes'] += (int)$r['minutes'];
        }
        unset($r);
        echo json_encode(['type' => 'driver-ranking', 'rows' => $rows, 'totals' => $tot]);
    }

    /** Relatório de motoristas por horário: viagens com horário de saída/retorno e distâncias. */
    private static function driverHours(PDO $pdo, array $q): void {
        [$w, $p] = self::whereRange($q, 't.started_at');
        $sql = "SELECT t.id, u.name AS driver, DATE(t.started_at) AS trip_date,
                       COALESCE(TIME_FORMAT(t.departure_time, '%H:%i'), TIME_FORMAT(t.started_at, '%H:%i')) AS departure_time,
                       CASE WHEN t.return_time IS NOT NULL THEN TIME_FORMAT(t.return_time, '%H:%i')
                            WHEN t.ended_at IS NOT NULL THEN TIME_FORMAT(t.ended_at, '%H:%i') END AS return_time,
                       v.plate, v.model, t.status,
                       CASE WHEN t.status='COMPLETED' THEN t.end_odometer-t.start_odometer END AS km,
                       t.route_distance_km,
                       CASE WHEN t.status='COMPLETED' THEN TIMESTAMPDIFF(MINUTE,t.started_at,t.ended_at) END AS minutes
                  FROM trips t
                  JOIN users u ON u.id = t.driver_id
                  JOIN vehicles v ON v.id = t.vehicle_id" . $w . "
                 ORDER BY u.name ASC, t.started_at DESC
                 LIMIT 300";
        $st = $pdo->prepare($sql);
        $st->execute($p);
        $rows = $st->fetchAll();
        $byHourMap = array_fill(0, 24, 0);
        $tot = ['trips' => count($rows), 'km' => 0.0, 'route_km' => 0.0, 'minutes' => 0];
        foreach ($rows as $r) {
            $h = (int)substr((string)$r['departure_time'], 0, 2);
            if ($h >= 0 && $h < 24) $byHourMap[$h]++;
            $tot['km'] += (float)($r['km'] ?? 0);
            $tot['route_km'] += (float)($r['route_distance_km'] ?? 0);
            $tot['minutes'] += (int)($r['minutes'] ?? 0);
        }
        $byHour = [];
        for ($h = 0; $h < 24; $h++) $byHour[] = ['hour' => sprintf('%02d:00', $h), 'trips' => $byHourMap[$h]];
        echo json_encode(['type' => 'driver-hours', 'rows' => $rows, 'byHour' => $byHour, 'totals' => $tot]);
    }

    /** Relatório de multas com busca por período (from/to) e situação de ciência (status). */
    private static function fines(PDO $pdo, array $q): void {
        $conds = [];
        $params = [];
        if (!empty($q['from'])) { $conds[] = 'f.fine_date >= ?'; $params[] = $q['from'] . ' 00:00:00'; }
        if (!empty($q['to']))   { $conds[] = 'f.fine_date <= ?'; $params[] = $q['to'] . ' 23:59:59'; }
        $status = (string)($q['status'] ?? '');
        if ($status === 'pending') $conds[] = 'f.acknowledged_at IS NULL';
        elseif ($status === 'acknowledged') $conds[] = 'f.acknowledged_at IS NOT NULL';

        $sql = "SELECT f.id, f.description, f.location, f.fine_date, f.amount, f.acknowledged_at, f.created_at,
                       u.name AS driver, v.plate, v.model, cu.name AS created_by
                  FROM fines f
                  JOIN users u ON u.id = f.driver_id
                  LEFT JOIN vehicles v ON v.id = f.vehicle_id
                  LEFT JOIN users cu ON cu.id = f.created_by_id"
             . ($conds ? ' WHERE ' . implode(' AND ', $conds) : '')
             . " ORDER BY f.fine_date DESC, f.created_at DESC LIMIT 500";
        $st = $pdo->prepare($sql);
        $st->execute($params);
        $rows = $st->fetchAll();

        $totals = ['count' => count($rows), 'amount' => 0.0, 'pending' => 0, 'acknowledged' => 0];
        $driverSet = [];
        $byDriverMap = [];
        foreach ($rows as $r) {
            $amt = $r['amount'] !== null ? (float)$r['amount'] : 0.0;
            $totals['amount'] += $amt;
            if ($r['acknowledged_at'] === null) $totals['pending']++; else $totals['acknowledged']++;
            $d = (string)$r['driver'];
            $driverSet[$d] = true;
            if (!isset($byDriverMap[$d])) $byDriverMap[$d] = ['driver' => $d, 'count' => 0, 'amount' => 0.0];
            $byDriverMap[$d]['count']++;
            $byDriverMap[$d]['amount'] += $amt;
        }
        $totals['drivers'] = count($driverSet);
        $byDriver = array_values($byDriverMap);
        usort($byDriver, fn($a, $b) => ($b['count'] <=> $a['count']) ?: ($b['amount'] <=> $a['amount']) ?: strcmp($a['driver'], $b['driver']));

        echo json_encode(['type' => 'fines', 'rows' => $rows, 'totals' => $totals, 'byDriver' => $byDriver]);
    }

    private static function byVehicle(PDO $pdo, array $q): void {
        [$and, $p] = self::andRange($q, 't.started_at');
        $sql = "SELECT v.id, v.plate, v.brand, v.model, v.status, v.current_odometer,
                       COUNT(t.id) trips,
                       COALESCE(SUM(CASE WHEN t.status='COMPLETED' THEN t.end_odometer-t.start_odometer END),0) km,
                       COALESCE(SUM(CASE WHEN t.status='COMPLETED' THEN TIMESTAMPDIFF(MINUTE,t.started_at,t.ended_at) END),0) minutes,
                       (SELECT COUNT(*) FROM maintenance_orders m WHERE m.vehicle_id=v.id) maint_total
                  FROM vehicles v
                  LEFT JOIN trips t ON t.vehicle_id = v.id" . $and . "
                 GROUP BY v.id, v.plate, v.brand, v.model, v.status, v.current_odometer
                 ORDER BY trips DESC, km DESC";
        $st = $pdo->prepare($sql); $st->execute($p);
        echo json_encode(['type' => 'by-vehicle', 'rows' => $st->fetchAll()]);
    }

    private static function byHour(PDO $pdo, array $q): void {
        [$w, $p] = self::whereRange($q, 'started_at');
        $st = $pdo->prepare("SELECT HOUR(started_at) h, COUNT(*) trips FROM trips" . $w . " GROUP BY h");
        $st->execute($p);
        $map = []; foreach ($st->fetchAll() as $r) $map[(int)$r['h']] = (int)$r['trips'];
        $rows = [];
        for ($h = 0; $h < 24; $h++) $rows[] = ['hour' => sprintf('%02d:00', $h), 'trips' => $map[$h] ?? 0];
        echo json_encode(['type' => 'by-hour', 'rows' => $rows]);
    }

    private static function byDay(PDO $pdo, array $q): void {
        [$w, $p] = self::whereRange($q, 'started_at');
        $st = $pdo->prepare(
            "SELECT DATE(started_at) d, COUNT(*) trips,
                    COALESCE(SUM(CASE WHEN status='COMPLETED' THEN end_odometer-start_odometer END),0) km
               FROM trips" . $w . " GROUP BY d ORDER BY d DESC LIMIT 60");
        $st->execute($p);
        echo json_encode(['type' => 'by-day', 'rows' => $st->fetchAll()]);
    }

    private static function byWeek(PDO $pdo, array $q): void {
        [$w, $p] = self::whereRange($q, 'started_at');
        $st = $pdo->prepare(
            "SELECT DATE_FORMAT(started_at,'%x-S%v') wk, MIN(DATE(started_at)) ini, MAX(DATE(started_at)) fim,
                    COUNT(*) trips,
                    COALESCE(SUM(CASE WHEN status='COMPLETED' THEN end_odometer-start_odometer END),0) km
               FROM trips" . $w . " GROUP BY wk ORDER BY wk DESC LIMIT 26");
        $st->execute($p);
        echo json_encode(['type' => 'by-week', 'rows' => $st->fetchAll()]);
    }

    private static function byMonth(PDO $pdo, array $q): void {
        [$w, $p] = self::whereRange($q, 'started_at');
        $st = $pdo->prepare(
            "SELECT DATE_FORMAT(started_at,'%Y-%m') ym, COUNT(*) trips,
                    COALESCE(SUM(CASE WHEN status='COMPLETED' THEN end_odometer-start_odometer END),0) km
               FROM trips" . $w . " GROUP BY ym ORDER BY ym DESC LIMIT 24");
        $st->execute($p);
        echo json_encode(['type' => 'by-month', 'rows' => $st->fetchAll()]);
    }

    private static function revisions(PDO $pdo, array $q): void {
        [$wi, $pi] = self::whereRange($q, 'i.created_at');
        $byReviewer = [];
        try {
            $st = $pdo->prepare(
                "SELECT u.name reviewer, COUNT(i.id) total,
                        COALESCE(SUM(i.approved=1),0) approved,
                        COALESCE(SUM(i.approved=0),0) reproved,
                        MAX(i.created_at) last_at
                   FROM inspections i JOIN users u ON u.id=i.reviewer_id" . $wi . "
                  GROUP BY u.id, u.name ORDER BY total DESC");
            $st->execute($pi);
            $byReviewer = $st->fetchAll();
        } catch (Throwable $e) {}

        [$wm, $pm] = self::whereRange($q, 'created_at');
        $maint = ['total' => 0, 'open' => 0, 'closed' => 0];
        try {
            $sm = $pdo->prepare("SELECT COUNT(*) total, COALESCE(SUM(is_open=1),0) open, COALESCE(SUM(is_open=0),0) closed FROM maintenance_orders" . $wm);
            $sm->execute($pm);
            $maint = $sm->fetch();
        } catch (Throwable $e) {}

        echo json_encode(['type' => 'revisions', 'byReviewer' => $byReviewer, 'maintenance' => $maint]);
    }

    private static function driverVehicle(PDO $pdo, array $q): void {
        [$w, $p] = self::whereRange($q, 't.started_at');
        $sql = "SELECT u.name driver, v.plate, v.model,
                       COUNT(*) trips,
                       COALESCE(SUM(CASE WHEN t.status='COMPLETED' THEN t.end_odometer-t.start_odometer END),0) km
                  FROM trips t
                  JOIN users u ON u.id = t.driver_id
                  JOIN vehicles v ON v.id = t.vehicle_id" . $w . "
                 GROUP BY u.id, v.id, u.name, v.plate, v.model
                 ORDER BY trips DESC, km DESC LIMIT 200";
        $st = $pdo->prepare($sql); $st->execute($p);
        echo json_encode(['type' => 'driver-vehicle', 'rows' => $st->fetchAll()]);
    }

    private static function driverDetail(PDO $pdo, array $q): void {
        $id = (string)($q['id'] ?? '');
        if ($id === '') { http_response_code(422); echo json_encode(['error' => 'id obrigatório']); return; }
        $u = $pdo->prepare("SELECT id,name,email,phone,license_number,status FROM users WHERE id=? AND role='DRIVER'");
        $u->execute([$id]); $driver = $u->fetch();
        if (!$driver) { http_response_code(404); echo json_encode(['error' => 'Motorista não encontrado']); return; }
        [$and, $p] = self::andRange($q, 't.started_at');
        $st = $pdo->prepare(
            "SELECT t.id, v.plate, v.model, t.status, t.started_at, t.ended_at, t.start_odometer, t.end_odometer,
                    t.route_distance_km,
                    COALESCE(TIME_FORMAT(t.departure_time, '%H:%i'), TIME_FORMAT(t.started_at, '%H:%i')) AS departure_time,
                    CASE WHEN t.return_time IS NOT NULL THEN TIME_FORMAT(t.return_time, '%H:%i')
                         WHEN t.ended_at IS NOT NULL THEN TIME_FORMAT(t.ended_at, '%H:%i') END AS return_time,
                    CASE WHEN t.status='COMPLETED' THEN t.end_odometer-t.start_odometer END km,
                    CASE WHEN t.status='COMPLETED' THEN TIMESTAMPDIFF(MINUTE,t.started_at,t.ended_at) END minutes
               FROM trips t JOIN vehicles v ON v.id=t.vehicle_id
              WHERE t.driver_id=?" . $and . " ORDER BY t.started_at DESC LIMIT 200");
        $st->execute(array_merge([$id], $p));
        $trips = $st->fetchAll();
        $tot = ['trips' => 0, 'completed' => 0, 'km' => 0, 'route_km' => 0, 'minutes' => 0];
        foreach ($trips as $t) {
            $tot['trips']++;
            if ($t['status'] === 'COMPLETED') {
                $tot['completed']++;
                $tot['km'] += (int)$t['km'];
                $tot['route_km'] += (float)($t['route_distance_km'] ?? 0);
                $tot['minutes'] += (int)$t['minutes'];
            }
        }
        echo json_encode(['type' => 'driver-detail', 'driver' => $driver, 'trips' => $trips, 'totals' => $tot]);
    }

    private static function vehicleDetail(PDO $pdo, array $q): void {
        $id = (string)($q['id'] ?? '');
        if ($id === '') { http_response_code(422); echo json_encode(['error' => 'id obrigatório']); return; }
        $v = $pdo->prepare("SELECT id,plate,brand,model,year,status,current_odometer,last_revision_odometer FROM vehicles WHERE id=?");
        $v->execute([$id]); $vehicle = $v->fetch();
        if (!$vehicle) { http_response_code(404); echo json_encode(['error' => 'Veículo não encontrado']); return; }
        [$and, $p] = self::andRange($q, 't.started_at');
        $st = $pdo->prepare(
            "SELECT t.id, u.name driver, t.status, t.started_at, t.ended_at,
                    CASE WHEN t.status='COMPLETED' THEN t.end_odometer-t.start_odometer END km,
                    CASE WHEN t.status='COMPLETED' THEN TIMESTAMPDIFF(MINUTE,t.started_at,t.ended_at) END minutes
               FROM trips t JOIN users u ON u.id=t.driver_id
              WHERE t.vehicle_id=?" . $and . " ORDER BY t.started_at DESC LIMIT 200");
        $st->execute(array_merge([$id], $p));
        $trips = $st->fetchAll();
        $tot = ['trips' => 0, 'completed' => 0, 'km' => 0, 'minutes' => 0];
        foreach ($trips as $t) { $tot['trips']++; if ($t['status'] === 'COMPLETED') { $tot['completed']++; $tot['km'] += (int)$t['km']; $tot['minutes'] += (int)$t['minutes']; } }

        $inspections = []; $maintenance = [];
        [$andi, $pi] = self::andRange($q, 'i.created_at');
        try {
            $si = $pdo->prepare("SELECT i.id, u.name reviewer, i.approved, i.created_at
                                   FROM inspections i JOIN users u ON u.id=i.reviewer_id
                                  WHERE i.vehicle_id=?" . $andi . " ORDER BY i.created_at DESC LIMIT 100");
            $si->execute(array_merge([$id], $pi));
            $inspections = $si->fetchAll();
        } catch (Throwable $e) {}
        [$andm, $pm] = self::andRange($q, 'created_at');
        try {
            $sm = $pdo->prepare("SELECT id, reason, is_open, created_at, closed_at FROM maintenance_orders
                                  WHERE vehicle_id=?" . $andm . " ORDER BY created_at DESC LIMIT 100");
            $sm->execute(array_merge([$id], $pm));
            $maintenance = $sm->fetchAll();
        } catch (Throwable $e) {}

        echo json_encode(['type' => 'vehicle-detail', 'vehicle' => $vehicle, 'trips' => $trips,
            'totals' => $tot, 'inspections' => $inspections, 'maintenance' => $maintenance]);
    }

    private static function reviewerDetail(PDO $pdo, array $q): void {
        $id = (string)($q['id'] ?? '');
        if ($id === '') { http_response_code(422); echo json_encode(['error' => 'id obrigatório']); return; }
        $u = $pdo->prepare("SELECT id,name,email,status FROM users WHERE id=? AND role='REVIEWER'");
        $u->execute([$id]); $reviewer = $u->fetch();
        if (!$reviewer) { http_response_code(404); echo json_encode(['error' => 'Revisor não encontrado']); return; }
        $inspections = []; $tot = ['total' => 0, 'approved' => 0, 'reproved' => 0];
        [$and, $p] = self::andRange($q, 'i.created_at');
        try {
            $st = $pdo->prepare(
                "SELECT i.id, v.plate, v.model, i.approved, i.notes, i.created_at
                   FROM inspections i JOIN vehicles v ON v.id=i.vehicle_id
                  WHERE i.reviewer_id=?" . $and . " ORDER BY i.created_at DESC LIMIT 200");
            $st->execute(array_merge([$id], $p));
            $inspections = $st->fetchAll();
            foreach ($inspections as $i) { $tot['total']++; if ((int)$i['approved'] === 1) $tot['approved']++; else $tot['reproved']++; }
        } catch (Throwable $e) {}
        echo json_encode(['type' => 'reviewer-detail', 'reviewer' => $reviewer, 'inspections' => $inspections, 'totals' => $tot]);
    }
}

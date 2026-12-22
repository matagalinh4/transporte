<?php
/**
 * Panorama em tempo real: motoristas em movimento, com o carro parado,
 * motoristas sem carro e carros sem motorista.
 */
class DashboardController {
    public static function overview(): void {
        Auth::requireRole('ADMIN', 'REVIEWER');
        $pdo = Database::pdo();

        $trips = $pdo->query(
            "SELECT t.id AS trip_id, t.driver_id, t.vehicle_id, t.started_at,
                    u.name AS driver_name, u.phone AS driver_phone,
                    v.plate, v.brand, v.model,
                    (SELECT r.title FROM routes r WHERE r.trip_id = t.id ORDER BY r.created_at DESC LIMIT 1) AS route_title
               FROM trips t
               JOIN users u ON u.id = t.driver_id
               JOIN vehicles v ON v.id = t.vehicle_id
              WHERE t.status = 'ACTIVE'
              ORDER BY u.name"
        )->fetchAll();

        $locs = [];
        try {
            $rows = $pdo->query(
                "SELECT vehicle_id, lat, lng, speed, recorded_at FROM (
                    SELECT vl.vehicle_id, vl.lat, vl.lng, vl.speed, vl.recorded_at,
                           ROW_NUMBER() OVER (PARTITION BY vl.vehicle_id ORDER BY vl.recorded_at DESC, vl.id DESC) AS rn
                      FROM vehicle_locations vl
                 ) ranked WHERE rn <= 2 ORDER BY vehicle_id, rn"
            )->fetchAll();
            foreach ($rows as $r) { $locs[$r['vehicle_id']][] = $r; }
        } catch (Throwable $e) { /* sem localizações ainda */ }

        $now = time();
        $moving = [];
        $stopped = [];
        foreach ($trips as $t) {
            $ls = $locs[$t['vehicle_id']] ?? [];
            $last = $ls[0] ?? null;
            $prev = $ls[1] ?? null;
            $isMoving = false;
            $lastTs = $last ? strtotime((string)$last['recorded_at']) : 0;
            $fresh = $last && ($now - $lastTs) <= 300; // sinal dos últimos 5 minutos
            if ($fresh) {
                if ($last['speed'] !== null) {
                    $isMoving = (float)$last['speed'] >= 3.0;
                } elseif ($prev) {
                    $dt = $lastTs - strtotime((string)$prev['recorded_at']);
                    if ($dt > 0 && $dt <= 900) {
                        $dist = self::haversine((float)$prev['lat'], (float)$prev['lng'], (float)$last['lat'], (float)$last['lng']);
                        $isMoving = ($dist / $dt) >= 1.0; // ~3,6 km/h
                    }
                }
            }
            $item = [
                'driver_id'       => $t['driver_id'],
                'driver_name'     => $t['driver_name'],
                'vehicle_id'      => $t['vehicle_id'],
                'plate'           => $t['plate'],
                'brand'           => $t['brand'],
                'model'           => $t['model'],
                'route_title'     => $t['route_title'],
                'started_at'      => $t['started_at'],
                'lat'             => $last['lat'] ?? null,
                'lng'             => $last['lng'] ?? null,
                'speed'           => $last['speed'] !== null ? (float)$last['speed'] : null,
                'last_location_at'=> $last['recorded_at'] ?? null,
                'has_signal'      => $fresh,
            ];
            if ($isMoving) $moving[] = $item; else $stopped[] = $item;
        }

        $activeDrivers = $pdo->query(
            "SELECT u.id, u.name, u.phone, u.license_expiry, u.activity_status, u.assigned_vehicle_id,
                    av.plate AS assigned_plate, av.brand AS assigned_brand, av.model AS assigned_model
               FROM users u
               LEFT JOIN vehicles av ON av.id = u.assigned_vehicle_id
              WHERE u.role = 'DRIVER' AND u.status = 'ACTIVE' AND u.activity_status = 'ATIVO'
              ORDER BY u.name"
        )->fetchAll();
        $busy = [];
        foreach ($trips as $t) $busy[$t['driver_id']] = true;
        $withoutVehicle = [];
        $linkedOnly = 0;
        foreach ($activeDrivers as $d) {
            if (isset($busy[$d['id']])) continue;
            if (!empty($d['assigned_vehicle_id'])) {
                // Motorista vinculado a um veículo sem rota ativa: está com o carro parado.
                $ls = $locs[$d['assigned_vehicle_id']] ?? [];
                $last = $ls[0] ?? null;
                $stopped[] = [
                    'driver_id'       => $d['id'],
                    'driver_name'     => $d['name'],
                    'vehicle_id'      => $d['assigned_vehicle_id'],
                    'plate'           => $d['assigned_plate'],
                    'brand'           => $d['assigned_brand'],
                    'model'           => $d['assigned_model'],
                    'route_title'     => null,
                    'started_at'      => null,
                    'lat'             => $last['lat'] ?? null,
                    'lng'             => $last['lng'] ?? null,
                    'speed'           => $last['speed'] !== null ? (float)$last['speed'] : null,
                    'last_location_at'=> $last['recorded_at'] ?? null,
                    'has_signal'      => $last ? ((time() - strtotime((string)$last['recorded_at'])) <= 300) : false,
                    'linked_only'     => true,
                ];
                $linkedOnly++;
            } else {
                $withoutVehicle[] = $d;
            }
        }

        $vehiclesWithoutDriver = $pdo->query(
            "SELECT v.id, v.plate, v.brand, v.model, v.year, v.current_odometer
               FROM vehicles v
              WHERE v.status = 'AVAILABLE'
                AND NOT EXISTS (SELECT 1 FROM users u WHERE u.assigned_vehicle_id = v.id)
              ORDER BY v.plate"
        )->fetchAll();

        echo json_encode([
            'generated_at' => date('Y-m-d H:i:s'),
            'counts' => [
                'with_vehicle'            => count($trips) + $linkedOnly,
                'moving'                  => count($moving),
                'stopped_with_vehicle'    => count($stopped),
                'without_vehicle'         => count($withoutVehicle),
                'vehicles_without_driver' => count($vehiclesWithoutDriver),
                'active_drivers'          => count($activeDrivers),
            ],
            'moving'                 => $moving,
            'stopped_with_vehicle'   => $stopped,
            'without_vehicle'        => $withoutVehicle,
            'vehicles_without_driver'=> $vehiclesWithoutDriver,
        ]);
    }

    private static function haversine(float $lat1, float $lng1, float $lat2, float $lng2): float {
        $r = 6371000.0;
        $dLat = deg2rad($lat2 - $lat1);
        $dLng = deg2rad($lng2 - $lng1);
        $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;
        return 2 * $r * asin(min(1.0, sqrt($a)));
    }
}

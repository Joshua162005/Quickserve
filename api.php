<?php
include_once 'db.php';

$action = isset($_GET['action']) ? $_GET['action'] : '';

switch($action) {
    case 'login':
        $data = json_decode(file_get_contents("php://input"));
        $stmt = $conn->prepare("SELECT id, username, password FROM users WHERE username = ?");
        $stmt->execute([$data->username]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($user && $data->password === $user['password']) { // In production, use password_verify
            echo json_encode(["status" => "success", "user" => ["id" => $user['id'], "username" => $user['username']]]);
        } else {
            echo json_encode(["status" => "error", "message" => "Invalid credentials"]);
        }
        break;

    case 'get_products':
        $stmt = $conn->query("SELECT * FROM products");
        $products = $stmt->fetchAll(PDO::FETCH_ASSOC);
        echo json_encode($products);
        break;

    case 'sync_transactions':
        $data = json_decode(file_get_contents("php://input"));
        if (!is_array($data)) $data = [$data];
        
        $count = 0;
        foreach ($data as $t) {
            $stmt = $conn->prepare("INSERT INTO transactions (user_id, transaction_code, total, method, items, created_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, 'online')");
            $userId = isset($t->user_id) ? $t->user_id : null;
            $itemsJson = json_encode($t->items);
            if ($stmt->execute([$userId, $t->transaction_code, $t->total, $t->method, $itemsJson, $t->date])) {
                $count++;
            }
        }
        echo json_encode(["status" => "success", "synced" => $count]);
        break;

    case 'get_transactions':
        $stmt = $conn->query("SELECT * FROM transactions ORDER BY created_at DESC");
        $transactions = $stmt->fetchAll(PDO::FETCH_ASSOC);
        // Decode items JSON
        foreach ($transactions as &$t) {
            $t['items'] = json_decode($t['items']);
        }
        echo json_encode($transactions);
        break;

    case 'get_ai_insights':
        $stmt = $conn->query("SELECT * FROM transactions");
        $transactions = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        $itemStats = [];
        $hourlyStats = array_fill(0, 24, ['orders' => 0, 'revenue' => 0]);
        $totalRevenue = 0;
        $totalItemsCount = 0;

        foreach ($transactions as $t) {
            $items = json_decode($t['items'], true);
            $total = (float)$t['total'];
            $totalRevenue += $total;

            $hour = 12; // default
            if (!empty($t['created_at'])) {
                $time = strtotime($t['created_at']);
                if ($time !== false) {
                    $hour = (int)date('G', $time);
                }
            }
            $hourlyStats[$hour]['orders']++;
            $hourlyStats[$hour]['revenue'] += $total;

            if (is_array($items)) {
                foreach ($items as $item) {
                    $name = isset($item['name']) ? $item['name'] : 'Unknown';
                    $qty = isset($item['quantity']) ? (int)$item['quantity'] : (isset($item['qty']) ? (int)$item['qty'] : 1);
                    $price = isset($item['price']) ? (float)$item['price'] : 0;
                    $itemTotal = $qty * $price;

                    if (!isset($itemStats[$name])) {
                        $itemStats[$name] = ['name' => $name, 'count' => 0, 'revenue' => 0];
                    }
                    $itemStats[$name]['count'] += $qty;
                    $itemStats[$name]['revenue'] += $itemTotal;
                    $totalItemsCount += $qty;
                }
            }
        }

        // Sort Best Sellers by total count & revenue
        usort($itemStats, function($a, $b) {
            if ($b['count'] == $a['count']) {
                return $b['revenue'] <=> $a['revenue'];
            }
            return $b['count'] <=> $a['count'];
        });

        // Calculate percentage share for best sellers
        foreach ($itemStats as &$stat) {
            $stat['share'] = $totalItemsCount > 0 ? round(($stat['count'] / $totalItemsCount) * 100, 1) : 0;
        }

        // Find Peak Hours
        $peakHours = [];
        for ($h = 0; $h < 24; $h++) {
            $label = date("g A", strtotime("$h:00"));
            $peakHours[] = [
                'hour' => $h,
                'label' => $label,
                'orders' => $hourlyStats[$h]['orders'],
                'revenue' => round($hourlyStats[$h]['revenue'], 2)
            ];
        }

        // Determine AI Recommendations
        $topSeller = !empty($itemStats) ? $itemStats[0]['name'] : 'Chicken';
        $topSellerShare = !empty($itemStats) ? $itemStats[0]['share'] : 35;
        
        $maxOrdersHour = 12;
        $maxOrdersCount = 0;
        foreach ($hourlyStats as $h => $data) {
            if ($data['orders'] > $maxOrdersCount) {
                $maxOrdersCount = $data['orders'];
                $maxOrdersHour = $h;
            }
        }
        $peakTimeLabel = date("g:00 A", strtotime("$maxOrdersHour:00")) . " - " . date("g:00 A", strtotime(($maxOrdersHour + 2) . ":00"));

        $aiRecommendation = [
            'top_seller' => $topSeller,
            'top_seller_share' => $topSellerShare,
            'peak_time_window' => $peakTimeLabel,
            'suggested_percentage' => 10,
            'insight_summary' => "$topSeller is your #1 best seller ($topSellerShare% of item volume). Peak order volume occurs around $peakTimeLabel. Applying a 10% dynamic percentage surge will maximize total revenue during high demand."
        ];

        echo json_encode([
            'status' => 'success',
            'best_sellers' => array_values($itemStats),
            'peak_hours' => $peakHours,
            'ai_recommendation' => $aiRecommendation,
            'total_revenue' => round($totalRevenue, 2),
            'total_orders' => count($transactions)
        ]);
        break;

    case 'apply_percentage_markup':
        $data = json_decode(file_get_contents("php://input"));
        $percentage = isset($data->percentage) ? (float)$data->percentage : 0;

        // Update price based on base_price * (1 + percentage / 100)
        $stmt = $conn->prepare("UPDATE products SET price = ROUND(base_price * (1 + ? / 100), 2)");
        $stmt->execute([$percentage]);

        // Return updated products
        $pStmt = $conn->query("SELECT * FROM products");
        $products = $pStmt->fetchAll(PDO::FETCH_ASSOC);

        echo json_encode([
            'status' => 'success',
            'percentage' => $percentage,
            'products' => $products,
            'message' => "Successfully applied $percentage% dynamic price adjustment to all products."
        ]);
        break;

    default:
        echo json_encode(["status" => "error", "message" => "Invalid action"]);
        break;
}
?>

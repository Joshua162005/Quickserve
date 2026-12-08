<?php
include_once 'db.php';

function utcTimestamp($value) {
    if (!$value) {
        return null;
    }

    $timestamp = strtotime($value . ' UTC');
    return $timestamp === false ? null : gmdate('c', $timestamp);
}

function customerOrderResponse($order) {
    $order['items'] = is_string($order['items']) ? json_decode($order['items'], true) : $order['items'];
    $order['total'] = (float)$order['total'];
    $order['created_at'] = utcTimestamp($order['created_at']);
    $order['confirmed_at'] = utcTimestamp($order['confirmed_at']);
    $order['estimated_ready_at'] = utcTimestamp($order['estimated_ready_at']);

    return $order;
}

// Ensure an admin account exists in the users table
try {
    $adminCheck = $conn->prepare("SELECT id FROM users WHERE username = ?");
    $adminCheck->execute(['Admin']);
    if (!$adminCheck->fetch()) {
        $hashedPassword = password_hash('123', PASSWORD_DEFAULT);
        $adminInsert = $conn->prepare("INSERT INTO users (username, password) VALUES (?, ?)");
        $adminInsert->execute(['Admin', $hashedPassword]);
    }
} catch (Exception $e) {
    // If the users table does not exist, ignore – admin fallback will still work
}


$action = isset($_GET['action']) ? $_GET['action'] : '';

switch($action) {
    case 'chat':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            http_response_code(405);
            header('Allow: POST');
            echo json_encode(["status" => "error", "message" => "Use POST to send a chat message."]);
            break;
        }

        $apiKey = getenv('OPENAI_API_KEY');
        if (!$apiKey) {
            error_log('QuickServe AI chat is unavailable because OPENAI_API_KEY is not present in the PHP process environment.');
            http_response_code(503);
            echo json_encode(["status" => "error", "message" => "Render is not passing OPENAI_API_KEY to this service yet. Confirm the exact variable name is set under this web service's Environment settings, then save and deploy the change."]);
            break;
        }

        $rawBody = file_get_contents("php://input");
        if (!is_string($rawBody) || strlen($rawBody) > 65536) {
            http_response_code(413);
            echo json_encode(["status" => "error", "message" => "That conversation is too long. Please start a new chat."]);
            break;
        }

        $data = json_decode($rawBody, true);
        $messages = isset($data['messages']) && is_array($data['messages']) ? $data['messages'] : [];
        $portal = isset($data['portal']) && $data['portal'] === 'admin' ? 'admin' : 'customer';

        if (!$messages || count($messages) > 12) {
            http_response_code(400);
            echo json_encode(["status" => "error", "message" => "Please send a message to start the conversation."]);
            break;
        }

        $conversation = [];
        foreach ($messages as $message) {
            if (!is_array($message)) {
                http_response_code(400);
                echo json_encode(["status" => "error", "message" => "The conversation contains an invalid message."]);
                break 2;
            }
            $role = isset($message['role']) ? $message['role'] : '';
            $content = isset($message['content']) && is_string($message['content']) ? trim($message['content']) : '';
            $characterCount = preg_match_all('/./us', $content, $characters);
            if (!in_array($role, ['user', 'assistant'], true) || $content === '' || $characterCount === false || $characterCount > 1000) {
                http_response_code(400);
                echo json_encode(["status" => "error", "message" => "Each message must be between 1 and 1,000 characters."]);
                break 2;
            }
            $conversation[] = ["role" => $role, "content" => $content];
        }

        if (end($conversation)['role'] !== 'user') {
            http_response_code(400);
            echo json_encode(["status" => "error", "message" => "Please send a new message to continue."]);
            break;
        }

        // A lightweight per-session limit helps prevent accidental rapid repeats.
        if (session_status() !== PHP_SESSION_ACTIVE) {
            session_start();
        }
        $now = time();
        $recentRequests = isset($_SESSION['qs_chat_requests']) && is_array($_SESSION['qs_chat_requests'])
            ? array_values(array_filter($_SESSION['qs_chat_requests'], function($timestamp) use ($now) { return $timestamp > $now - 60; }))
            : [];
        if (count($recentRequests) >= 10) {
            session_write_close();
            http_response_code(429);
            echo json_encode(["status" => "error", "message" => "You're sending messages a little quickly. Please wait a moment and try again."]);
            break;
        }
        $recentRequests[] = $now;
        $_SESSION['qs_chat_requests'] = $recentRequests;
        session_write_close();

        $menuItems = [];
        try {
            $menuQuery = $conn->query("SELECT name, price FROM products ORDER BY id");
            $menuItems = $menuQuery->fetchAll(PDO::FETCH_ASSOC);
        } catch (Exception $e) {
            // The assistant can still answer general questions if menu data is unavailable.
        }

        $menuContext = $menuItems
            ? json_encode($menuItems, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
            : 'Menu information is currently unavailable.';
        $instructions = "You are QuickServe's friendly AI chat assistant. Be warm, patient, conversational, and helpful. Answer general questions as well as questions related to business. Always respond in English. If a message is written in another language or you cannot understand it confidently, kindly ask the person to resend it in English. Keep answers clear and appropriately concise.\n\n" .
            "The person is using the " . $portal . " portal. QuickServe is a restaurant ordering and point-of-sale app. Customers can browse the menu and submit a table order; the customer ordering flow asks them to pay cash at the counter. Admins use the point-of-sale screen and dashboard. Current menu and prices (prices are in Philippine pesos): " . $menuContext . "\n\n" .
            "Use the supplied QuickServe details when they answer a question. Do not claim you can see live orders, transactions, private records, or the internet. If asked for business information that is not included here, say so clearly and suggest checking with staff or the administrator. You may still answer general knowledge questions from your knowledge.";

        $requestBody = json_encode([
            'model' => getenv('OPENAI_MODEL') ?: 'gpt-6-luna',
            'instructions' => $instructions,
            'input' => $conversation,
            'max_output_tokens' => 500,
            'store' => false
        ]);
        if ($requestBody === false) {
            http_response_code(500);
            echo json_encode(["status" => "error", "message" => "I couldn't prepare that message. Please try again."]);
            break;
        }

        $requestContext = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: application/json\r\nAuthorization: Bearer " . $apiKey . "\r\n",
                'content' => $requestBody,
                'timeout' => 40,
                'ignore_errors' => true
            ]
        ]);
        error_clear_last();
        $apiResponse = @file_get_contents('https://api.openai.com/v1/responses', false, $requestContext);
        $transportError = is_string($apiResponse) ? null : error_get_last();
        $statusLine = isset($http_response_header[0]) ? $http_response_header[0] : '';
        preg_match('/\s([0-9]{3})\s/', $statusLine, $statusMatches);
        $apiStatus = isset($statusMatches[1]) ? (int)$statusMatches[1] : 0;
        $responseData = is_string($apiResponse) ? json_decode($apiResponse, true) : null;

        if ($apiStatus < 200 || $apiStatus >= 300 || !is_array($responseData)) {
            $apiError = isset($responseData['error']) && is_array($responseData['error']) ? $responseData['error'] : [];
            $apiErrorCode = isset($apiError['code']) && is_string($apiError['code']) ? $apiError['code'] : '';
            $apiErrorType = isset($apiError['type']) && is_string($apiError['type']) ? $apiError['type'] : '';
            $requestId = '';
            foreach (isset($http_response_header) && is_array($http_response_header) ? $http_response_header : [] as $headerLine) {
                if (stripos($headerLine, 'x-request-id:') === 0) {
                    $requestId = trim(substr($headerLine, strlen('x-request-id:')));
                    break;
                }
            }
            $transportMessage = isset($transportError['message']) ? substr($transportError['message'], 0, 300) : '';
            error_log('QuickServe AI chat request failed. HTTP=' . $apiStatus . ' code=' . $apiErrorCode . ' type=' . $apiErrorType . ' request_id=' . $requestId . ' transport=' . $transportMessage);

            if ($apiStatus === 401) {
                $failureMessage = 'OpenAI rejected the API key. Check that OPENAI_API_KEY contains a valid OpenAI API key in this Render service, then deploy the change.';
            } elseif ($apiStatus === 403) {
                $failureMessage = 'The OpenAI project or API key does not have permission to use the configured model. Check the project and model access.';
            } elseif ($apiStatus === 404 || $apiErrorCode === 'model_not_found') {
                $failureMessage = 'OpenAI could not find or access the configured model. Check the OPENAI_MODEL setting and the model access for this project.';
            } elseif ($apiStatus === 429 && (
                in_array($apiErrorCode, ['insufficient_quota', 'billing_hard_limit_reached', 'credit_balance_exhausted'], true) ||
                in_array($apiErrorType, ['insufficient_quota', 'billing_error'], true)
            )) {
                $failureMessage = 'The OpenAI API project has no available quota. Check API billing, credit balance, and project usage limits.';
            } elseif ($apiStatus === 429) {
                $failureMessage = 'The OpenAI project is being rate limited. Wait a little and try again.';
            } elseif ($apiStatus === 0) {
                $failureMessage = 'The Render server could not connect to OpenAI. Please try again later; the administrator can check the Render service logs.';
            } elseif ($apiStatus >= 500) {
                $failureMessage = 'OpenAI is temporarily unavailable. Please try again in a moment.';
            } else {
                $failureMessage = 'OpenAI rejected the chat request (HTTP ' . $apiStatus . '). The administrator can check the Render service logs for details.';
            }

            http_response_code(502);
            echo json_encode(["status" => "error", "message" => $failureMessage]);
            break;
        }

        $reply = '';
        foreach (isset($responseData['output']) && is_array($responseData['output']) ? $responseData['output'] : [] as $outputItem) {
            if (!isset($outputItem['content']) || !is_array($outputItem['content'])) {
                continue;
            }
            foreach ($outputItem['content'] as $contentItem) {
                if (isset($contentItem['type'], $contentItem['text']) && $contentItem['type'] === 'output_text') {
                    $reply .= $contentItem['text'];
                } elseif (isset($contentItem['type'], $contentItem['refusal']) && $contentItem['type'] === 'refusal') {
                    $reply .= $contentItem['refusal'];
                }
            }
        }

        if (trim($reply) === '') {
            $responseStatus = isset($responseData['status']) ? $responseData['status'] : 'unknown';
            $responseErrorCode = isset($responseData['error']['code']) ? $responseData['error']['code'] : '';
            error_log('QuickServe AI chat returned no text. status=' . $responseStatus . ' code=' . $responseErrorCode);
            http_response_code(502);
            echo json_encode(["status" => "error", "message" => "OpenAI returned no text for this message. The administrator can check the Render service logs for details."]);
            break;
        }

        echo json_encode(["status" => "success", "reply" => trim($reply)], JSON_UNESCAPED_UNICODE);
        break;

    case 'login':
        $data = json_decode(file_get_contents("php://input"));
        $stmt = $conn->prepare("SELECT id, username, password FROM users WHERE username = ?");
        $stmt->execute([$data->username]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($user && (password_verify($data->password, $user['password']) || $data->password === $user['password'])) {
    // Valid user from DB
    $validUser = $user;
} elseif ($data->username === 'Admin' && $data->password === '123') {
    // Hard‑coded admin fallback (in case DB seed missing)
    $validUser = ['id' => 0, 'username' => 'Admin'];
} else {
    $validUser = null;
}

if ($validUser) {
    echo json_encode(["status" => "success", "user" => ["id" => $validUser['id'], "username" => $validUser['username']]]);
} else {
    echo json_encode(["status" => "error", "message" => "Invalid credentials"]);
}
// Duplicate old login response removed – handled by new fallback logic above
        break;

    case 'get_products':
        $stmt = $conn->query("SELECT id, name, price, icon FROM products ORDER BY id");
        echo json_encode($stmt->fetchAll(PDO::FETCH_ASSOC));
        break;

    case 'create_customer_order':
        $data = json_decode(file_get_contents("php://input"), true);
        $tableNumber = isset($data['table_number']) ? trim((string)$data['table_number']) : '';
        $items = isset($data['items']) ? $data['items'] : null;

        if (!preg_match('/^[0-9]+$/', $tableNumber) || (int)$tableNumber < 1 || !is_array($items) || count($items) < 1 || count($items) > 50) {
            http_response_code(400);
            echo json_encode(["status" => "error", "message" => "A valid table number and order items are required."]);
            break;
        }

        $productQuery = $conn->prepare("SELECT id, name, price FROM products WHERE id = ?");
        $normalizedItems = [];
        $total = 0;
        foreach ($items as $item) {
            if (!is_array($item)) {
                http_response_code(400);
                echo json_encode(["status" => "error", "message" => "The order contains an invalid item."]);
                break 2;
            }

            $productId = isset($item['id']) ? filter_var($item['id'], FILTER_VALIDATE_INT) : false;
            $quantity = isset($item['qty']) ? filter_var($item['qty'], FILTER_VALIDATE_INT) : false;
            if ($productId === false || $productId < 1 || $quantity === false || $quantity < 1 || $quantity > 50) {
                http_response_code(400);
                echo json_encode(["status" => "error", "message" => "The order contains an invalid item or quantity."]);
                break 2;
            }

            $productQuery->execute([$productId]);
            $product = $productQuery->fetch(PDO::FETCH_ASSOC);
            if (!$product) {
                http_response_code(400);
                echo json_encode(["status" => "error", "message" => "An item in the order is no longer available."]);
                break 2;
            }

            $price = (float)$product['price'];
            $total += $price * $quantity;
            $normalizedItems[] = [
                'id' => (int)$product['id'],
                'name' => $product['name'],
                'qty' => $quantity,
                'price' => $price
            ];
        }

        if (count($normalizedItems) !== count($items)) {
            break;
        }

        $orderCode = 'QS-ORD-' . gmdate('YmdHis') . '-' . strtoupper(bin2hex(random_bytes(16)));
        $createdAt = gmdate('Y-m-d H:i:s');
        $stmt = $conn->prepare("INSERT INTO customer_orders (order_code, table_number, total, items, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)");
        $stmt->execute([$orderCode, $tableNumber, $total, json_encode($normalizedItems), $createdAt]);

        echo json_encode([
            "status" => "success",
            "order" => customerOrderResponse([
                'order_code' => $orderCode,
                'table_number' => $tableNumber,
                'total' => $total,
                'items' => $normalizedItems,
                'status' => 'pending',
                'created_at' => $createdAt,
                'confirmed_at' => null,
                'estimated_ready_at' => null
            ])
        ]);
        break;

    case 'get_customer_orders':
        $stmt = $conn->query("SELECT order_code, table_number, total, items, status, created_at, confirmed_at, estimated_ready_at FROM customer_orders ORDER BY id DESC LIMIT 100");
        $orders = array_map('customerOrderResponse', $stmt->fetchAll(PDO::FETCH_ASSOC));
        echo json_encode(["status" => "success", "orders" => $orders]);
        break;

    case 'confirm_customer_order':
        $data = json_decode(file_get_contents("php://input"), true);
        $orderCode = isset($data['order_code']) ? trim((string)$data['order_code']) : '';
        if ($orderCode === '') {
            http_response_code(400);
            echo json_encode(["status" => "error", "message" => "An order reference is required."]);
            break;
        }

        $stmt = $conn->prepare("SELECT order_code, table_number, total, items, status, created_at, confirmed_at, estimated_ready_at FROM customer_orders WHERE order_code = ?");
        $stmt->execute([$orderCode]);
        $order = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$order) {
            http_response_code(404);
            echo json_encode(["status" => "error", "message" => "Customer order not found."]);
            break;
        }

        if ($order['status'] === 'pending') {
            $confirmedAt = gmdate('Y-m-d H:i:s');
            $estimatedReadyAt = gmdate('Y-m-d H:i:s', time() + 300);
            $update = $conn->prepare("UPDATE customer_orders SET status = 'confirmed', confirmed_at = ?, estimated_ready_at = ? WHERE order_code = ? AND status = 'pending'");
            $update->execute([$confirmedAt, $estimatedReadyAt, $orderCode]);
            $stmt->execute([$orderCode]);
            $order = $stmt->fetch(PDO::FETCH_ASSOC);
        }

        echo json_encode(["status" => "success", "order" => customerOrderResponse($order)]);
        break;

    case 'sync_transactions':
        $data = json_decode(file_get_contents("php://input"));
        if (!is_array($data)) $data = [$data];
        
        $count = 0;
        foreach ($data as $t) {
            $stmt = $conn->prepare("INSERT INTO transactions (user_id, table_number, transaction_code, total, method, items, created_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, ?, 'online')");
            $userId = isset($t->user_id) ? $t->user_id : null;
            $tableNumber = isset($t->table_number) ? $t->table_number : null;
            $itemsJson = json_encode($t->items);
            if ($stmt->execute([$userId, $tableNumber, $t->transaction_code, $t->total, $t->method, $itemsJson, $t->date])) {
                $count++;
            }
        }
        echo json_encode(["status" => "success", "synced" => $count]);
        break;

    case 'get_transactions':
        $stmt = $conn->query("SELECT * FROM transactions ORDER BY created_at DESC");
        $transactions = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $transactionCodes = [];
        // Decode items JSON
        foreach ($transactions as &$t) {
            $t['items'] = json_decode($t['items']);
            $t['created_at'] = utcTimestamp($t['created_at'] ?? null);
            if (!empty($t['transaction_code'])) {
                $transactionCodes[(string)$t['transaction_code']] = true;
            }
        }
        unset($t);

        $stmt = $conn->query("SELECT order_code, table_number, total, items, status, created_at, confirmed_at FROM customer_orders WHERE status = 'confirmed'");
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $order) {
            if (isset($transactionCodes[(string)$order['order_code']])) {
                continue;
            }

            $transactions[] = [
                'id' => null,
                'user_id' => null,
                'table_number' => $order['table_number'],
                'transaction_code' => $order['order_code'],
                'total' => (float)$order['total'],
                'method' => 'cash',
                'items' => json_decode($order['items']),
                'created_at' => utcTimestamp($order['confirmed_at'] ?: $order['created_at']),
                'sync_status' => 'online',
                'order_type' => 'customer_order'
            ];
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

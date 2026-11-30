<?php
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: POST, GET, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type");
header("Content-Type: application/json; charset=UTF-8");

// Read from environment variables (Render), fallback to XAMPP defaults for local dev
$host     = getenv('DB_HOST')  ?: "127.0.0.1";
$db_name  = getenv('DB_NAME')  ?: "quickserve";
$username = getenv('DB_USER')  ?: "root";
$password = getenv('DB_PASS')  ?: "";

try {
    // Attempt MySQL first
    $conn = new PDO("mysql:host=$host;dbname=$db_name;charset=utf8mb4", $username, $password);
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch (PDOException $e) {
    // Fallback to SQLite if MySQL driver unavailable
    $sqliteFile = __DIR__ . '/quickserve.db';
    $conn = new PDO("sqlite:$sqliteFile");
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    // Ensure required tables exist
    $conn->exec("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, password TEXT)");
    $conn->exec("CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, price REAL, icon TEXT, image TEXT, base_price REAL)");
    $conn->exec("CREATE TABLE IF NOT EXISTS transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, transaction_code TEXT, total REAL, method TEXT, items TEXT, created_at TEXT, sync_status TEXT)");
    // Seed admin if not exists
    $stmt = $conn->prepare("SELECT id FROM users WHERE username = ?");
    $stmt->execute(['Admin']);
    if (!$stmt->fetch()) {
        $hashedPassword = password_hash('123', PASSWORD_DEFAULT);
        $adminInsert = $conn->prepare("INSERT INTO users (username, password) VALUES (?, ?)");
        $adminInsert->execute(['Admin', $hashedPassword]);
    }
    // Seed products if empty
    $stmt = $conn->query("SELECT COUNT(*) as cnt FROM products");
    $cnt = $stmt->fetch(PDO::FETCH_ASSOC)['cnt'];
    if ($cnt == 0) {
        $products = [
            ['name' => 'Rice', 'price' => 12, 'icon' => 'bowl-food', 'image' => './images/Rice.svg', 'base_price' => 12],
            ['name' => 'Chicken', 'price' => 50, 'icon' => 'bone', 'image' => './images/Chicken.svg', 'base_price' => 50],
            ['name' => 'Ngohiong', 'price' => 12, 'icon' => 'hamburger', 'image' => './images/Ngohiong.svg', 'base_price' => 12],
            ['name' => 'Siomai', 'price' => 30, 'icon' => 'cooking-pot', 'image' => './images/Siomai.svg', 'base_price' => 30],
            ['name' => 'Lumpia', 'price' => 8, 'icon' => 'carrot', 'image' => './images/Lumpia.svg', 'base_price' => 8],
            ['name' => 'Bola-Bola', 'price' => 10, 'icon' => 'meat', 'image' => './images/Bola-Bola.svg', 'base_price' => 10],
            ['name' => 'SoftDrinks', 'price' => 15, 'icon' => 'brandy', 'image' => './images/SoftDrinks.svg', 'base_price' => 15]
        ];
        $ins = $conn->prepare("INSERT INTO products (name, price, icon, image, base_price) VALUES (?,?,?,?,?)");
        foreach ($products as $p) {
            $ins->execute([$p['name'], $p['price'], $p['icon'], $p['image'], $p['base_price']]);
        }
    }
}

if ($conn->getAttribute(PDO::ATTR_DRIVER_NAME) !== 'sqlite') {
    $stmt = $conn->query("SELECT COUNT(*) AS cnt FROM products");
    $productCount = (int)$stmt->fetch(PDO::FETCH_ASSOC)['cnt'];
    if ($productCount === 0) {
        $products = [
            ['Rice', 12, 'bowl-food'],
            ['Chicken', 50, 'bone'],
            ['Ngohiong', 12, 'hamburger'],
            ['Siomai', 30, 'cooking-pot'],
            ['Lumpia', 8, 'carrot'],
            ['Bola-Bola', 10, 'meat'],
            ['SoftDrinks', 15, 'brandy']
        ];
        $insertProduct = $conn->prepare("INSERT INTO products (name, price, base_price, icon) VALUES (?, ?, ?, ?)");
        foreach ($products as $product) {
            $insertProduct->execute([$product[0], $product[1], $product[1], $product[2]]);
        }
    }
}

if ($conn->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite') {
    $conn->exec("CREATE TABLE IF NOT EXISTS customer_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_code TEXT UNIQUE NOT NULL,
        table_number TEXT NOT NULL,
        total REAL NOT NULL,
        items TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        confirmed_at TEXT NULL,
        estimated_ready_at TEXT NULL
    )");
} else {
    $conn->exec("CREATE TABLE IF NOT EXISTS customer_orders (
        id INTEGER AUTO_INCREMENT PRIMARY KEY,
        order_code VARCHAR(100) UNIQUE NOT NULL,
        table_number VARCHAR(20) NOT NULL,
        total DECIMAL(10, 2) NOT NULL,
        items JSON NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        created_at DATETIME NOT NULL,
        confirmed_at DATETIME NULL,
        estimated_ready_at DATETIME NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
}

try {
    $conn->exec("ALTER TABLE transactions ADD COLUMN table_number VARCHAR(20) NULL");
} catch (PDOException $e) {
    // Existing databases already have this column.
}
?>

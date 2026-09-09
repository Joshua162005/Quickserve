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
    $conn = new PDO("mysql:host=$host;dbname=$db_name;charset=utf8mb4", $username, $password);
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch(PDOException $exception) {
    echo json_encode(["error" => "Connection error: " . $exception->getMessage()]);
    exit;
}
?>

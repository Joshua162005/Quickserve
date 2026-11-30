CREATE DATABASE IF NOT EXISTS quickserve;
USE quickserve;

CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    price DECIMAL(10, 2) NOT NULL,
    base_price DECIMAL(10, 2) NOT NULL,
    icon VARCHAR(50) NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT,
    table_number VARCHAR(20) NULL,
    transaction_code VARCHAR(100),
    total DECIMAL(10, 2) NOT NULL,
    method VARCHAR(50) NOT NULL,
    items JSON NOT NULL,
    sync_status ENUM('online', 'offline') DEFAULT 'online',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS customer_orders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    order_code VARCHAR(100) UNIQUE NOT NULL,
    table_number VARCHAR(20) NOT NULL,
    total DECIMAL(10, 2) NOT NULL,
    items JSON NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    created_at DATETIME NOT NULL,
    confirmed_at DATETIME NULL,
    estimated_ready_at DATETIME NULL
);

-- Insert default admin user if not exists
INSERT INTO users (username, password) 
SELECT 'Admin', '123' 
WHERE NOT EXISTS (SELECT 1 FROM users WHERE username = 'Admin');

-- Insert initial products
INSERT INTO products (name, price, base_price, icon) VALUES 
('Rice', 12.00, 12.00, 'bowl-food'),
('Chicken', 50.00, 50.00, 'bone'),
('Ngohiong', 12.00, 12.00, 'hamburger'),
('Siomai', 30.00, 30.00, 'cooking-pot'),
('Lumpia', 8.00, 8.00, 'carrot'),
('Bola-Bola', 10.00, 10.00, 'meat'),
('SoftDrinks', 15.00, 15.00, 'brandy')
ON DUPLICATE KEY UPDATE price=VALUES(price), base_price=VALUES(base_price), icon=VALUES(icon);

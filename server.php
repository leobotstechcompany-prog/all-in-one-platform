<?php
declare(strict_types=1);

function payment_json_response(array $payload, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function platform_database(): PDO
{
    static $database;
    if ($database instanceof PDO) {
        return $database;
    }

    $host = getenv('PLATFORM_DB_HOST') ?: '127.0.0.1';
    $port = getenv('PLATFORM_DB_PORT') ?: '3306';
    $name = getenv('PLATFORM_DB_NAME') ?: 'all-in-one-platfrom';
    $user = getenv('PLATFORM_DB_USER') ?: 'root';
    $password = getenv('PLATFORM_DB_PASSWORD');
    if ($password === false) {
        $password = '';
    }
    if (!preg_match('/^[a-zA-Z0-9_-]+$/', $name)) {
        throw new RuntimeException('PLATFORM_DB_NAME contains unsupported characters.');
    }

    $database = new PDO(
        "mysql:host=$host;port=$port;dbname=$name;charset=utf8mb4",
        $user,
        $password,
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false
        ]
    );
    $schemaPath = __DIR__ . DIRECTORY_SEPARATOR . 'platform.sql';
    $schema = file_get_contents($schemaPath);
    if ($schema === false) {
        throw new RuntimeException('The platform SQL schema file could not be read.');
    }
    foreach (explode(';', $schema) as $statement) {
        if (trim($statement) !== '') {
            $database->exec($statement);
        }
    }
    $database->exec("DELETE FROM payment_orders WHERE created_at < CURRENT_TIMESTAMP - INTERVAL 90 DAY");
    return $database;
}

function platform_log_activity(string $eventName, ?int $userId = null): void
{
    if (!preg_match('/^[a-z][a-z0-9_]{0,79}$/', $eventName)) {
        throw new InvalidArgumentException('The platform activity name is invalid.');
    }

    $statement = platform_database()->prepare(
        'INSERT INTO platform_activity_log (user_id, event_name)
         VALUES (:user_id, :event_name)'
    );
    $statement->execute([
        ':user_id' => $userId,
        ':event_name' => $eventName
    ]);
}

function payment_database(): PDO
{
    return platform_database();
}

function feedback_database(): PDO
{
    return platform_database();
}

function restaurant_database(): PDO
{
    return platform_database();
}

function account_start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_name('leo_bots_platform');
    session_set_cookie_params([
        'httponly' => true,
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'samesite' => 'Lax',
        'path' => '/'
    ]);
    session_start();
}

function account_user(): ?array
{
    account_start_session();
    $id = $_SESSION['user_id'] ?? null;
    if (!is_int($id) && !ctype_digit((string) $id)) {
        return null;
    }
    $statement = platform_database()->prepare(
        'SELECT id, full_name, email, role, status FROM users WHERE id = :id AND status = "active"'
    );
    $statement->execute([':id' => (int) $id]);
    $user = $statement->fetch();
    return $user ?: null;
}

function payment_admin_password(): string
{
    $password = getenv('HND_REPORT_ADMIN_PASSWORD');
    return is_string($password) ? $password : '';
}

function platform_admin_owner_user_id(): ?int
{
    $ownerId = platform_database()->query(
        'SELECT owner_user_id FROM platform_admin_settings WHERE id = 1'
    )->fetchColumn();
    if ($ownerId === false || $ownerId === null || !ctype_digit((string) $ownerId)) {
        return null;
    }
    return (int) $ownerId;
}

function platform_admin_bootstrap_available(): bool
{
    $settings = platform_database()->query(
        'SELECT owner_user_id, bootstrap_completed_at
         FROM platform_admin_settings
         WHERE id = 1'
    )->fetch();
    if (!$settings || $settings['owner_user_id'] !== null || $settings['bootstrap_completed_at'] !== null) {
        return false;
    }

    return (int) platform_database()->query(
        'SELECT COUNT(*) FROM users WHERE role = "admin"'
    )->fetchColumn() === 0;
}

function payment_start_admin_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_name('hnd_report_admin');
    session_set_cookie_params([
        'httponly' => true,
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'samesite' => 'Strict',
        'path' => '/'
    ]);
    session_start();
}

function payment_escape(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

<?php
declare(strict_types=1);

require_once __DIR__ . '/server.php';

header('X-Content-Type-Options: nosniff');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

account_start_session();
if (!isset($_SESSION['account_csrf']) || !is_string($_SESSION['account_csrf'])) {
    $_SESSION['account_csrf'] = bin2hex(random_bytes(32));
}

function account_json(array $payload, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function account_is_local_request(): bool
{
    return in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1', '::ffff:127.0.0.1'], true);
}

$action = $_GET['action'] ?? '';
if ($_SERVER['REQUEST_METHOD'] === 'GET' && $action === 'state') {
    account_json([
        'user' => account_user(),
        'csrf' => $_SESSION['account_csrf']
    ]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    account_json(['error' => 'Unsupported request method.'], 405);
}

$payload = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($payload)) {
    account_json(['error' => 'Invalid account request.'], 400);
}
$submittedCsrf = $payload['csrf'] ?? '';
if (!is_string($submittedCsrf) || !hash_equals($_SESSION['account_csrf'], $submittedCsrf)) {
    account_json(['error' => 'The account request could not be verified. Reload and try again.'], 403);
}

$action = $payload['action'] ?? '';
if ($action === 'logout') {
    try {
        $user = account_user();
        platform_log_activity('account_logged_out', $user ? (int) $user['id'] : null);
    } catch (Throwable $error) {
        error_log('Account activity could not be recorded: ' . $error->getMessage());
        account_json(['error' => 'The account sign-out could not be completed.'], 500);
    }
    $_SESSION = [];
    session_destroy();
    account_json(['ok' => true]);
}

if ($action === 'bootstrap-admin') {
    if (!account_is_local_request()) {
        account_json(['error' => 'Initial administrator setup is only available from this computer.'], 403);
    }
    $fullName = $payload['fullName'] ?? '';
    $email = $payload['email'] ?? '';
    $password = $payload['password'] ?? '';
    if (!is_string($fullName) || !is_string($email) || !is_string($password)) {
        account_json(['error' => 'Enter valid administrator account details.'], 422);
    }
    $fullName = trim($fullName);
    $email = strtolower(trim($email));
    if (strlen($fullName) < 2 || strlen($fullName) > 120) {
        account_json(['error' => 'Enter your full name.'], 422);
    }
    if (strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
        account_json(['error' => 'Enter a valid email address.'], 422);
    }
    if (strlen($password) < 8 || strlen($password) > 128) {
        account_json(['error' => 'Use a password with 8 to 128 characters.'], 422);
    }
}

if ($action === 'register-admin') {
    $inviteCode = $payload['inviteCode'] ?? '';
    $fullName = $payload['fullName'] ?? '';
    $email = $payload['email'] ?? '';
    $password = $payload['password'] ?? '';
    if (!is_string($inviteCode) || !is_string($fullName) || !is_string($email) || !is_string($password)) {
        account_json(['error' => 'Enter valid administrator registration details.'], 422);
    }
    $inviteCode = strtolower(trim($inviteCode));
    $fullName = trim($fullName);
    $email = strtolower(trim($email));
    if (!preg_match('/^[a-f0-9]{64}$/', $inviteCode)) {
        account_json(['error' => 'The administrator invitation is invalid or expired.'], 403);
    }
    if (strlen($fullName) < 2 || strlen($fullName) > 120) {
        account_json(['error' => 'Enter your full name.'], 422);
    }
    if (strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
        account_json(['error' => 'Enter a valid email address.'], 422);
    }
    if (strlen($password) < 8 || strlen($password) > 128) {
        account_json(['error' => 'Use a password with 8 to 128 characters.'], 422);
    }
}

try {
    $database = platform_database();
    if ($action === 'bootstrap-admin') {
        $database->beginTransaction();
        $settings = $database->query(
            'SELECT owner_user_id, bootstrap_completed_at
             FROM platform_admin_settings
             WHERE id = 1
             FOR UPDATE'
        )->fetch();
        $adminCount = (int) $database->query(
            'SELECT COUNT(*) FROM users WHERE role = "admin"'
        )->fetchColumn();
        if (!$settings || $settings['bootstrap_completed_at'] !== null
            || $settings['owner_user_id'] !== null || $adminCount > 0) {
            $database->rollBack();
            account_json(['error' => 'Initial administrator setup has already been completed.'], 409);
        }

        $statement = $database->prepare(
            'INSERT INTO users (full_name, email, password_hash, role)
             VALUES (:name, :email, :password_hash, "admin")'
        );
        $statement->execute([
            ':name' => $fullName,
            ':email' => $email,
            ':password_hash' => password_hash($password, PASSWORD_DEFAULT)
        ]);
        $userId = (int) $database->lastInsertId();
        $ownerStatement = $database->prepare(
            'UPDATE platform_admin_settings
             SET owner_user_id = :user_id, bootstrap_completed_at = CURRENT_TIMESTAMP
             WHERE id = 1 AND owner_user_id IS NULL AND bootstrap_completed_at IS NULL'
        );
        $ownerStatement->execute([':user_id' => $userId]);
        if ($ownerStatement->rowCount() !== 1) {
            $database->rollBack();
            account_json(['error' => 'Initial administrator setup has already been completed.'], 409);
        }
        platform_log_activity('admin_account_created', $userId);
        $database->commit();
        account_json([
            'ok' => true,
            'message' => 'CEO administrator account created. Sign in with your email and chosen password.'
        ], 201);
    }

    if ($action === 'register-admin') {
        $database->beginTransaction();
        $inviteStatement = $database->prepare(
            'SELECT id FROM platform_admin_invites
             WHERE token_hash = :token_hash
               AND used_at IS NULL
               AND expires_at > CURRENT_TIMESTAMP
             FOR UPDATE'
        );
        $inviteStatement->execute([':token_hash' => hash('sha256', $inviteCode)]);
        $invite = $inviteStatement->fetch();
        if (!$invite) {
            $database->rollBack();
            account_json(['error' => 'The administrator invitation is invalid or expired.'], 403);
        }

        $adminCount = (int) $database->query(
            'SELECT COUNT(*) FROM users WHERE role = "admin"'
        )->fetchColumn();
        if ($adminCount >= 3) {
            $database->rollBack();
            account_json(['error' => 'The administrator account limit has been reached.'], 409);
        }

        $statement = $database->prepare(
            'INSERT INTO users (full_name, email, password_hash, role)
             VALUES (:name, :email, :password_hash, "admin")'
        );
        $statement->execute([
            ':name' => $fullName,
            ':email' => $email,
            ':password_hash' => password_hash($password, PASSWORD_DEFAULT)
        ]);
        $userId = (int) $database->lastInsertId();
        $consumeInvite = $database->prepare(
            'UPDATE platform_admin_invites
             SET used_at = CURRENT_TIMESTAMP, used_by = :user_id
             WHERE id = :id AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP'
        );
        $consumeInvite->execute([':user_id' => $userId, ':id' => $invite['id']]);
        if ($consumeInvite->rowCount() !== 1) {
            $database->rollBack();
            account_json(['error' => 'The administrator invitation has already been used.'], 409);
        }
        platform_log_activity('admin_account_created', $userId);
        $database->commit();
        account_json([
            'ok' => true,
            'message' => 'Administrator account created. Sign in from the admin dashboard.'
        ], 201);
    }

    if ($action === 'register') {
        $fullName = trim((string) ($payload['fullName'] ?? ''));
        $email = strtolower(trim((string) ($payload['email'] ?? '')));
        $password = (string) ($payload['password'] ?? '');
        if (strlen($fullName) < 2 || strlen($fullName) > 120) {
            account_json(['error' => 'Enter your full name.'], 422);
        }
        if (strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            account_json(['error' => 'Enter a valid email address.'], 422);
        }
        if (strlen($password) < 8 || strlen($password) > 128) {
            account_json(['error' => 'Use a password with 8 to 128 characters.'], 422);
        }
        $database->beginTransaction();
        $statement = $database->prepare(
            'INSERT INTO users (full_name, email, password_hash) VALUES (:name, :email, :password_hash)'
        );
        $statement->execute([
            ':name' => $fullName,
            ':email' => $email,
            ':password_hash' => password_hash($password, PASSWORD_DEFAULT)
        ]);
        $userId = (int) $database->lastInsertId();
        platform_log_activity('account_registered', $userId);
        $database->commit();
        session_regenerate_id(true);
        $_SESSION['user_id'] = $userId;
        $_SESSION['account_csrf'] = bin2hex(random_bytes(32));
        account_json(['ok' => true, 'user' => account_user(), 'csrf' => $_SESSION['account_csrf']], 201);
    }

    if ($action === 'login') {
        $email = strtolower(trim((string) ($payload['email'] ?? '')));
        $password = (string) ($payload['password'] ?? '');
        $statement = $database->prepare(
            'SELECT id, full_name, email, role, status, password_hash FROM users WHERE email = :email'
        );
        $statement->execute([':email' => $email]);
        $user = $statement->fetch();
        if (!$user || $user['status'] !== 'active' || !password_verify($password, $user['password_hash'])) {
            account_json(['error' => 'Email or password is incorrect.'], 401);
        }
        $database->beginTransaction();
        $database->prepare('UPDATE users SET last_login_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = :id')
            ->execute([':id' => $user['id']]);
        platform_log_activity('account_logged_in', (int) $user['id']);
        $database->commit();
        session_regenerate_id(true);
        $_SESSION['user_id'] = (int) $user['id'];
        $_SESSION['account_csrf'] = bin2hex(random_bytes(32));
        account_json([
            'ok' => true,
            'user' => account_user(),
            'csrf' => $_SESSION['account_csrf']
        ]);
    }

    account_json(['error' => 'Unknown account action.'], 404);
} catch (PDOException $error) {
    if (isset($database) && $database->inTransaction()) {
        $database->rollBack();
    }
    if (($error->errorInfo[1] ?? null) === 1062) {
        account_json(['error' => 'An account already exists with that email.'], 409);
    }
    error_log('Account operation failed: ' . $error->getMessage());
    account_json(['error' => 'Account storage is unavailable.'], 500);
} catch (Throwable $error) {
    if (isset($database) && $database->inTransaction()) {
        $database->rollBack();
    }
    error_log('Account operation failed: ' . $error->getMessage());
    account_json(['error' => 'The account request could not be completed.'], 500);
}

<?php
declare(strict_types=1);

require_once __DIR__ . '/server.php';
payment_start_admin_session();

if (!isset($_SESSION['csrf']) || !is_string($_SESSION['csrf']) || $_SESSION['csrf'] === '') {
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function platform_admin_session_user_id(): ?int
{
    $userId = $_SESSION['admin_user_id'] ?? null;
    if ((!is_int($userId) && !ctype_digit((string) $userId)) || (int) $userId < 1) {
        return null;
    }
    return (int) $userId;
}

function platform_admin_session_is_valid(): bool
{
    $userId = platform_admin_session_user_id();
    if (empty($_SESSION['admin']) || $userId === null) {
        return false;
    }
    $statement = platform_database()->prepare(
        'SELECT 1 FROM users WHERE id = :id AND role = "admin" AND status = "active"'
    );
    $statement->execute([':id' => $userId]);
    return (bool) $statement->fetchColumn();
}

function platform_admin_session_is_owner(): bool
{
    $userId = platform_admin_session_user_id();
    return $userId !== null && platform_admin_owner_user_id() === $userId;
}

$action = $_GET['action'] ?? '';
if ($_SERVER['REQUEST_METHOD'] === 'GET' && $action === 'state') {
    $orders = [];
    $feedback = [];
    $isAdmin = false;
    $bootstrapAvailable = false;
    $adminAccountCount = 0;
    $pendingAdminInvites = 0;
    $adminInviteSlots = 0;
    $canManageAdminInvites = false;
    try {
        $isAdmin = platform_admin_session_is_valid();
        if (!$isAdmin && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1', '::ffff:127.0.0.1'], true)) {
            $bootstrapAvailable = platform_admin_bootstrap_available();
        }
        if ($isAdmin) {
            $database = platform_database();
            $orders = $database->query(
                'SELECT id, transaction_reference, status, created_at, reviewed_at
                 FROM payment_orders ORDER BY id DESC LIMIT 200'
            )->fetchAll();
            $feedback = $database->query(
                'SELECT id, category, rating, message, contact_email, status, created_at, reviewed_at
                 FROM feedback ORDER BY id DESC LIMIT 200'
            )->fetchAll();
            $adminAccountCount = (int) $database->query(
                'SELECT COUNT(*) FROM users WHERE role = "admin"'
            )->fetchColumn();
            $pendingAdminInvites = (int) $database->query(
                'SELECT COUNT(*) FROM platform_admin_invites
                 WHERE used_at IS NULL AND expires_at > CURRENT_TIMESTAMP'
            )->fetchColumn();
            $adminInviteSlots = max(0, 3 - $adminAccountCount - $pendingAdminInvites);
            $canManageAdminInvites = platform_admin_session_is_owner();
        }
    } catch (Throwable $error) {
        error_log('Admin dashboard state failed: ' . $error->getMessage());
        payment_json_response(['error' => 'The admin dashboard could not be loaded.'], 500);
    }
    payment_json_response([
        'isAdmin' => $isAdmin,
        'bootstrapAvailable' => $bootstrapAvailable,
        'csrf' => $_SESSION['csrf'],
        'orders' => $orders,
        'feedback' => $feedback,
        'adminAccountCount' => $adminAccountCount,
        'pendingAdminInvites' => $pendingAdminInvites,
        'adminInviteSlots' => $adminInviteSlots,
        'canManageAdminInvites' => $canManageAdminInvites
    ]);
}

if ($_SERVER['REQUEST_METHOD'] === 'GET' && $action === 'analytics') {
    try {
        if (!platform_admin_session_is_valid()) {
            payment_json_response(['error' => 'Sign in as the administrator to view platform analytics.'], 403);
        }
        $database = platform_database();
        $dailyRows = $database->query(
            'SELECT DATE(created_at) AS activity_date, COUNT(*) AS activity_count
             FROM platform_activity_log
             WHERE created_at >= CURRENT_DATE - INTERVAL 29 DAY
             GROUP BY DATE(created_at)
             ORDER BY DATE(created_at)'
        )->fetchAll();
        $activityCounts = $database->query(
            'SELECT event_name, COUNT(*) AS activity_count
             FROM platform_activity_log
             WHERE created_at >= CURRENT_DATE - INTERVAL 29 DAY
             GROUP BY event_name
             ORDER BY activity_count DESC, event_name'
        )->fetchAll();
        $summary = $database->query(
            'SELECT COUNT(*) AS total,
                    COUNT(DISTINCT user_id) AS active_accounts
             FROM platform_activity_log
             WHERE created_at >= CURRENT_DATE - INTERVAL 29 DAY'
        )->fetch();

        $dailyActivity = [];
        $startDate = new DateTimeImmutable('today -29 days');
        for ($offset = 0; $offset < 30; $offset++) {
            $date = $startDate->modify('+' . $offset . ' days')->format('Y-m-d');
            $dailyActivity[$date] = 0;
        }
        foreach ($dailyRows as $row) {
            $date = (string) $row['activity_date'];
            if (array_key_exists($date, $dailyActivity)) {
                $dailyActivity[$date] = (int) $row['activity_count'];
            }
        }
        payment_json_response([
            'eventsLast30Days' => (int) $summary['total'],
            'activeAccountsLast30Days' => (int) $summary['active_accounts'],
            'dailyActivity' => array_map(
                static fn (string $date, int $count): array => ['date' => $date, 'count' => $count],
                array_keys($dailyActivity),
                array_values($dailyActivity)
            ),
            'activityTypes' => array_map(
                static fn (array $row): array => [
                    'event' => (string) $row['event_name'],
                    'count' => (int) $row['activity_count']
                ],
                $activityCounts
            )
        ]);
    } catch (Throwable $error) {
        error_log('Platform analytics could not be loaded: ' . $error->getMessage());
        payment_json_response(['error' => 'Platform analytics could not be loaded.'], 500);
    }
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    payment_json_response(['error' => 'Unsupported request method.'], 405);
}

$payload = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($payload)) {
    payment_json_response(['error' => 'The request data is invalid.'], 400);
}
$action = $payload['action'] ?? '';
$submittedCsrf = $payload['csrf'] ?? '';
if (!is_string($submittedCsrf) || !hash_equals($_SESSION['csrf'], $submittedCsrf)) {
    payment_json_response(['error' => 'The request could not be verified. Reload and try again.'], 403);
}

if ($action === 'login') {
    $email = $payload['email'] ?? '';
    $password = $payload['password'] ?? '';
    if (!is_string($email) || !is_string($password)) {
        payment_json_response(['error' => 'The administrator email or password is incorrect.'], 401);
    }
    $email = strtolower(trim($email));
    if (filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
        payment_json_response(['error' => 'The administrator email or password is incorrect.'], 401);
    }

    try {
        $statement = platform_database()->prepare(
            'SELECT id, password_hash
             FROM users
             WHERE email = :email AND role = "admin" AND status = "active"'
        );
        $statement->execute([':email' => $email]);
        $user = $statement->fetch();
    } catch (Throwable $error) {
        error_log('Administrator account sign-in failed: ' . $error->getMessage());
        payment_json_response(['error' => 'Administrator sign-in is unavailable.'], 500);
    }
    if (!$user || !password_verify($password, $user['password_hash'])) {
        payment_json_response(['error' => 'The administrator email or password is incorrect.'], 401);
    }
    $adminUserId = (int) $user['id'];
    try {
        platform_log_activity('admin_logged_in', $adminUserId);
    } catch (Throwable $error) {
        error_log('Administrator activity could not be recorded: ' . $error->getMessage());
        payment_json_response(['error' => 'Administrator sign-in could not be completed.'], 500);
    }
    session_regenerate_id(true);
    $_SESSION['admin'] = true;
    $_SESSION['admin_user_id'] = $adminUserId;
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
    payment_json_response(['ok' => true, 'csrf' => $_SESSION['csrf']]);
}

try {
    if (!platform_admin_session_is_valid()) {
        payment_json_response(['error' => 'Sign in as the administrator to perform this action.'], 403);
    }
} catch (Throwable $error) {
    error_log('Admin session validation failed: ' . $error->getMessage());
    payment_json_response(['error' => 'Administrator authorization could not be verified.'], 500);
}

if ($action === 'create-account') {
    $fullName = $payload['fullName'] ?? '';
    $email = $payload['email'] ?? '';
    $password = $payload['password'] ?? '';
    if (!is_string($fullName) || !is_string($email) || !is_string($password)) {
        payment_json_response(['error' => 'Enter valid account details.'], 422);
    }
    $fullName = trim($fullName);
    $email = strtolower(trim($email));
    if (strlen($fullName) < 2 || strlen($fullName) > 120) {
        payment_json_response(['error' => 'Enter the account holder\'s full name.'], 422);
    }
    if (strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
        payment_json_response(['error' => 'Enter a valid email address.'], 422);
    }
    if (strlen($password) < 8 || strlen($password) > 128) {
        payment_json_response(['error' => 'Use a password with 8 to 128 characters.'], 422);
    }
    try {
        $database = platform_database();
        $database->beginTransaction();
        $statement = $database->prepare(
            'INSERT INTO users (full_name, email, password_hash)
             VALUES (:name, :email, :password_hash)'
        );
        $statement->execute([
            ':name' => $fullName,
            ':email' => $email,
            ':password_hash' => password_hash($password, PASSWORD_DEFAULT)
        ]);
        $userId = (int) $database->lastInsertId();
        platform_log_activity('account_admin_created', $userId);
        $database->commit();
        payment_json_response([
            'ok' => true,
            'message' => 'Regular account created.'
        ], 201);
    } catch (PDOException $error) {
        if (isset($database) && $database->inTransaction()) {
            $database->rollBack();
        }
        if (($error->errorInfo[1] ?? null) === 1062) {
            payment_json_response(['error' => 'An account already exists with that email.'], 409);
        }
        error_log('Administrator account creation failed: ' . $error->getMessage());
        payment_json_response(['error' => 'The account could not be created.'], 500);
    } catch (Throwable $error) {
        if (isset($database) && $database->inTransaction()) {
            $database->rollBack();
        }
        error_log('Administrator account creation failed: ' . $error->getMessage());
        payment_json_response(['error' => 'The account could not be created.'], 500);
    }
}

if ($action === 'create-admin-invite') {
    try {
        $isOwner = platform_admin_session_is_owner();
    } catch (Throwable $error) {
        error_log('CEO administrator authorization failed: ' . $error->getMessage());
        payment_json_response(['error' => 'Administrator authorization could not be verified.'], 500);
    }
    if (!$isOwner) {
        payment_json_response(['error' => 'Only the CEO administrator can issue admin invitations.'], 403);
    }
    try {
        $database = platform_database();
    } catch (Throwable $error) {
        error_log('Administrator invitation storage is unavailable: ' . $error->getMessage());
        payment_json_response(['error' => 'Administrator invitation storage is unavailable.'], 500);
    }
    $lockAcquired = false;
    $response = ['error' => 'An administrator invitation could not be created.'];
    $responseStatus = 500;
    try {
        $lockAcquired = (int) $database->query(
            "SELECT GET_LOCK('leobots_admin_invite_capacity', 5)"
        )->fetchColumn() === 1;
        if (!$lockAcquired) {
            $response = ['error' => 'Admin invitation capacity is busy. Please try again.'];
            $responseStatus = 503;
        } else {
            $database->beginTransaction();
            $adminCount = (int) $database->query(
                'SELECT COUNT(*) FROM users WHERE role = "admin"'
            )->fetchColumn();
            $pendingCount = (int) $database->query(
                'SELECT COUNT(*) FROM platform_admin_invites
                 WHERE used_at IS NULL AND expires_at > CURRENT_TIMESTAMP'
            )->fetchColumn();
            if ($adminCount + $pendingCount >= 3) {
                $database->rollBack();
                $response = ['error' => 'The limit of three administrator accounts, including the CEO, has been reached or reserved.'];
                $responseStatus = 409;
            } else {
                $inviteCode = bin2hex(random_bytes(32));
                $creatorStatement = $database->prepare(
                    'SELECT email FROM users WHERE id = :id AND role = "admin" AND status = "active"'
                );
                $creatorStatement->execute([':id' => platform_admin_session_user_id()]);
                $creatorEmail = $creatorStatement->fetchColumn();
                if (!is_string($creatorEmail)) {
                    throw new RuntimeException('The CEO administrator account could not be verified.');
                }
                $statement = $database->prepare(
                    'INSERT INTO platform_admin_invites (token_hash, created_by, expires_at)
                     VALUES (:token_hash, :created_by, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 7 DAY))'
                );
                $statement->execute([
                    ':token_hash' => hash('sha256', $inviteCode),
                    ':created_by' => $creatorEmail
                ]);
                platform_log_activity('admin_invite_created');
                $database->commit();
                $response = [
                    'ok' => true,
                    'inviteCode' => $inviteCode,
                    'expiresInDays' => 7,
                    'remainingSlots' => max(0, 3 - $adminCount - $pendingCount - 1)
                ];
                $responseStatus = 201;
            }
        }
    } catch (Throwable $error) {
        if ($database->inTransaction()) {
            $database->rollBack();
        }
        error_log('Administrator invitation creation failed: ' . $error->getMessage());
    } finally {
        if ($lockAcquired) {
            try {
                $database->query("SELECT RELEASE_LOCK('leobots_admin_invite_capacity')")->fetchColumn();
            } catch (Throwable $error) {
                error_log('Administrator invitation lock release failed: ' . $error->getMessage());
            }
        }
    }
    payment_json_response($response, $responseStatus);
}

if ($action === 'logout') {
    try {
        platform_log_activity('admin_logged_out', platform_admin_session_user_id());
    } catch (Throwable $error) {
        error_log('Administrator activity could not be recorded: ' . $error->getMessage());
        payment_json_response(['error' => 'Administrator sign-out could not be completed.'], 500);
    }
    $_SESSION = [];
    session_destroy();
    payment_json_response(['ok' => true]);
}

if (in_array($action, ['approve', 'deny'], true)) {
    $orderId = filter_var($payload['orderId'] ?? null, FILTER_VALIDATE_INT);
    if (!$orderId) {
        payment_json_response(['error' => 'The selected payment request is invalid.'], 400);
    }
    try {
        $database = platform_database();
        $database->beginTransaction();
        $status = $action === 'approve' ? 'approved' : 'denied';
        $statement = $database->prepare(
            'UPDATE payment_orders SET status = :status, reviewed_at = CURRENT_TIMESTAMP
             WHERE id = :id AND status = "pending"'
        );
        $statement->execute([':status' => $status, ':id' => $orderId]);
        if ($statement->rowCount() !== 1) {
            $database->rollBack();
            payment_json_response(['error' => 'This request is no longer pending.'], 409);
        }
        platform_log_activity('payment_' . $action);
        $database->commit();
        payment_json_response([
            'ok' => true,
            'message' => $action === 'approve'
                ? 'Payment approved. The student can now generate the Word file.'
                : 'Payment request denied.'
        ]);
    } catch (Throwable $error) {
        if (isset($database) && $database->inTransaction()) {
            $database->rollBack();
        }
        error_log('Payment review update failed: ' . $error->getMessage());
        payment_json_response(['error' => 'The payment request could not be updated.'], 500);
    }
}

if ($action === 'feedback-status') {
    $feedbackId = filter_var($payload['feedbackId'] ?? null, FILTER_VALIDATE_INT);
    $status = $payload['status'] ?? '';
    if (!$feedbackId || !is_string($status) || !in_array($status, ['new', 'in_review', 'resolved'], true)) {
        payment_json_response(['error' => 'The selected feedback status is invalid.'], 400);
    }
    try {
        $database = platform_database();
        $database->beginTransaction();
        $statement = $database->prepare(
            'UPDATE feedback
             SET status = :status,
                 reviewed_at = CASE WHEN :is_new = 1 THEN NULL ELSE CURRENT_TIMESTAMP END
             WHERE id = :id'
        );
        $statement->execute([
            ':status' => $status,
            ':is_new' => $status === 'new' ? 1 : 0,
            ':id' => $feedbackId
        ]);
        if ($statement->rowCount() !== 1) {
            $database->rollBack();
            payment_json_response(['error' => 'The selected feedback could not be found.'], 404);
        }
        platform_log_activity('feedback_status_updated');
        $database->commit();
        payment_json_response(['ok' => true, 'message' => 'Feedback status updated.']);
    } catch (Throwable $error) {
        if (isset($database) && $database->inTransaction()) {
            $database->rollBack();
        }
        error_log('Feedback status update failed: ' . $error->getMessage());
        payment_json_response(['error' => 'The feedback status could not be updated.'], 500);
    }
}

payment_json_response(['error' => 'Unknown payment review action.'], 404);

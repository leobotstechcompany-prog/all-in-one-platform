<?php
declare(strict_types=1);

require_once __DIR__ . '/server.php';

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

account_start_session();
if (!isset($_SESSION['activity_csrf']) || !is_string($_SESSION['activity_csrf'])) {
    $_SESSION['activity_csrf'] = bin2hex(random_bytes(32));
}

$action = $_GET['action'] ?? '';
if ($_SERVER['REQUEST_METHOD'] === 'GET' && $action === 'token') {
    payment_json_response(['csrf' => $_SESSION['activity_csrf']]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    payment_json_response(['error' => 'Unsupported request method.'], 405);
}

$payload = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($payload)) {
    payment_json_response(['error' => 'The activity request is invalid.'], 400);
}
$submittedCsrf = $payload['csrf'] ?? '';
if (!is_string($submittedCsrf) || !hash_equals($_SESSION['activity_csrf'], $submittedCsrf)) {
    payment_json_response(['error' => 'The activity request could not be verified. Reload the page and try again.'], 403);
}
if (($payload['action'] ?? '') !== 'study_plan_updated') {
    payment_json_response(['error' => 'Unknown platform activity.'], 400);
}

try {
    $user = account_user();
    platform_log_activity('study_plan_updated', $user ? (int) $user['id'] : null);
    payment_json_response(['ok' => true]);
} catch (Throwable $error) {
    error_log('Study plan activity could not be recorded: ' . $error->getMessage());
    payment_json_response(['error' => 'Study plan activity could not be recorded.'], 500);
}

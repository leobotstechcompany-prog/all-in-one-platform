<?php
declare(strict_types=1);

require_once __DIR__ . '/server.php';

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('Cache-Control: no-store');

function feedback_start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_name('leo_bots_feedback');
    session_set_cookie_params([
        'httponly' => true,
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'samesite' => 'Strict',
        'path' => '/'
    ]);
    session_start();
}

feedback_start_session();
if (!isset($_SESSION['feedback_csrf']) || !is_string($_SESSION['feedback_csrf']) || $_SESSION['feedback_csrf'] === '') {
    $_SESSION['feedback_csrf'] = bin2hex(random_bytes(32));
}

$action = $_GET['action'] ?? '';
if ($_SERVER['REQUEST_METHOD'] === 'GET' && $action === 'token') {
    payment_json_response(['csrf' => $_SESSION['feedback_csrf']]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    payment_json_response(['error' => 'Unsupported request method.'], 405);
}

$payload = json_decode((string) file_get_contents('php://input'), true);
if (!is_array($payload)) {
    payment_json_response(['error' => 'The request data is invalid.'], 400);
}

$submittedCsrf = $payload['csrf'] ?? '';
if (!is_string($submittedCsrf) || !hash_equals($_SESSION['feedback_csrf'], $submittedCsrf)) {
    payment_json_response(['error' => 'The request could not be verified. Reload and try again.'], 403);
}

$website = $payload['website'] ?? '';
if (!is_string($website) || $website !== '') {
    payment_json_response(['error' => 'The feedback could not be submitted.'], 400);
}

$category = $payload['category'] ?? '';
$rating = filter_var($payload['rating'] ?? null, FILTER_VALIDATE_INT);
$message = $payload['message'] ?? '';
$email = $payload['email'] ?? '';
if (!is_string($category) || !in_array($category, ['suggestion', 'issue', 'compliment', 'other'], true)) {
    payment_json_response(['error' => 'Choose a valid feedback type.'], 400);
}
if ($rating === false || $rating < 1 || $rating > 5) {
    payment_json_response(['error' => 'Choose a rating from 1 to 5.'], 400);
}
if (!is_string($message)) {
    payment_json_response(['error' => 'Enter feedback using plain text.'], 400);
}
$message = trim($message);
if ($message === '' || strlen($message) > 6000) {
    payment_json_response(['error' => 'Feedback must be between 1 and 2,000 characters.'], 400);
}
if (!is_string($email)) {
    payment_json_response(['error' => 'The contact email is invalid.'], 400);
}
$email = trim($email);
if ($email !== '' && (strlen($email) > 254 || filter_var($email, FILTER_VALIDATE_EMAIL) === false)) {
    payment_json_response(['error' => 'Enter a valid contact email or leave it blank.'], 400);
}

$lastSubmission = $_SESSION['feedback_last_submission'] ?? 0;
if (is_int($lastSubmission) && time() - $lastSubmission < 15) {
    payment_json_response(['error' => 'Please wait a few seconds before sending another message.'], 429);
}

try {
    $database = feedback_database();
    $database->beginTransaction();
    $statement = $database->prepare(
        'INSERT INTO feedback (category, rating, message, contact_email)
         VALUES (:category, :rating, :message, :contact_email)'
    );
    $statement->execute([
        ':category' => $category,
        ':rating' => $rating,
        ':message' => $message,
        ':contact_email' => $email === '' ? null : $email
    ]);
    platform_log_activity('feedback_submitted');
    $database->commit();
    $_SESSION['feedback_last_submission'] = time();
    payment_json_response([
        'ok' => true,
        'message' => 'Thank you. Your feedback has been sent to the Leo-Bots-Tech team.'
    ], 201);
} catch (Throwable $error) {
    if (isset($database) && $database->inTransaction()) {
        $database->rollBack();
    }
    error_log('Feedback submission failed: ' . $error->getMessage());
    payment_json_response(['error' => 'Feedback could not be saved right now. Please try again later.'], 500);
}

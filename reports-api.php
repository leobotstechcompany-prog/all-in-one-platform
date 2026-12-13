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
$user = account_user();

function reports_json(array $payload, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

if (!$user) {
    reports_json(['error' => 'Sign in to save a personal report.'], 401);
}

try {
    $database = platform_database();
    $method = $_SERVER['REQUEST_METHOD'];
    if ($method === 'GET') {
        $statement = $database->prepare(
            'SELECT id, title, report_data, created_at, updated_at
             FROM report_drafts WHERE user_id = :user_id ORDER BY updated_at DESC, id DESC'
        );
        $statement->execute([':user_id' => $user['id']]);
        $drafts = [];
        foreach ($statement->fetchAll() as $row) {
            $data = json_decode($row['report_data'], true);
            $drafts[] = [
                'id' => (int) $row['id'],
                'title' => $row['title'],
                'data' => is_array($data) ? $data : [],
                'createdAt' => $row['created_at'],
                'updatedAt' => $row['updated_at']
            ];
        }
        reports_json(['drafts' => $drafts]);
    }

    if ($method !== 'POST') {
        reports_json(['error' => 'Unsupported request method.'], 405);
    }
    $payload = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($payload)) {
        reports_json(['error' => 'Invalid report data.'], 400);
    }
    $submittedCsrf = $payload['csrf'] ?? '';
    if (!is_string($submittedCsrf) || !hash_equals($_SESSION['account_csrf'], $submittedCsrf)) {
        reports_json(['error' => 'The report request could not be verified.'], 403);
    }
    $data = $payload['data'] ?? null;
    if (!is_array($data)) {
        reports_json(['error' => 'Invalid report data.'], 422);
    }
    $json = json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if (!is_string($json) || strlen($json) > 1_000_000) {
        reports_json(['error' => 'The report is too large to save.'], 413);
    }
    $title = trim((string) ($payload['title'] ?? 'HND Internship Report'));
    if ($title === '') {
        $title = 'HND Internship Report';
    }
    $draftId = filter_var($payload['draftId'] ?? null, FILTER_VALIDATE_INT);
    if ($draftId) {
        $database->beginTransaction();
        $statement = $database->prepare(
            'UPDATE report_drafts SET title = :title, report_data = :data, updated_at = CURRENT_TIMESTAMP
             WHERE id = :id AND user_id = :user_id'
        );
        $statement->execute([
            ':title' => substr($title, 0, 200),
            ':data' => $json,
            ':id' => $draftId,
            ':user_id' => $user['id']
        ]);
        if ($statement->rowCount() !== 1) {
            $database->rollBack();
            reports_json(['error' => 'The selected report could not be found.'], 404);
        }
        platform_log_activity('report_draft_updated', (int) $user['id']);
    } else {
        $database->beginTransaction();
        $statement = $database->prepare(
            'INSERT INTO report_drafts (user_id, title, report_data) VALUES (:user_id, :title, :data)'
        );
        $statement->execute([
            ':user_id' => $user['id'],
            ':title' => substr($title, 0, 200),
            ':data' => $json
        ]);
        $draftId = (int) $database->lastInsertId();
        platform_log_activity('report_draft_created', (int) $user['id']);
    }
    $database->commit();
    reports_json(['ok' => true, 'draftId' => $draftId]);
} catch (Throwable $error) {
    if (isset($database) && $database->inTransaction()) {
        $database->rollBack();
    }
    error_log('Report draft operation failed: ' . $error->getMessage());
    reports_json(['error' => 'The report could not be saved right now.'], 500);
}

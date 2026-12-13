<?php
declare(strict_types=1);

require_once __DIR__ . '/server.php';
require_once __DIR__ . '/report_docx.php';

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');

function payment_request_token(): string
{
    $token = $_POST['orderToken'] ?? '';
    return is_string($token) && preg_match('/^[a-f0-9]{64}$/', $token) ? $token : '';
}

function payment_validate_report(string $json): array
{
    if (strlen($json) > 1_000_000) {
        throw new LengthException('The report is too large to export.');
    }
    $data = json_decode($json, true, 32, JSON_THROW_ON_ERROR);
    if (!is_array($data)) {
        throw new UnexpectedValueException('The report data is invalid.');
    }

    $allowedFields = [
        'studentName', 'matricNumber', 'qualification', 'department', 'institution', 'academicYear',
        'coverColour', 'organisation', 'location', 'startDate', 'endDate', 'workSupervisor',
        'academicSupervisor', 'dedication', 'acknowledgements', 'executiveSummary', 'figuresList',
        'background', 'objectives', 'importance', 'definitions', 'abbreviations', 'orgHistory',
        'orgObjectives', 'orgStructure', 'products', 'activities', 'keyTasks', 'focusArea',
        'workMethods', 'theoryPractice', 'theorySimilarities', 'theoryDifferences', 'skillsLearned',
        'projectSummary', 'strengths', 'weaknesses', 'opportunities', 'threats', 'positiveExperiences',
        'negativeExperiences', 'experiences', 'recommendations', 'conclusion', 'references', 'appendices',
        'projectLinks'
    ];
    foreach ($data as $key => $value) {
        if (!in_array($key, $allowedFields, true)) {
            throw new UnexpectedValueException('The report contains an unsupported field.');
        }
        if ($key === 'projectLinks') {
            if (!is_array($value) || count($value) > 10) {
                throw new UnexpectedValueException('The project links are invalid.');
            }
            foreach ($value as $link) {
                if (!is_array($link)
                    || !is_string($link['label'] ?? null)
                    || !is_string($link['url'] ?? null)
                    || strlen($link['label']) > 200
                    || strlen($link['url']) > 2048) {
                    throw new UnexpectedValueException('A project link has an invalid value.');
                }
            }
            continue;
        }
        if (!is_string($value) || strlen($value) > 200_000) {
            throw new UnexpectedValueException('A report field has an invalid value.');
        }
    }
    if (isset($data['coverColour']) && !in_array($data['coverColour'], ['blue', 'green'], true)) {
        throw new UnexpectedValueException('The report cover colour is invalid.');
    }
    return $data;
}

function payment_validate_evidence(): array
{
    $uploads = $_FILES['evidence'] ?? null;
    if ($uploads === null) {
        return [];
    }
    if (!is_array($uploads['name'] ?? null) || count($uploads['name']) > 10) {
        throw new UnexpectedValueException('The screenshot attachments are invalid.');
    }

    $totalBytes = 0;
    $evidence = [];
    foreach ($uploads['name'] as $index => $originalName) {
        $error = $uploads['error'][$index] ?? UPLOAD_ERR_NO_FILE;
        if ($error === UPLOAD_ERR_NO_FILE) {
            continue;
        }
        if ($error !== UPLOAD_ERR_OK) {
            throw new RuntimeException('A screenshot could not be uploaded.');
        }
        $path = $uploads['tmp_name'][$index] ?? '';
        $size = (int) ($uploads['size'][$index] ?? 0);
        $totalBytes += $size;
        if (!is_uploaded_file($path) || $size < 1 || $size > 3_000_000 || $totalBytes > 6_000_000) {
            throw new LengthException('Screenshots must be valid images and total no more than 6 MB.');
        }
        $image = getimagesize($path);
        if ($image === false || !in_array($image['mime'] ?? '', ['image/png', 'image/jpeg'], true)) {
            throw new UnexpectedValueException('Word export supports PNG and JPEG screenshots. Convert other formats before exporting.');
        }
        $name = basename((string) $originalName);
        $evidence[] = [
            'path' => $path,
            'name' => $name !== '' ? $name : 'Screenshot ' . (count($evidence) + 1),
            'mime' => $image['mime']
        ];
    }
    return $evidence;
}

try {
    $database = payment_database();
} catch (Throwable $error) {
    error_log('Payment database unavailable: ' . $error->getMessage());
    payment_json_response(['error' => 'Payment storage is unavailable. Check the server setup.'], 500);
}

$action = $_GET['action'] ?? '';
if ($action === 'availability' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    if (payment_admin_password() === '' || !class_exists(PharData::class)) {
        payment_json_response(['error' => 'Paid Word export is not configured on the server yet.'], 503);
    }
    payment_json_response(['available' => true]);
}

if ($action === 'create' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    if (payment_admin_password() === '') {
        payment_json_response(['error' => 'Manual Word verification is not configured on the server yet.'], 503);
    }
    try {
        $input = json_decode((string) file_get_contents('php://input'), true, 8, JSON_THROW_ON_ERROR);
        $reference = trim((string) ($input['transactionReference'] ?? ''));
        if (strlen($reference) < 4 || strlen($reference) > 120 || preg_match('/[\x00-\x1F\x7F<>]/', $reference)) {
            payment_json_response(['error' => 'Enter a valid MTN transaction reference.'], 400);
        }
        $token = bin2hex(random_bytes(32));
        $database->beginTransaction();
        $statement = $database->prepare(
            'INSERT INTO payment_orders (token_hash, transaction_reference, status)
             VALUES (:token_hash, :reference, "pending")'
        );
        $statement->execute([
            ':token_hash' => hash('sha256', $token),
            ':reference' => $reference
        ]);
        platform_log_activity('payment_requested');
        $database->commit();
        payment_json_response(['orderToken' => $token, 'status' => 'pending']);
    } catch (PDOException $error) {
        if ($database->inTransaction()) {
            $database->rollBack();
        }
        if (($error->errorInfo[1] ?? null) === 1062) {
            payment_json_response(['error' => 'That transaction reference has already been submitted.'], 409);
        }
        error_log('Payment request could not be stored: ' . $error->getMessage());
        payment_json_response(['error' => 'The payment reference could not be submitted. Try again later.'], 500);
    } catch (Throwable $error) {
        if ($database->inTransaction()) {
            $database->rollBack();
        }
        if ($error instanceof JsonException || $error instanceof LengthException || $error instanceof UnexpectedValueException) {
            payment_json_response(['error' => 'Enter a valid payment reference.'], 400);
        }
        error_log('Payment request failed: ' . $error->getMessage());
        payment_json_response(['error' => 'The payment reference could not be submitted. Try again later.'], 500);
    }
}

if ($action === 'status' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    $token = $_GET['token'] ?? '';
    if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/', $token)) {
        payment_json_response(['error' => 'This payment request is invalid.'], 400);
    }
    $statement = $database->prepare('SELECT status FROM payment_orders WHERE token_hash = :token_hash');
    $statement->execute([':token_hash' => hash('sha256', $token)]);
    $order = $statement->fetch();
    if (!$order) {
        payment_json_response(['error' => 'This payment request was not found or has expired.'], 404);
    }
    payment_json_response(['status' => $order['status']]);
}

if ($action === 'download' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $token = payment_request_token();
    if ($token === '') {
        payment_json_response(['error' => 'This payment approval is invalid.'], 400);
    }
    $claimed = false;
    $path = '';
    try {
        $data = payment_validate_report((string) ($_POST['report'] ?? ''));
        $evidence = payment_validate_evidence();
        $database->beginTransaction();
        $claim = $database->prepare(
            'UPDATE payment_orders SET status = "processing"
             WHERE token_hash = :token_hash AND status = "approved"'
        );
        $claim->execute([':token_hash' => hash('sha256', $token)]);
        if ($claim->rowCount() !== 1) {
            $database->rollBack();
            payment_json_response(['error' => 'This payment is not approved or has already been used.'], 409);
        }
        $database->commit();
        $claimed = true;

        $path = report_docx_create($data, $evidence);
        $document = file_get_contents($path);
        if ($document === false) {
            throw new RuntimeException('The Word file could not be read.');
        }
        if (!unlink($path)) {
            throw new RuntimeException('Could not remove the temporary Word document.');
        }
        $path = '';
        $database->beginTransaction();
        $database->prepare(
            'UPDATE payment_orders SET status = "used", reviewed_at = CURRENT_TIMESTAMP
             WHERE token_hash = :token_hash AND status = "processing"'
        )->execute([':token_hash' => hash('sha256', $token)]);
        platform_log_activity('payment_downloaded');
        $database->commit();

        header('Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        header('Content-Disposition: attachment; filename="HND-Internship-Report.docx"');
        header('Content-Length: ' . strlen($document));
        header('Cache-Control: no-store');
        echo $document;
        exit;
    } catch (JsonException | LengthException | UnexpectedValueException $error) {
        if ($database->inTransaction()) {
            $database->rollBack();
        }
        if ($claimed) {
            $database->prepare(
                'UPDATE payment_orders SET status = "approved"
                 WHERE token_hash = :token_hash AND status = "processing"'
            )->execute([':token_hash' => hash('sha256', $token)]);
        }
        payment_json_response(['error' => $error->getMessage()], 400);
    } catch (Throwable $error) {
        if ($database->inTransaction()) {
            $database->rollBack();
        }
        if ($claimed) {
            $database->prepare(
                'UPDATE payment_orders SET status = "approved"
                 WHERE token_hash = :token_hash AND status = "processing"'
            )->execute([':token_hash' => hash('sha256', $token)]);
        }
        if ($path !== '' && is_file($path)) {
            unlink($path);
        }
        error_log('Word export failed: ' . $error->getMessage());
        payment_json_response(['error' => 'Word export failed. Your approval remains available; try again or contact the administrator.'], 500);
    }
}

payment_json_response(['error' => 'Unsupported payment request.'], 404);

<?php
declare(strict_types=1);

function timetable_json(array $payload, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function timetable_column_index(string $reference): int
{
    if (!preg_match('/^([A-Z]+)/i', $reference, $match)) {
        return -1;
    }
    $index = 0;
    foreach (str_split(strtoupper($match[1])) as $letter) {
        $index = $index * 26 + ord($letter) - 64;
    }
    return $index - 1;
}

function timetable_find_header(array $rows): ?int
{
    foreach ($rows as $rowIndex => $row) {
        $headers = array_map(
            static fn ($value): string => preg_replace('/[\s-]+/u', '_', strtolower(trim((string) $value))) ?? '',
            $row
        );
        $hasDay = count(array_intersect($headers, ['day', 'weekday'])) > 0;
        $hasStart = count(array_intersect($headers, ['start_time', 'start', 'starttime'])) > 0;
        $hasCourse = count(array_intersect($headers, ['course_name', 'course', 'subject'])) > 0;
        $hasLecturer = count(array_intersect($headers, ['lecturer', 'instructor'])) > 0;
        if ($hasDay && $hasStart && $hasCourse && $hasLecturer) {
            return $rowIndex;
        }
    }
    return null;
}

function timetable_rows_from_matrix(array $matrix): array
{
    $headerIndex = timetable_find_header($matrix);
    if ($headerIndex === null) {
        throw new InvalidArgumentException(
            'No standard timetable header was found. Include day, start_time, course_name, and lecturer columns.'
        );
    }
    $rows = array_slice($matrix, $headerIndex);
    if (count($rows) > 201) {
        throw new InvalidArgumentException('A timetable can contain at most 200 classes.');
    }
    return $rows;
}

function timetable_read_docx(string $uploadedPath): array
{
    if (!class_exists(PharData::class) || !function_exists('simplexml_load_string')) {
        throw new RuntimeException('DOCX upload requires PHP Phar and SimpleXML support.');
    }
    $temporaryBase = tempnam(sys_get_temp_dir(), 'rhibms-docx-');
    if ($temporaryBase === false) {
        throw new RuntimeException('A temporary file could not be created.');
    }
    $archivePath = $temporaryBase . '.zip';
    if (!rename($temporaryBase, $archivePath)) {
        @unlink($temporaryBase);
        throw new RuntimeException('The Word document could not be prepared.');
    }

    try {
        if (!copy($uploadedPath, $archivePath)) {
            throw new RuntimeException('The Word document could not be read.');
        }
        $archive = new PharData($archivePath);
        $documentPath = 'word/document.xml';
        if (!isset($archive[$documentPath])) {
            throw new InvalidArgumentException('The .docx file does not contain a Word document.');
        }
        if ($archive[$documentPath]->getSize() > 10 * 1024 * 1024) {
            throw new InvalidArgumentException('The Word document content is too large to process.');
        }
        $document = simplexml_load_string(
            $archive[$documentPath]->getContent(),
            SimpleXMLElement::class,
            LIBXML_NONET | LIBXML_NOCDATA
        );
        if ($document === false) {
            throw new InvalidArgumentException('The Word document XML is invalid.');
        }

        $tables = $document->xpath('//*[local-name()="tbl"]') ?: [];
        foreach ($tables as $table) {
            $matrix = [];
            $tableRows = $table->xpath('./*[local-name()="tr"]') ?: [];
            foreach ($tableRows as $tableRow) {
                $row = [];
                $cells = $tableRow->xpath('./*[local-name()="tc"]') ?: [];
                foreach ($cells as $cell) {
                    $textNodes = $cell->xpath('.//*[local-name()="t"]') ?: [];
                    $row[] = trim(implode('', array_map(static fn ($node): string => (string) $node, $textNodes)));
                }
                if ($row) {
                    $matrix[] = $row;
                }
            }
            if (timetable_find_header($matrix) !== null) {
                return timetable_rows_from_matrix($matrix);
            }
        }
        throw new InvalidArgumentException('No standard timetable table was found in the Word document.');
    } finally {
        unset($archive);
        if (is_file($archivePath)) {
            unlink($archivePath);
        }
    }
}

function timetable_read_pdf(string $uploadedPath): array
{
    $autoload = __DIR__ . DIRECTORY_SEPARATOR . 'vendor' . DIRECTORY_SEPARATOR . 'autoload.php';
    if (!is_file($autoload)) {
        throw new RuntimeException('PDF parsing is not installed. Run composer install on the server.');
    }
    require_once $autoload;
    if (!class_exists(\Smalot\PdfParser\Parser::class)) {
        throw new RuntimeException('The configured PDF parser dependency is unavailable.');
    }

    $parser = new \Smalot\PdfParser\Parser();
    $document = $parser->parseFile($uploadedPath);
    $text = str_replace("\u{00A0}", ' ', $document->getText());
    $matrix = [];
    foreach (preg_split('/\R/u', $text) ?: [] as $line) {
        $line = trim($line);
        if ($line === '') {
            continue;
        }
        if (str_contains($line, '|')) {
            $cells = explode('|', $line);
        } elseif (str_contains($line, "\t")) {
            $cells = explode("\t", $line);
        } else {
            $cells = preg_split('/ {2,}/u', $line) ?: [];
        }
        $cells = array_map(static fn ($cell): string => trim((string) $cell), $cells);
        if (count($cells) > 1 && count(array_filter($cells, static fn (string $cell): bool => $cell !== '')) > 1) {
            $matrix[] = $cells;
        }
        if (count($matrix) > 201) {
            throw new InvalidArgumentException('A timetable can contain at most 200 classes.');
        }
    }
    return timetable_rows_from_matrix($matrix);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    timetable_json(['error' => 'Upload a searchable PDF or .docx timetable using a POST request.'], 405);
}
if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
    timetable_json(['error' => 'Choose a PDF or Word timetable file to upload.'], 400);
}
$file = $_FILES['file'];
if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'] ?? '')) {
    timetable_json(['error' => 'The timetable could not be uploaded. Choose a valid PDF or .docx file and try again.'], 400);
}
if (($file['size'] ?? 0) > 10 * 1024 * 1024) {
    timetable_json(['error' => 'Choose a timetable smaller than 10 MB.'], 413);
}
$extension = strtolower(pathinfo((string) ($file['name'] ?? ''), PATHINFO_EXTENSION));
if (!in_array($extension, ['pdf', 'docx'], true)) {
    timetable_json(['error' => 'Only searchable PDF and .docx timetable files are supported.'], 415);
}
if ($extension === 'pdf') {
    $autoload = __DIR__ . DIRECTORY_SEPARATOR . 'vendor' . DIRECTORY_SEPARATOR . 'autoload.php';
    if (!is_file($autoload)) {
        timetable_json(['error' => 'PDF parsing is not installed. Run composer install on the server.'], 503);
    }
    require_once $autoload;
    if (!class_exists(\Smalot\PdfParser\Parser::class)) {
        timetable_json(['error' => 'The configured PDF parser dependency is unavailable.'], 503);
    }
}
if ($extension === 'docx' && (!class_exists(PharData::class) || !function_exists('simplexml_load_string'))) {
    timetable_json(['error' => 'DOCX parsing requires PHP Phar and SimpleXML support.'], 503);
}

try {
    if ($extension === 'pdf') {
        $handle = fopen($file['tmp_name'], 'rb');
        $signature = $handle ? fread($handle, 5) : '';
        if (is_resource($handle)) {
            fclose($handle);
        }
        if ($signature !== '%PDF-') {
            throw new InvalidArgumentException('The uploaded file is not a valid PDF.');
        }
        $rows = timetable_read_pdf($file['tmp_name']);
    } else {
        $handle = fopen($file['tmp_name'], 'rb');
        $signature = $handle ? fread($handle, 2) : '';
        if (is_resource($handle)) {
            fclose($handle);
        }
        if ($signature !== 'PK') {
            throw new InvalidArgumentException('The uploaded file is not a valid .docx document.');
        }
        $rows = timetable_read_docx($file['tmp_name']);
    }
    timetable_json(['rows' => $rows]);
} catch (InvalidArgumentException $error) {
    timetable_json(['error' => $error->getMessage()], 422);
} catch (Throwable $error) {
    error_log('Timetable document parse failed: ' . $error->getMessage());
    timetable_json(['error' => 'This timetable document could not be read. Use the required header row and try again.'], 422);
}

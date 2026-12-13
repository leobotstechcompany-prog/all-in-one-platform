<?php
declare(strict_types=1);

function restaurant_json(array $data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function restaurant_database(): PDO
{
    return platform_database();
}

function restaurant_price_in_xaf(string $price): ?int
{
    $amountPattern = '(?:\d+|\d{1,3}(?:,\d{3})+)';
    if (!preg_match('/^(?:(?:XAF|FCFA)\s*)?(' . $amountPattern . ')(?:\s*(?:XAF|FCFA))?$/i', trim($price), $match)) {
        return null;
    }
    $digits = str_replace(',', '', $match[1]);
    if (strlen($digits) > 9) {
        return null;
    }
    return (int) $digits;
}

function restaurant_sales_date($value): ?string
{
    if (!is_string($value) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
        return null;
    }
    [$year, $month, $day] = array_map('intval', explode('-', $value));
    if (!checkdate($month, $day, $year) || $value > date('Y-m-d')) {
        return null;
    }
    return $value;
}

function restaurant_manager_password(): string
{
    $password = getenv('SCHOOL_RESTAURANT_ADMIN_PASSWORD');
    return is_string($password) ? $password : '';
}

function restaurant_start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_name('school_restaurant_manager');
    session_set_cookie_params([
        'httponly' => true,
        'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'samesite' => 'Strict',
        'path' => '/'
    ]);
    session_start();
}

restaurant_start_session();
if (!isset($_SESSION['restaurant_csrf']) || !is_string($_SESSION['restaurant_csrf'])) {
    $_SESSION['restaurant_csrf'] = bin2hex(random_bytes(32));
}

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header('Cache-Control: no-store');

$apiAction = $_GET['api'] ?? '';
if (is_string($apiAction) && $apiAction !== '') {
    try {
        $database = restaurant_database();

        if ($apiAction === 'state' && $_SERVER['REQUEST_METHOD'] === 'GET') {
            $items = $database->query(
                'SELECT id, name, description, category, price, available
                 FROM restaurant_menu ORDER BY category, name'
            )->fetchAll();
            $announcement = $database->query(
                'SELECT id, message, created_at FROM restaurant_announcements ORDER BY id DESC LIMIT 1'
            )->fetch();
            restaurant_json([
                'items' => $items,
                'announcement' => $announcement ?: null,
                'isManager' => !empty($_SESSION['restaurant_manager']),
                'csrf' => $_SESSION['restaurant_csrf']
            ]);
        }

        if ($apiAction === 'sales' && $_SERVER['REQUEST_METHOD'] === 'GET') {
            if (empty($_SESSION['restaurant_manager'])) {
                restaurant_json(['error' => 'Sign in as the eatery manager to view sales.'], 403);
            }
            $saleDate = restaurant_sales_date($_GET['date'] ?? date('Y-m-d'));
            if ($saleDate === null) {
                restaurant_json(['error' => 'Choose a valid sales date that is not in the future.'], 422);
            }

            $savedSales = $database->prepare(
                'SELECT item_name, unit_price, quantity
                 FROM restaurant_sales WHERE sale_date = :sale_date ORDER BY item_name'
            );
            $savedSales->execute([':sale_date' => $saleDate]);
            $salesByName = [];
            foreach ($savedSales->fetchAll() as $sale) {
                $salesByName[strtolower($sale['item_name'])] = $sale;
            }

            $items = [];
            $menuItems = $database->query('SELECT name, price FROM restaurant_menu ORDER BY name')->fetchAll();
            foreach ($menuItems as $menuItem) {
                $key = strtolower($menuItem['name']);
                $saved = $salesByName[$key] ?? null;
                $items[] = [
                    'name' => $menuItem['name'],
                    'unitPrice' => $saved ? (int) $saved['unit_price'] : restaurant_price_in_xaf($menuItem['price']),
                    'quantity' => $saved ? (int) $saved['quantity'] : 0
                ];
                unset($salesByName[$key]);
            }
            foreach ($salesByName as $sale) {
                $items[] = [
                    'name' => $sale['item_name'],
                    'unitPrice' => (int) $sale['unit_price'],
                    'quantity' => (int) $sale['quantity']
                ];
            }

            $totals = $database->prepare(
                'SELECT COALESCE(SUM(quantity), 0) AS total_quantity,
                        COALESCE(SUM(quantity * unit_price), 0) AS total_revenue
                 FROM restaurant_sales WHERE sale_date = :sale_date'
            );
            $totals->execute([':sale_date' => $saleDate]);
            $summary = $totals->fetch();
            restaurant_json([
                'date' => $saleDate,
                'items' => $items,
                'totalQuantity' => (int) $summary['total_quantity'],
                'totalRevenue' => (int) $summary['total_revenue']
            ]);
        }

        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            restaurant_json(['error' => 'Unsupported request method.'], 405);
        }
        $payload = json_decode((string) file_get_contents('php://input'), true);
        if (!is_array($payload)) {
            restaurant_json(['error' => 'The request data is invalid.'], 400);
        }
        $submittedCsrf = $payload['csrf'] ?? '';
        if (!is_string($submittedCsrf) || !hash_equals($_SESSION['restaurant_csrf'], $submittedCsrf)) {
            restaurant_json(['error' => 'The request could not be verified. Reload the page and try again.'], 403);
        }

        if ($apiAction === 'login') {
            $configuredPassword = restaurant_manager_password();
            $password = $payload['password'] ?? '';
            if ($configuredPassword === '') {
                restaurant_json(['error' => 'The manager password is not configured on the server.'], 503);
            }
            if (!is_string($password) || !hash_equals($configuredPassword, $password)) {
                restaurant_json(['error' => 'The manager password is incorrect.'], 401);
            }
            platform_log_activity('restaurant_manager_logged_in');
            session_regenerate_id(true);
            $_SESSION['restaurant_manager'] = true;
            $_SESSION['restaurant_csrf'] = bin2hex(random_bytes(32));
            restaurant_json(['ok' => true, 'csrf' => $_SESSION['restaurant_csrf']]);
        }

        if (empty($_SESSION['restaurant_manager'])) {
            restaurant_json(['error' => 'Sign in as the eatery manager to perform this action.'], 403);
        }

        if ($apiAction === 'logout') {
            platform_log_activity('restaurant_manager_logged_out');
            unset($_SESSION['restaurant_manager']);
            $_SESSION['restaurant_csrf'] = bin2hex(random_bytes(32));
            restaurant_json(['ok' => true]);
        }

        if ($apiAction === 'record-sales' && isset($payload['items']) && is_array($payload['items'])) {
            $saleDate = restaurant_sales_date($payload['date'] ?? null);
            if ($saleDate === null) {
                restaurant_json(['error' => 'Choose a valid sales date that is not in the future.'], 422);
            }
            if (count($payload['items']) === 0 || count($payload['items']) > 60) {
                restaurant_json(['error' => 'Record sales for between 1 and 60 menu items.'], 422);
            }

            $menuPrices = [];
            foreach ($database->query('SELECT name, price FROM restaurant_menu')->fetchAll() as $menuItem) {
                $menuPrices[strtolower($menuItem['name'])] = restaurant_price_in_xaf($menuItem['price']);
            }
            $existingSalesQuery = $database->prepare(
                'SELECT item_name, unit_price
                 FROM restaurant_sales WHERE sale_date = :sale_date'
            );
            $existingSalesQuery->execute([':sale_date' => $saleDate]);
            $existingPrices = [];
            foreach ($existingSalesQuery->fetchAll() as $sale) {
                $existingPrices[strtolower($sale['item_name'])] = (int) $sale['unit_price'];
            }

            $sales = [];
            $seenNames = [];
            foreach ($payload['items'] as $item) {
                if (!is_array($item)
                    || !is_string($item['name'] ?? null)
                    || trim($item['name']) === ''
                    || strlen($item['name']) > 100
                    || !is_int($item['quantity'] ?? null)
                    || $item['quantity'] < 0
                    || $item['quantity'] > 100000) {
                    restaurant_json(['error' => 'One or more sales rows are invalid. Check the meal name and quantity.'], 422);
                }
                $name = trim($item['name']);
                $key = strtolower($name);
                if (isset($seenNames[$key])) {
                    restaurant_json(['error' => 'Each meal can appear only once in a sales update.'], 422);
                }
                $seenNames[$key] = true;
                $unitPrice = $existingPrices[$key] ?? ($menuPrices[$key] ?? null);
                if ($unitPrice === null) {
                    if ($item['quantity'] === 0) {
                        continue;
                    }
                    restaurant_json(['error' => 'Set a whole-number XAF price for every meal with sales.'], 422);
                }
                $sales[] = [
                    'name' => $name,
                    'quantity' => $item['quantity'],
                    'unit_price' => $unitPrice
                ];
            }

            $database->beginTransaction();
            try {
                $saveSale = $database->prepare(
                    'INSERT INTO restaurant_sales (sale_date, item_name, unit_price, quantity)
                     VALUES (:sale_date, :item_name, :unit_price, :quantity)
                     ON DUPLICATE KEY UPDATE
                        unit_price = VALUES(unit_price),
                        quantity = VALUES(quantity),
                        updated_at = CURRENT_TIMESTAMP'
                );
                foreach ($sales as $sale) {
                    $saveSale->execute([
                        ':sale_date' => $saleDate,
                        ':item_name' => $sale['name'],
                        ':unit_price' => $sale['unit_price'],
                        ':quantity' => $sale['quantity']
                    ]);
                }
                platform_log_activity('restaurant_sales_recorded');
                $database->commit();
            } catch (Throwable $error) {
                if ($database->inTransaction()) {
                    $database->rollBack();
                }
                throw $error;
            }
            restaurant_json(['ok' => true]);
        }

        if ($apiAction === 'publish' && isset($payload['items']) && is_array($payload['items'])) {
            if (count($payload['items']) > 60) {
                restaurant_json(['error' => 'A menu can contain at most 60 items.'], 422);
            }
            $items = [];
            $seenItemNames = [];
            foreach ($payload['items'] as $item) {
                if (!is_array($item)
                    || !is_string($item['name'] ?? null)
                    || trim($item['name']) === ''
                    || strlen($item['name']) > 100
                    || !is_string($item['description'] ?? null)
                    || strlen($item['description']) > 500
                    || !is_string($item['category'] ?? null)
                    || strlen($item['category']) > 60
                    || !is_string($item['price'] ?? null)
                    || strlen($item['price']) > 40
                    || !is_bool($item['available'] ?? null)) {
                    restaurant_json(['error' => 'One or more menu items are invalid. Check the item fields and try again.'], 422);
                }
                $itemKey = strtolower(trim($item['name']));
                if (isset($seenItemNames[$itemKey])) {
                    restaurant_json(['error' => 'Menu item names must be unique so daily sales can be tracked accurately.'], 422);
                }
                $seenItemNames[$itemKey] = true;
                $items[] = [
                    'name' => trim($item['name']),
                    'description' => trim($item['description']),
                    'category' => trim($item['category']),
                    'price' => trim($item['price']),
                    'available' => $item['available'] ? 1 : 0
                ];
            }
            $message = trim(is_string($payload['message'] ?? null) ? $payload['message'] : '');
            if (strlen($message) > 240) {
                restaurant_json(['error' => 'The announcement must be 240 characters or fewer.'], 422);
            }
            if ($message === '') {
                $message = 'The eatery menu has been updated. Check the latest food availability in the School Restaurant Portal.';
            }

            $database->beginTransaction();
            try {
                $database->exec('DELETE FROM restaurant_menu');
                $insertItem = $database->prepare(
                    'INSERT INTO restaurant_menu (name, description, category, price, available)
                     VALUES (:name, :description, :category, :price, :available)'
                );
                foreach ($items as $item) {
                    $insertItem->execute([
                        ':name' => $item['name'],
                        ':description' => $item['description'],
                        ':category' => $item['category'],
                        ':price' => $item['price'],
                        ':available' => $item['available']
                    ]);
                }
                $insertAnnouncement = $database->prepare(
                    'INSERT INTO restaurant_announcements (message) VALUES (:message)'
                );
                $insertAnnouncement->execute([':message' => $message]);
                platform_log_activity('restaurant_menu_published');
                $database->commit();
            } catch (Throwable $error) {
                if ($database->inTransaction()) {
                    $database->rollBack();
                }
                throw $error;
            }
            restaurant_json(['ok' => true]);
        }

        restaurant_json(['error' => 'Unknown restaurant portal action.'], 404);
    } catch (Throwable $error) {
        error_log('School restaurant portal failed: ' . $error->getMessage());
        restaurant_json(['error' => 'The restaurant portal could not complete this request. Check the server configuration and try again.'], 500);
    }
}

restaurant_json(['error' => 'An API action is required.'], 400);

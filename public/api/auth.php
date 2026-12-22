<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

require_once __DIR__ . '/auth_lib.php';

function authRespondJson(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function readAuthJsonBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || strlen($raw) > 16384) {
        authRespondJson(400, ['error' => 'Invalid request payload.']);
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        authRespondJson(400, ['error' => 'Invalid JSON request payload.']);
    }
    return $decoded;
}

$baseDataRoot = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data';
ensureDataDirectorySecurity($baseDataRoot);

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$action = isset($_GET['action']) && is_string($_GET['action']) ? strtolower(trim($_GET['action'])) : '';

if ($method === 'POST' && $action === 'login') {
    $body = readAuthJsonBody();
    $username = isset($body['username']) && is_string($body['username']) ? trim($body['username']) : '';
    $password = isset($body['password']) && is_string($body['password']) ? $body['password'] : '';

    if ($username === '' || $password === '') {
        authRespondJson(400, ['error' => 'Username and password are required.']);
    }

    if (!verifyEditorCredentials($username, $password)) {
        usleep(250000);
        authRespondJson(401, ['error' => 'Invalid username or password.']);
    }

    $session = createEditorSession($baseDataRoot, $username);
    authRespondJson(200, $session);
}

if ($method === 'GET' && $action === 'me') {
    $session = getAuthenticatedSession($baseDataRoot);
    if ($session === null) {
        authRespondJson(401, ['authenticated' => false, 'error' => 'Authentication required.']);
    }
    authRespondJson(200, [
        'authenticated' => true,
        'username' => $session['username'] ?? 'editor',
    ]);
}

if ($method === 'POST' && $action === 'logout') {
    revokeEditorSession($baseDataRoot);
    authRespondJson(200, ['loggedOut' => true]);
}

authRespondJson(404, ['error' => 'Unknown auth endpoint.']);

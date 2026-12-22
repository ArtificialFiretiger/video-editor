<?php
declare(strict_types=1);

if (basename((string)($_SERVER['SCRIPT_FILENAME'] ?? '')) === 'auth_lib.php') {
    http_response_code(403);
    exit;
}

const AUTH_PBKDF2_ITERS = 120000;
const AUTH_DEFAULT_USER_SALT = 'cef8f430659192b012f3bd1a2327b4c0';
const AUTH_DEFAULT_USER_HASH = '064ce71c326379e2bd15b423104b05dfe4dba04dd11984084e32bec7ad3f4537';
const AUTH_DEFAULT_PASS_SALT = 'd8e7afbd6013e54b284997fd00f811db';
const AUTH_DEFAULT_PASS_HASH = '2c29e12a472e57c272d330a328d51f55b1e95d08b6630b2f0fdff7741b54b0d0';
const AUTH_SESSION_TTL_SEC = 43200; // 12 hours

function ensureDataDirectorySecurity(string $baseDataRoot): void {
    if (!is_dir($baseDataRoot)) {
        @mkdir($baseDataRoot, 0755, true);
    }
    $guardFile = $baseDataRoot . DIRECTORY_SEPARATOR . 'index.php';
    if (!file_exists($guardFile)) {
        @file_put_contents($guardFile, "<?php http_response_code(403);\n");
    }
    $htaccess = $baseDataRoot . DIRECTORY_SEPARATOR . '.htaccess';
    if (!file_exists($htaccess)) {
        $rules = "<IfModule mod_authz_core.c>\n    Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n</IfModule>\n";
        @file_put_contents($htaccess, $rules);
    }
}

function constantTimePbkdf2Match(string $input, string $saltHex, string $expectedHex): bool {
    $salt = @hex2bin($saltHex);
    $expected = @hex2bin($expectedHex);
    if ($salt === false || $expected === false) {
        return false;
    }
    $derived = hash_pbkdf2('sha256', $input, $salt, AUTH_PBKDF2_ITERS, 32, true);
    return hash_equals($expected, $derived);
}

function verifyEditorCredentials(string $username, string $password): bool {
    $envUser = getenv('EDITOR_USERNAME');
    $envPass = getenv('EDITOR_PASSWORD');

    $userOk = false;
    if (is_string($envUser) && $envUser !== '') {
        $userOk = hash_equals(
            hash('sha256', $envUser, true),
            hash('sha256', $username, true)
        );
    } else {
        $userOk = constantTimePbkdf2Match($username, AUTH_DEFAULT_USER_SALT, AUTH_DEFAULT_USER_HASH);
    }

    $passOk = false;
    if (is_string($envPass) && $envPass !== '') {
        $passOk = hash_equals(
            hash('sha256', $envPass, true),
            hash('sha256', $password, true)
        );
    } else {
        $passOk = constantTimePbkdf2Match($password, AUTH_DEFAULT_PASS_SALT, AUTH_DEFAULT_PASS_HASH);
    }

    return $userOk && $passOk;
}

function getBearerTokenFromRequest(): ?string {
    $header = '';
    if (isset($_SERVER['HTTP_AUTHORIZATION']) && is_string($_SERVER['HTTP_AUTHORIZATION'])) {
        $header = $_SERVER['HTTP_AUTHORIZATION'];
    } elseif (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION']) && is_string($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        $header = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    } elseif (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower((string)$k) === 'authorization' && is_string($v)) {
                    $header = $v;
                    break;
                }
            }
        }
    }

    if (preg_match('/^Bearer\s+([a-fA-F0-9]{32,128})$/', trim($header), $m)) {
        return $m[1];
    }
    return null;
}

function getSessionsFilePath(string $baseDataRoot): string {
    ensureDataDirectorySecurity($baseDataRoot);
    return $baseDataRoot . DIRECTORY_SEPARATOR . 'sessions.json';
}

function loadActiveSessions(string $baseDataRoot): array {
    $file = getSessionsFilePath($baseDataRoot);
    if (!is_file($file)) {
        return [];
    }
    $raw = @file_get_contents($file);
    $decoded = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($decoded)) {
        return [];
    }
    $now = time();
    $active = [];
    foreach ($decoded as $hash => $info) {
        if (is_string($hash) && is_array($info) && isset($info['expiresAt']) && (int)$info['expiresAt'] > $now) {
            $active[$hash] = $info;
        }
    }
    return $active;
}

function saveActiveSessions(string $baseDataRoot, array $sessions): void {
    $file = getSessionsFilePath($baseDataRoot);
    @file_put_contents($file, json_encode($sessions, JSON_UNESCAPED_SLASHES), LOCK_EX);
}

function createEditorSession(string $baseDataRoot, string $username): array {
    $token = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $token);
    $expiresAt = time() + AUTH_SESSION_TTL_SEC;

    $sessions = loadActiveSessions($baseDataRoot);
    $sessions[$tokenHash] = [
        'username' => $username,
        'expiresAt' => $expiresAt,
    ];
    saveActiveSessions($baseDataRoot, $sessions);

    return [
        'token' => $token,
        'username' => $username,
        'expiresAt' => $expiresAt * 1000,
    ];
}

function getAuthenticatedSession(string $baseDataRoot): ?array {
    $token = getBearerTokenFromRequest();
    if ($token === null) {
        return null;
    }
    $tokenHash = hash('sha256', $token);
    $sessions = loadActiveSessions($baseDataRoot);
    foreach ($sessions as $storedHash => $info) {
        if (hash_equals((string)$storedHash, $tokenHash)) {
            return $info;
        }
    }
    return null;
}

function revokeEditorSession(string $baseDataRoot): void {
    $token = getBearerTokenFromRequest();
    if ($token === null) {
        return;
    }
    $tokenHash = hash('sha256', $token);
    $sessions = loadActiveSessions($baseDataRoot);
    if (isset($sessions[$tokenHash])) {
        unset($sessions[$tokenHash]);
        saveActiveSessions($baseDataRoot, $sessions);
    }
}

<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');

require_once __DIR__ . '/auth_lib.php';

function respondJson(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

$baseDataRoot = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data';
$dataDir = $baseDataRoot . DIRECTORY_SEPARATOR . 'projects';

if (!is_dir($dataDir)) {
    if (!@mkdir($dataDir, 0755, true) && !is_dir($dataDir)) {
        respondJson(500, ['error' => 'Failed to initialize server project storage directory.']);
    }
}

// Protect data directories from directory listing and direct web access
ensureDataDirectorySecurity($baseDataRoot);
$projGuardFile = $dataDir . DIRECTORY_SEPARATOR . 'index.php';
if (!file_exists($projGuardFile)) {
    @file_put_contents($projGuardFile, "<?php http_response_code(403);\n");
}

$realDataDir = realpath($dataDir);
if ($realDataDir === false) {
    respondJson(500, ['error' => 'Server project storage directory is unavailable.']);
}

function resolveSafeProjectPath(string $realDataDir, string $id): ?string {
    if (!preg_match('/^[a-zA-Z0-9_-]{3,80}$/', $id)) {
        return null;
    }
    $candidate = $realDataDir . DIRECTORY_SEPARATOR . $id . '.json';
    if (strpos($candidate, $realDataDir . DIRECTORY_SEPARATOR) !== 0) {
        return null;
    }
    return $candidate;
}

function sanitizeSourceUrl($raw): ?string {
    if (!is_string($raw)) {
        return null;
    }
    $trimmed = trim($raw);
    if ($trimmed === '') {
        return null;
    }
    if (preg_match('/^(?:blob:|data:|javascript:|vbscript:)/i', $trimmed)) {
        return null;
    }
    if (!preg_match('/^(?:https?:\/\/|\/)/i', $trimmed)) {
        return null;
    }
    return substr($trimmed, 0, 2048);
}

function containsEmbeddedMedia(array $sources): bool {
    foreach ($sources as $src) {
        if (!is_array($src)) {
            continue;
        }
        $candidate = $src['sourceUrl'] ?? ($src['url'] ?? ($src['originalUrl'] ?? null));
        if (is_string($candidate) && preg_match('/^data:(?:video|audio|image)\//i', trim($candidate))) {
            return true;
        }
    }
    return false;
}

function sanitizeFilename($raw, string $fallbackTitle): string {
    if (is_string($raw) && trim($raw) !== '') {
        $base = basename(trim($raw));
    } else {
        $slug = preg_replace('/[^a-z0-9_-]+/i', '_', strtolower($fallbackTitle));
        $slug = trim((string)$slug, '_');
        $base = ($slug !== '' ? $slug : 'project') . '.json';
    }
    $cleaned = substr((string)preg_replace('/[^a-zA-Z0-9._-]/', '_', $base), 0, 100);
    if (substr($cleaned, -5) !== '.json') {
        $cleaned .= '.json';
    }
    return $cleaned;
}

function normalizeProjectRecord(string $id, array $body): array {
    $rawEdl = (isset($body['edl']) && is_array($body['edl'])) ? $body['edl'] : $body;
    $rawProject = $rawEdl['project'] ?? ($rawEdl['settings'] ?? null);
    $rawTracks = $rawEdl['tracks'] ?? null;
    $rawDecisions = $rawEdl['editDecisions'] ?? ($rawEdl['clips'] ?? null);
    $rawSources = $rawEdl['sources'] ?? ($rawEdl['mediaLibrary'] ?? []);

    if (
        !is_array($rawProject) ||
        !is_array($rawTracks) ||
        !is_array($rawDecisions) ||
        !is_array($rawSources)
    ) {
        respondJson(400, [
            'error' => 'Project JSON must contain project settings, tracks, sources, and editDecisions.',
        ]);
    }

    if (containsEmbeddedMedia($rawSources)) {
        respondJson(400, [
            'error' => 'Embedded media files are not permitted in project JSON files. Use source URLs only.',
        ]);
    }

    $title = (isset($rawProject['title']) && is_string($rawProject['title']) && trim($rawProject['title']) !== '')
        ? substr(trim($rawProject['title']), 0, 120)
        : 'Untitled Project';

    $sanitizedSources = [];
    $sourceUrlsSet = [];

    foreach ($rawSources as $src) {
        $s = is_array($src) ? $src : [];
        $sourceUrl = sanitizeSourceUrl($s['sourceUrl'] ?? ($s['originalUrl'] ?? ($s['url'] ?? null)));
        if ($sourceUrl !== null && $sourceUrl !== '') {
            $sourceUrlsSet[$sourceUrl] = true;
        }
        $item = [
            'id' => (isset($s['id']) && is_string($s['id'])) ? substr($s['id'], 0, 100) : ('src_' . bin2hex(random_bytes(4))),
            'name' => (isset($s['name']) && is_string($s['name'])) ? substr($s['name'], 0, 160) : 'Untitled Media',
            'type' => (isset($s['type']) && is_string($s['type'])) ? $s['type'] : 'video',
            'sourceUrl' => $sourceUrl,
            'duration' => (isset($s['duration']) && is_numeric($s['duration'])) ? max(0.0, (float)$s['duration']) : 5.0,
        ];
        if (isset($s['width']) && is_numeric($s['width']) && (float)$s['width'] > 0) {
            $item['width'] = (int)$s['width'];
        }
        if (isset($s['height']) && is_numeric($s['height']) && (float)$s['height'] > 0) {
            $item['height'] = (int)$s['height'];
        }
        if (isset($s['proceduralType']) && is_string($s['proceduralType']) && $s['proceduralType'] !== '') {
            $item['proceduralType'] = substr($s['proceduralType'], 0, 40);
        }
        $sanitizedSources[] = $item;
    }

    $sanitizedDecisions = [];
    $lastEnd = 0.0;
    $textOverlayCount = 0;

    foreach ($rawDecisions as $d) {
        $item = is_array($d) ? $d : [];
        $rawStart = $item['timelineStart'] ?? ($item['startTime'] ?? 0);
        $timelineStart = is_numeric($rawStart) ? max(0.0, (float)$rawStart) : 0.0;
        $duration = (isset($item['duration']) && is_numeric($item['duration'])) ? max(0.05, (float)$item['duration']) : 1.0;
        $lastEnd = max($lastEnd, $timelineStart + $duration);

        if (isset($item['type']) && $item['type'] === 'text') {
            $textOverlayCount++;
        }

        $item['timelineStart'] = $timelineStart;
        $item['duration'] = $duration;
        $sanitizedDecisions[] = $item;
    }

    $width = (isset($rawProject['width']) && is_numeric($rawProject['width']))
        ? max(120, min(7680, (int)$rawProject['width']))
        : 1920;
    $height = (isset($rawProject['height']) && is_numeric($rawProject['height']))
        ? max(120, min(7680, (int)$rawProject['height']))
        : 1080;
    $fps = (isset($rawProject['fps']) && is_numeric($rawProject['fps']))
        ? max(1, min(120, (int)$rawProject['fps']))
        : 30;
    $duration = $lastEnd > 0
        ? round($lastEnd * 1000) / 1000
        : ((isset($rawProject['duration']) && is_numeric($rawProject['duration'])) ? (float)$rawProject['duration'] : 10.0);

    $bgColor = (isset($rawProject['backgroundColor']) && is_string($rawProject['backgroundColor']) && preg_match('/^#[0-9a-fA-F]{3,8}$/', trim($rawProject['backgroundColor'])))
        ? trim($rawProject['backgroundColor'])
        : '#000000';

    $presetId = (isset($rawProject['presetId']) && is_string($rawProject['presetId']))
        ? substr($rawProject['presetId'], 0, 40)
        : '1080p';

    $exportedAt = (isset($rawEdl['exportedAt']) && is_string($rawEdl['exportedAt']))
        ? $rawEdl['exportedAt']
        : gmdate('c');

    $normalizedEdl = [
        'format' => 'video-studio-edl',
        'version' => '1.0',
        'exportedAt' => $exportedAt,
        'project' => [
            'id' => $id,
            'title' => $title,
            'width' => $width,
            'height' => $height,
            'fps' => $fps,
            'backgroundColor' => $bgColor,
            'duration' => $duration,
            'presetId' => $presetId,
        ],
        'tracks' => array_values($rawTracks),
        'sources' => $sanitizedSources,
        'editDecisions' => $sanitizedDecisions,
    ];

    $meta = [
        'id' => $id,
        'title' => $title,
        'filename' => sanitizeFilename($body['filename'] ?? null, $title),
        'uploadedAt' => (int)round(microtime(true) * 1000),
        'duration' => $duration,
        'width' => $width,
        'height' => $height,
        'fps' => $fps,
        'clipCount' => count($sanitizedDecisions),
        'sourceCount' => count($sanitizedSources),
        'sourceUrls' => array_keys($sourceUrlsSet),
        'textOverlayCount' => $textOverlayCount,
    ];

    $thumbRaw = $body['thumbnail'] ?? null;
    if (is_string($thumbRaw)) {
        $thumbTrim = trim($thumbRaw);
        if (
            $thumbTrim !== '' &&
            strlen($thumbTrim) <= 350000 &&
            (preg_match('/^data:image\/(?:jpeg|jpg|webp|png);base64,[A-Za-z0-9+\/=]+$/i', $thumbTrim) ||
                preg_match('/^(?:https?:\/\/|\/)/i', $thumbTrim))
        ) {
            $meta['thumbnail'] = strlen($thumbTrim) > 2048 && strpos(strtolower($thumbTrim), 'data:') !== 0
                ? substr($thumbTrim, 0, 2048)
                : $thumbTrim;
        }
    }

    if (isset($body['thumbnailTime']) && is_numeric($body['thumbnailTime']) && (float)$body['thumbnailTime'] >= 0) {
        $meta['thumbnailTime'] = round((float)$body['thumbnailTime'], 3);
    }

    return [
        'meta' => $meta,
        'edl' => $normalizedEdl,
    ];
}

function readJsonRequestBody(): array {
    $contentLength = isset($_SERVER['CONTENT_LENGTH']) ? (int)$_SERVER['CONTENT_LENGTH'] : 0;
    if ($contentLength > 2 * 1024 * 1024) {
        respondJson(413, ['error' => 'Project JSON payload exceeds 2MB limit.']);
    }
    $raw = file_get_contents('php://input');
    if ($raw === false || strlen($raw) > 2 * 1024 * 1024) {
        respondJson(400, ['error' => 'Invalid or oversized JSON request payload.']);
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        respondJson(400, ['error' => 'Invalid JSON request payload.']);
    }
    return $decoded;
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
if ($method === 'POST' && isset($_GET['_method']) && is_string($_GET['_method'])) {
    $override = strtoupper(trim($_GET['_method']));
    if (in_array($override, ['PUT', 'PATCH', 'DELETE'], true)) {
        $method = $override;
    }
}

$projectId = isset($_GET['id']) && is_string($_GET['id']) ? trim($_GET['id']) : '';

// Protect all mutating routes with server-side Bearer token verification
if ($method !== 'GET') {
    $session = getAuthenticatedSession($baseDataRoot);
    if ($session === null) {
        respondJson(401, ['error' => 'Authentication required. Please log in to modify gallery projects.']);
    }
}

if ($method === 'GET' && $projectId === '') {
    $projects = [];
    $entries = @scandir($realDataDir);
    if (is_array($entries)) {
        foreach ($entries as $entry) {
            if ($entry === '.' || $entry === '..' || substr($entry, -5) !== '.json') {
                continue;
            }
            $filePath = $realDataDir . DIRECTORY_SEPARATOR . $entry;
            if (!is_file($filePath) || strpos($filePath, $realDataDir . DIRECTORY_SEPARATOR) !== 0) {
                continue;
            }
            $raw = @file_get_contents($filePath);
            if ($raw === false) {
                continue;
            }
            $decoded = json_decode($raw, true);
            if (is_array($decoded) && isset($decoded['meta']) && is_array($decoded['meta'])) {
                $projects[] = $decoded['meta'];
            }
        }
    }

    usort($projects, static function ($a, $b) {
        $at = isset($a['uploadedAt']) ? (int)$a['uploadedAt'] : 0;
        $bt = isset($b['uploadedAt']) ? (int)$b['uploadedAt'] : 0;
        return $bt <=> $at;
    });

    respondJson(200, ['projects' => $projects]);
}

if ($method === 'GET' && $projectId !== '') {
    $filePath = resolveSafeProjectPath($realDataDir, $projectId);
    if ($filePath === null) {
        respondJson(400, ['error' => 'Invalid project ID.']);
    }
    if (!is_file($filePath)) {
        respondJson(404, ['error' => 'Project JSON not found on server.']);
    }
    $raw = @file_get_contents($filePath);
    $record = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($record)) {
        respondJson(500, ['error' => 'Failed to read stored project JSON.']);
    }
    respondJson(200, $record);
}

if ($method === 'POST') {
    $body = readJsonRequestBody();
    $rawEdl = (isset($body['edl']) && is_array($body['edl'])) ? $body['edl'] : $body;
    $rawProject = $rawEdl['project'] ?? ($rawEdl['settings'] ?? []);
    $rawTitle = (is_array($rawProject) && isset($rawProject['title']) && is_string($rawProject['title']) && trim($rawProject['title']) !== '')
        ? trim($rawProject['title'])
        : 'project';

    $slug = strtolower((string)preg_replace('/[^a-zA-Z0-9]+/', '-', $rawTitle));
    $slug = trim($slug, '-');
    if ($slug === '') {
        $slug = 'project';
    }
    $slug = substr($slug, 0, 32);
    $id = $slug . '-' . base_convert((string)time(), 10, 36) . '-' . bin2hex(random_bytes(2));

    $filePath = resolveSafeProjectPath($realDataDir, $id);
    if ($filePath === null) {
        respondJson(500, ['error' => 'Failed to allocate project storage path.']);
    }

    $record = normalizeProjectRecord($id, $body);
    $encoded = json_encode($record, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($encoded === false || @file_put_contents($filePath, $encoded, LOCK_EX) === false) {
        respondJson(500, ['error' => 'Failed to write project JSON file on server.']);
    }

    respondJson(201, $record);
}

if ($method === 'PUT') {
    if ($projectId === '') {
        respondJson(400, ['error' => 'Missing project ID.']);
    }
    $filePath = resolveSafeProjectPath($realDataDir, $projectId);
    if ($filePath === null) {
        respondJson(400, ['error' => 'Invalid project ID.']);
    }
    if (!is_file($filePath)) {
        respondJson(404, ['error' => 'Project JSON not found on server.']);
    }

    $existingMeta = null;
    $existingRaw = @file_get_contents($filePath);
    if (is_string($existingRaw)) {
        $existingDecoded = json_decode($existingRaw, true);
        if (is_array($existingDecoded) && isset($existingDecoded['meta']) && is_array($existingDecoded['meta'])) {
            $existingMeta = $existingDecoded['meta'];
        }
    }

    $body = readJsonRequestBody();
    $record = normalizeProjectRecord($projectId, $body);
    if (!array_key_exists('thumbnail', $body) && is_array($existingMeta) && isset($existingMeta['thumbnail'])) {
        $record['meta']['thumbnail'] = $existingMeta['thumbnail'];
    }
    if (!array_key_exists('thumbnailTime', $body) && is_array($existingMeta) && isset($existingMeta['thumbnailTime'])) {
        $record['meta']['thumbnailTime'] = $existingMeta['thumbnailTime'];
    }
    $record['edl']['exportedAt'] = gmdate('c');

    $encoded = json_encode($record, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($encoded === false || @file_put_contents($filePath, $encoded, LOCK_EX) === false) {
        respondJson(500, ['error' => 'Failed to overwrite project JSON file on server.']);
    }

    respondJson(200, $record);
}

if ($method === 'PATCH') {
    if ($projectId === '') {
        respondJson(400, ['error' => 'Missing project ID.']);
    }
    $filePath = resolveSafeProjectPath($realDataDir, $projectId);
    if ($filePath === null) {
        respondJson(400, ['error' => 'Invalid project ID.']);
    }
    if (!is_file($filePath)) {
        respondJson(404, ['error' => 'Project JSON not found on server.']);
    }

    $body = readJsonRequestBody();
    $rawTitle = $body['title'] ?? null;
    if (!is_string($rawTitle) || trim($rawTitle) === '') {
        respondJson(400, ['error' => 'Project name cannot be empty.']);
    }
    $cleanTitle = substr(trim($rawTitle), 0, 120);

    $raw = @file_get_contents($filePath);
    $record = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($record) || !isset($record['meta'])) {
        respondJson(500, ['error' => 'Failed to parse stored project record.']);
    }

    $record['meta']['title'] = $cleanTitle;
    if (isset($record['edl']['project']) && is_array($record['edl']['project'])) {
        $record['edl']['project']['title'] = $cleanTitle;
    }

    $encoded = json_encode($record, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($encoded === false || @file_put_contents($filePath, $encoded, LOCK_EX) === false) {
        respondJson(500, ['error' => 'Failed to update project name on server.']);
    }

    respondJson(200, $record);
}

if ($method === 'DELETE') {
    if ($projectId === '') {
        respondJson(400, ['error' => 'Missing project ID.']);
    }
    $filePath = resolveSafeProjectPath($realDataDir, $projectId);
    if ($filePath === null) {
        respondJson(400, ['error' => 'Invalid project ID.']);
    }
    if (is_file($filePath)) {
        if (!@unlink($filePath)) {
            respondJson(500, ['error' => 'Failed to delete project JSON from server.']);
        }
    }
    respondJson(200, ['deleted' => true, 'id' => $projectId]);
}

respondJson(405, ['error' => 'Method not allowed.']);

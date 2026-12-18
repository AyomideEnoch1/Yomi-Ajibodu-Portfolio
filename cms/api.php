<?php
/**
 * Yomi Ajibodu Portfolio — Hostinger PHP + JSON CMS API
 * Zero-dependency backend designed for Hostinger Apache + PHP 7.4/8.x
 */

declare(strict_types=1);

// ── Security & JSON Headers ────────────────────────────────────────────
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

// Start hardened PHP session
$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (isset($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443)
    || (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');

session_name('YOMI_CMS_SESSION');
session_set_cookie_params([
    'lifetime' => 86400 * 7,
    'path'     => '/',
    'secure'   => $isHttps,
    'httponly' => true,
    'samesite' => 'Lax',
]);
session_start();

// ── Paths ──────────────────────────────────────────────────────────────
define('ROOT_DIR', realpath(__DIR__ . '/..'));
define('DATA_DIR', __DIR__ . '/data');
define('BACKUP_DIR', DATA_DIR . '/backups');
define('DATA_FILE', DATA_DIR . '/site-data.json');
define('AUTH_FILE', DATA_DIR . '/auth.php');
define('RATELIMIT_FILE', DATA_DIR . '/ratelimit.json');
define('UPLOAD_DIR', ROOT_DIR . '/image/uploads');

// Ensure directories exist
foreach ([DATA_DIR, BACKUP_DIR, UPLOAD_DIR] as $dir) {
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
}

// ── Helpers ────────────────────────────────────────────────────────────
function respond(array $payload, int $status = 200): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function getJsonBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        respond(['ok' => false, 'error' => 'Invalid JSON payload.'], 400);
    }
    return $decoded;
}

function getCsrfToken(): string {
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function requireAuth(): void {
    if (empty($_SESSION['cms_authenticated']) || $_SESSION['cms_authenticated'] !== true) {
        respond(['ok' => false, 'error' => 'Unauthorized. Please log in.'], 401);
    }
}

function requireCsrf(): void {
    $header = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($_POST['csrf_token'] ?? '');
    $expected = $_SESSION['csrf_token'] ?? '';
    if ($expected === '' || !hash_equals($expected, (string)$header)) {
        respond(['ok' => false, 'error' => 'Invalid security token. Please refresh and try again.'], 403);
    }
}

function requirePost(): void {
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
        respond(['ok' => false, 'error' => 'Method not allowed.'], 405);
    }
}

function loadAuthConfig(): ?array {
    if (!is_file(AUTH_FILE)) {
        return null;
    }
    $cfg = include AUTH_FILE;
    return is_array($cfg) && !empty($cfg['password_hash']) ? $cfg : null;
}

function saveAuthConfig(string $username, string $passwordHash): bool {
    $export = "<?php\nreturn " . var_export([
        'username'      => $username,
        'password_hash' => $passwordHash,
        'updated_at'    => gmdate('c'),
    ], true) . ";\n";
    return file_put_contents(AUTH_FILE, $export, LOCK_EX) !== false;
}

function checkRateLimit(): void {
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    $data = [];
    if (is_file(RATELIMIT_FILE)) {
        $raw = @file_get_contents(RATELIMIT_FILE);
        $data = json_decode((string)$raw, true) ?: [];
    }
    $now = time();
    $entry = $data[$ip] ?? ['attempts' => [], 'locked_until' => 0];
    if (!empty($entry['locked_until']) && $entry['locked_until'] > $now) {
        $wait = ceil(($entry['locked_until'] - $now) / 60);
        respond(['ok' => false, 'error' => "Too many failed login attempts. Try again in {$wait} minute(s)."], 429);
    }
}

function recordFailedLogin(): void {
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    $data = [];
    if (is_file(RATELIMIT_FILE)) {
        $raw = @file_get_contents(RATELIMIT_FILE);
        $data = json_decode((string)$raw, true) ?: [];
    }
    $now = time();
    $attempts = array_values(array_filter($data[$ip]['attempts'] ?? [], static fn($t) => ($now - (int)$t) < 600));
    $attempts[] = $now;
    $lockedUntil = count($attempts) >= 6 ? ($now + 600) : 0;
    $data[$ip] = ['attempts' => $attempts, 'locked_until' => $lockedUntil];
    @file_put_contents(RATELIMIT_FILE, json_encode($data), LOCK_EX);
}

function clearRateLimit(): void {
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    if (!is_file(RATELIMIT_FILE)) return;
    $data = json_decode((string)@file_get_contents(RATELIMIT_FILE), true) ?: [];
    unset($data[$ip]);
    @file_put_contents(RATELIMIT_FILE, json_encode($data), LOCK_EX);
}

function createBackupSnapshot(string $label = 'auto'): ?string {
    if (!is_file(DATA_FILE)) return null;
    $ts = gmdate('Y-m-d_His');
    $safeLabel = preg_replace('/[^a-z0-9_-]/i', '', $label) ?: 'auto';
    $filename = "backup_{$ts}_{$safeLabel}.json";
    $dest = BACKUP_DIR . '/' . $filename;
    if (@copy(DATA_FILE, $dest)) {
        // Keep only the latest 20 backups
        $files = glob(BACKUP_DIR . '/backup_*.json') ?: [];
        rsort($files);
        foreach (array_slice($files, 20) as $old) {
            @unlink($old);
        }
        return $filename;
    }
    return null;
}

function sanitizeFilename(string $name): string {
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    $base = pathinfo($name, PATHINFO_FILENAME);
    $base = strtolower(trim($base));
    $base = preg_replace('/[^a-z0-9]+/', '-', $base);
    $base = trim((string)$base, '-');
    if ($base === '') $base = 'file';
    return $base . '-' . time() . '.' . $ext;
}

// ── Action Router ──────────────────────────────────────────────────────
$action = $_GET['action'] ?? '';

switch ($action) {

    // 1. Session & Setup Status
    case 'status':
        $authCfg = loadAuthConfig();
        respond([
            'ok'            => true,
            'setupComplete' => $authCfg !== null,
            'authenticated' => !empty($_SESSION['cms_authenticated']),
            'username'      => $_SESSION['cms_username'] ?? null,
            'csrfToken'     => getCsrfToken(),
            'phpVersion'    => PHP_VERSION,
            'writable'      => is_writable(DATA_DIR) && is_writable(UPLOAD_DIR),
        ]);

    // 2. First-Time Admin Setup
    case 'setup':
        requirePost();
        if (loadAuthConfig() !== null) {
            respond(['ok' => false, 'error' => 'Admin account is already configured.'], 403);
        }
        $body = getJsonBody();
        $username = trim((string)($body['username'] ?? 'admin'));
        $password = (string)($body['password'] ?? '');
        if ($username === '' || strlen($username) < 3) {
            respond(['ok' => false, 'error' => 'Username must be at least 3 characters.'], 400);
        }
        if (strlen($password) < 8) {
            respond(['ok' => false, 'error' => 'Password must be at least 8 characters long.'], 400);
        }
        $hash = password_hash($password, PASSWORD_BCRYPT, ['cost' => 11]);
        if (!saveAuthConfig($username, $hash)) {
            respond(['ok' => false, 'error' => 'Could not write auth config. Ensure cms/data/ is writable.'], 500);
        }
        session_regenerate_id(true);
        $_SESSION['cms_authenticated'] = true;
        $_SESSION['cms_username'] = $username;
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        respond([
            'ok'        => true,
            'message'   => 'Admin account created successfully.',
            'username'  => $username,
            'csrfToken' => $_SESSION['csrf_token'],
        ]);

    // 3. Login
    case 'login':
        requirePost();
        checkRateLimit();
        $authCfg = loadAuthConfig();
        if ($authCfg === null) {
            respond(['ok' => false, 'error' => 'CMS setup is not complete yet.'], 400);
        }
        $body = getJsonBody();
        $username = trim((string)($body['username'] ?? ''));
        $password = (string)($body['password'] ?? '');
        $validUser = hash_equals(strtolower($authCfg['username']), strtolower($username));
        $validPass = password_verify($password, $authCfg['password_hash']);

        if (!$validUser || !$validPass) {
            recordFailedLogin();
            respond(['ok' => false, 'error' => 'Invalid username or password.'], 401);
        }

        clearRateLimit();
        session_regenerate_id(true);
        $_SESSION['cms_authenticated'] = true;
        $_SESSION['cms_username'] = $authCfg['username'];
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));

        respond([
            'ok'        => true,
            'username'  => $authCfg['username'],
            'csrfToken' => $_SESSION['csrf_token'],
        ]);

    // 4. Logout
    case 'logout':
        requirePost();
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
        }
        session_destroy();
        respond(['ok' => true]);

    // 5. Change Password
    case 'change_password':
        requirePost();
        requireAuth();
        requireCsrf();
        $authCfg = loadAuthConfig();
        $body = getJsonBody();
        $current = (string)($body['currentPassword'] ?? '');
        $newPass = (string)($body['newPassword'] ?? '');
        $newUser = trim((string)($body['username'] ?? ($authCfg['username'] ?? 'admin')));

        if (!$authCfg || !password_verify($current, $authCfg['password_hash'])) {
            respond(['ok' => false, 'error' => 'Current password is incorrect.'], 400);
        }
        if (strlen($newPass) < 8) {
            respond(['ok' => false, 'error' => 'New password must be at least 8 characters.'], 400);
        }
        $hash = password_hash($newPass, PASSWORD_BCRYPT, ['cost' => 11]);
        if (!saveAuthConfig($newUser, $hash)) {
            respond(['ok' => false, 'error' => 'Failed to update credentials.'], 500);
        }
        $_SESSION['cms_username'] = $newUser;
        respond(['ok' => true, 'message' => 'Credentials updated successfully.', 'username' => $newUser]);

    // 6. Get Site Content (Publicly readable for frontend + admin)
    case 'get_content':
        if (!is_file(DATA_FILE)) {
            respond(['ok' => false, 'error' => 'site-data.json not found.'], 404);
        }
        $raw = file_get_contents(DATA_FILE);
        $data = json_decode((string)$raw, true);
        if (!is_array($data)) {
            respond(['ok' => false, 'error' => 'Corrupted site-data.json.'], 500);
        }
        respond(['ok' => true, 'data' => $data]);

    // 7. Save Site Content
    case 'save_content':
        requirePost();
        requireAuth();
        requireCsrf();
        $body = getJsonBody();
        $data = $body['data'] ?? null;
        if (!is_array($data) || !isset($data['global']) || !isset($data['home'])) {
            respond(['ok' => false, 'error' => 'Invalid content structure.'], 400);
        }

        // Update metadata
        $data['meta'] = [
            'version'     => (int)($data['meta']['version'] ?? 1) + 1,
            'lastUpdated' => gmdate('c'),
            'updatedBy'   => $_SESSION['cms_username'] ?? 'admin',
        ];

        $backupName = createBackupSnapshot('save');
        $encoded = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if ($encoded === false) {
            respond(['ok' => false, 'error' => 'Failed to encode JSON.'], 500);
        }

        // Atomic write
        $tmpFile = DATA_FILE . '.tmp';
        if (file_put_contents($tmpFile, $encoded, LOCK_EX) === false || !rename($tmpFile, DATA_FILE)) {
            @unlink($tmpFile);
            respond(['ok' => false, 'error' => 'Failed to write site-data.json. Check folder permissions (755/644).'], 500);
        }

        respond([
            'ok'          => true,
            'message'     => 'Changes saved and published live!',
            'meta'        => $data['meta'],
            'backup'      => $backupName,
        ]);

    // 8. List Media Library
    case 'list_media':
        requireAuth();
        $allowedExt = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'];
        $folders = [
            'image/uploads'   => ROOT_DIR . '/image/uploads',
            'image/portfolio' => ROOT_DIR . '/image/portfolio',
            'image'           => ROOT_DIR . '/image',
        ];
        $items = [];
        foreach ($folders as $rel => $abs) {
            if (!is_dir($abs)) continue;
            $entries = scandir($abs) ?: [];
            foreach ($entries as $entry) {
                if ($entry === '.' || $entry === '..') continue;
                $full = $abs . '/' . $entry;
                if (!is_file($full)) continue;
                $ext = strtolower(pathinfo($entry, PATHINFO_EXTENSION));
                if (!in_array($ext, $allowedExt, true)) continue;
                $items[] = [
                    'name'      => $entry,
                    'folder'    => $rel,
                    'path'      => $rel . '/' . $entry,
                    'size'      => filesize($full),
                    'modified'  => gmdate('c', (int)filemtime($full)),
                    'deletable' => ($rel === 'image/uploads'),
                ];
            }
        }
        usort($items, static fn($a, $b) => strcmp($b['modified'], $a['modified']));

        $resumeFile = ROOT_DIR . '/resume.pdf';
        $resumeInfo = is_file($resumeFile) ? [
            'exists'   => true,
            'path'     => 'resume.pdf',
            'size'     => filesize($resumeFile),
            'modified' => gmdate('c', (int)filemtime($resumeFile)),
        ] : ['exists' => false];

        respond(['ok' => true, 'media' => $items, 'resume' => $resumeInfo]);

    // 9. Upload Media (Image or Resume PDF)
    case 'upload_media':
        requirePost();
        requireAuth();
        requireCsrf();

        if (empty($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
            respond(['ok' => false, 'error' => 'No file uploaded or upload error occurred.'], 400);
        }

        $file = $_FILES['file'];
        $target = $_POST['target'] ?? 'uploads';
        $maxSize = 8 * 1024 * 1024; // 8MB
        if ($file['size'] > $maxSize) {
            respond(['ok' => false, 'error' => 'File exceeds maximum allowed size of 8 MB.'], 400);
        }

        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = (string)$finfo->file($file['tmp_name']);
        $ext = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));

        // Handle Resume PDF replacement
        if ($target === 'resume') {
            if ($ext !== 'pdf' || $mime !== 'application/pdf') {
                respond(['ok' => false, 'error' => 'Resume must be a valid PDF file.'], 400);
            }
            $dest = ROOT_DIR . '/resume.pdf';
            if (!move_uploaded_file($file['tmp_name'], $dest)) {
                respond(['ok' => false, 'error' => 'Failed to save resume.pdf. Check file permissions.'], 500);
            }
            respond([
                'ok'      => true,
                'message' => 'Resume PDF updated successfully!',
                'path'    => 'resume.pdf',
                'size'    => filesize($dest),
            ]);
        }

        // Handle Image Upload
        $allowedImages = [
            'jpg'  => 'image/jpeg',
            'jpeg' => 'image/jpeg',
            'png'  => 'image/png',
            'webp' => 'image/webp',
            'gif'  => 'image/gif',
        ];
        if (!isset($allowedImages[$ext]) || !in_array($mime, array_values($allowedImages), true)) {
            respond(['ok' => false, 'error' => 'Unsupported image type. Allowed: JPG, PNG, WebP, GIF.'], 400);
        }

        $subDir = ($target === 'portfolio') ? 'image/portfolio' : 'image/uploads';
        $absDir = ROOT_DIR . '/' . $subDir;
        if (!is_dir($absDir)) {
            @mkdir($absDir, 0755, true);
        }

        $safeName = sanitizeFilename($file['name']);
        $dest = $absDir . '/' . $safeName;
        if (!move_uploaded_file($file['tmp_name'], $dest)) {
            respond(['ok' => false, 'error' => 'Failed to save uploaded image.'], 500);
        }

        respond([
            'ok'      => true,
            'message' => 'Image uploaded successfully!',
            'path'    => $subDir . '/' . $safeName,
            'name'    => $safeName,
            'folder'  => $subDir,
            'size'    => filesize($dest),
        ]);

    // 10. Delete Uploaded Media
    case 'delete_media':
        requirePost();
        requireAuth();
        requireCsrf();
        $body = getJsonBody();
        $relPath = (string)($body['path'] ?? '');
        if (strpos($relPath, 'image/uploads/') !== 0) {
            respond(['ok' => false, 'error' => 'Only files inside image/uploads/ can be deleted from the CMS.'], 403);
        }
        $fullPath = realpath(ROOT_DIR . '/' . $relPath);
        $allowedRoot = realpath(UPLOAD_DIR);
        if (!$fullPath || !$allowedRoot || strpos($fullPath, $allowedRoot . DIRECTORY_SEPARATOR) !== 0) {
            respond(['ok' => false, 'error' => 'Invalid file path.'], 400);
        }
        if (!@unlink($fullPath)) {
            respond(['ok' => false, 'error' => 'Could not delete file.'], 500);
        }
        respond(['ok' => true, 'message' => 'Image deleted.']);

    // 11. List Backups
    case 'list_backups':
        requireAuth();
        $files = glob(BACKUP_DIR . '/backup_*.json') ?: [];
        rsort($files);
        $list = [];
        foreach ($files as $f) {
            $list[] = [
                'name'     => basename($f),
                'size'     => filesize($f),
                'modified' => gmdate('c', (int)filemtime($f)),
            ];
        }
        respond(['ok' => true, 'backups' => $list]);

    // 12. Restore Backup
    case 'restore_backup':
        requirePost();
        requireAuth();
        requireCsrf();
        $body = getJsonBody();
        $name = basename((string)($body['name'] ?? ''));
        if (!preg_match('/^backup_[0-9_-]+_[a-z0-9_-]+\.json$/i', $name)) {
            respond(['ok' => false, 'error' => 'Invalid backup filename.'], 400);
        }
        $src = BACKUP_DIR . '/' . $name;
        if (!is_file($src)) {
            respond(['ok' => false, 'error' => 'Backup file not found.'], 404);
        }
        $content = file_get_contents($src);
        $decoded = json_decode((string)$content, true);
        if (!is_array($decoded)) {
            respond(['ok' => false, 'error' => 'Backup file is corrupted.'], 500);
        }
        createBackupSnapshot('pre-restore');
        if (file_put_contents(DATA_FILE, $content, LOCK_EX) === false) {
            respond(['ok' => false, 'error' => 'Failed to restore backup.'], 500);
        }
        respond(['ok' => true, 'message' => 'Backup restored successfully!', 'data' => $decoded]);

    default:
        respond(['ok' => false, 'error' => 'Unknown action.'], 404);
}

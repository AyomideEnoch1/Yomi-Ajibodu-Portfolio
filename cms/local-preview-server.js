/**
 * Local Preview Server for Yomi Ajibodu Portfolio + CMS
 * Mirrors cms/api.php locally using zero external dependencies (Node.js built-ins only)
 * so you can preview both the live website and the /admin CMS dashboard locally before uploading to Hostinger.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = 8080;
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(__dirname, 'data');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DATA_FILE = path.join(DATA_DIR, 'site-data.json');
const LOCAL_AUTH_FILE = path.join(DATA_DIR, '.local-auth.json');
const UPLOAD_DIR = path.join(ROOT_DIR, 'image', 'uploads');

[DATA_DIR, BACKUP_DIR, UPLOAD_DIR].forEach(d => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

// Simple in-memory session store for local preview
const sessions = new Map();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.ico': 'image/x-icon',
};

function parseCookies(req) {
  const map = {};
  (req.headers.cookie || '').split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx > 0) map[pair.slice(0, idx).trim()] = decodeURIComponent(pair.slice(idx + 1).trim());
  });
  return map;
}

function getSession(req, res) {
  const cookies = parseCookies(req);
  let sid = cookies.YOMI_LOCAL_SID;
  if (!sid || !sessions.has(sid)) {
    sid = crypto.randomBytes(24).toString('hex');
    sessions.set(sid, { authenticated: false, username: null, csrfToken: crypto.randomBytes(24).toString('hex') });
    res.setHeader('Set-Cookie', `YOMI_LOCAL_SID=${sid}; Path=/; HttpOnly; SameSite=Lax`);
  }
  return sessions.get(sid);
}

function sendJson(res, payload, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function readBodyBuffer(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function loadLocalAuth() {
  if (!fs.existsSync(LOCAL_AUTH_FILE)) return null;
  try { return JSON.parse(fs.readFileSync(LOCAL_AUTH_FILE, 'utf8')); } catch { return null; }
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, key] = String(stored || '').split(':');
  if (!salt || !key) return false;
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(hash, 'hex'));
}

function createBackup(label = 'auto') {
  if (!fs.existsSync(DATA_FILE)) return null;
  const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15).replace(/^(\d{8})(\d{6})$/, '$1_$2');
  const name = `backup_${ts}_${label}.json`;
  fs.copyFileSync(DATA_FILE, path.join(BACKUP_DIR, name));
  const files = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith('backup_') && f.endsWith('.json')).sort().reverse();
  files.slice(20).forEach(old => { try { fs.unlinkSync(path.join(BACKUP_DIR, old)); } catch {} });
  return name;
}

function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!match) return { fields: {}, file: null };
  const boundary = '--' + (match[1] || match[2]).trim();
  const parts = buffer.toString('latin1').split(boundary).slice(1, -1);
  const fields = {};
  let file = null;
  for (const part of parts) {
    const idx = part.indexOf('\r\n\r\n');
    if (idx === -1) continue;
    const headerStr = part.slice(0, idx);
    const bodyLatin = part.slice(idx + 4, part.endsWith('\r\n') ? -2 : undefined);
    const nameMatch = /name="([^"]+)"/.exec(headerStr);
    const fileMatch = /filename="([^"]+)"/.exec(headerStr);
    if (!nameMatch) continue;
    if (fileMatch) {
      file = {
        fieldName: nameMatch[1],
        filename: fileMatch[1],
        data: Buffer.from(bodyLatin, 'latin1'),
      };
    } else {
      fields[nameMatch[1]] = bodyLatin;
    }
  }
  return { fields, file };
}

async function handleApi(req, res, urlObj) {
  const action = urlObj.searchParams.get('action') || '';
  const session = getSession(req, res);

  if (action === 'status') {
    const auth = loadLocalAuth();
    return sendJson(res, {
      ok: true,
      setupComplete: !!auth,
      authenticated: !!session.authenticated,
      username: session.username,
      csrfToken: session.csrfToken,
      phpVersion: 'Local Preview Mode (Node.js)',
      writable: true,
    });
  }

  if (action === 'get_content') {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return sendJson(res, { ok: true, data });
  }

  if (action === 'setup' && req.method === 'POST') {
    if (loadLocalAuth()) return sendJson(res, { ok: false, error: 'Already configured.' }, 403);
    const body = JSON.parse((await readBodyBuffer(req)).toString('utf8') || '{}');
    if (!body.username || body.username.length < 3) return sendJson(res, { ok: false, error: 'Username must be at least 3 characters.' }, 400);
    if (!body.password || body.password.length < 8) return sendJson(res, { ok: false, error: 'Password must be at least 8 characters.' }, 400);
    fs.writeFileSync(LOCAL_AUTH_FILE, JSON.stringify({ username: body.username.trim(), passwordHash: hashPassword(body.password) }, null, 2));
    session.authenticated = true;
    session.username = body.username.trim();
    return sendJson(res, { ok: true, username: session.username, csrfToken: session.csrfToken });
  }

  if (action === 'login' && req.method === 'POST') {
    const auth = loadLocalAuth();
    if (!auth) return sendJson(res, { ok: false, error: 'Setup not complete.' }, 400);
    const body = JSON.parse((await readBodyBuffer(req)).toString('utf8') || '{}');
    if (auth.username.toLowerCase() !== String(body.username || '').trim().toLowerCase() || !verifyPassword(body.password || '', auth.passwordHash)) {
      return sendJson(res, { ok: false, error: 'Invalid username or password.' }, 401);
    }
    session.authenticated = true;
    session.username = auth.username;
    return sendJson(res, { ok: true, username: auth.username, csrfToken: session.csrfToken });
  }

  if (action === 'logout' && req.method === 'POST') {
    session.authenticated = false;
    session.username = null;
    return sendJson(res, { ok: true });
  }

  // Authenticated endpoints below
  if (!session.authenticated) return sendJson(res, { ok: false, error: 'Unauthorized. Please sign in.' }, 401);

  if (action === 'change_password' && req.method === 'POST') {
    const auth = loadLocalAuth();
    const body = JSON.parse((await readBodyBuffer(req)).toString('utf8') || '{}');
    if (!auth || !verifyPassword(body.currentPassword || '', auth.passwordHash)) {
      return sendJson(res, { ok: false, error: 'Current password is incorrect.' }, 400);
    }
    if (!body.newPassword || body.newPassword.length < 8) {
      return sendJson(res, { ok: false, error: 'New password must be at least 8 characters.' }, 400);
    }
    const newUser = String(body.username || auth.username).trim();
    fs.writeFileSync(LOCAL_AUTH_FILE, JSON.stringify({ username: newUser, passwordHash: hashPassword(body.newPassword) }, null, 2));
    session.username = newUser;
    return sendJson(res, { ok: true, username: newUser });
  }

  if (action === 'save_content' && req.method === 'POST') {
    const body = JSON.parse((await readBodyBuffer(req)).toString('utf8') || '{}');
    if (!body.data || !body.data.global) return sendJson(res, { ok: false, error: 'Invalid content.' }, 400);
    body.data.meta = {
      version: (Number(body.data.meta?.version) || 1) + 1,
      lastUpdated: new Date().toISOString(),
      updatedBy: session.username || 'admin',
    };
    const backup = createBackup('save');
    fs.writeFileSync(DATA_FILE, JSON.stringify(body.data, null, 2), 'utf8');
    return sendJson(res, { ok: true, meta: body.data.meta, backup });
  }

  if (action === 'list_media') {
    const allowed = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg']);
    const folders = [
      ['image/uploads', UPLOAD_DIR],
      ['image/portfolio', path.join(ROOT_DIR, 'image', 'portfolio')],
      ['image', path.join(ROOT_DIR, 'image')],
    ];
    const media = [];
    for (const [rel, abs] of folders) {
      if (!fs.existsSync(abs)) continue;
      for (const entry of fs.readdirSync(abs)) {
        const full = path.join(abs, entry);
        const stat = fs.statSync(full);
        if (!stat.isFile()) continue;
        if (!allowed.has(path.extname(entry).toLowerCase())) continue;
        media.push({
          name: entry,
          folder: rel,
          path: `${rel}/${entry}`,
          size: stat.size,
          modified: stat.mtime.toISOString(),
          deletable: rel === 'image/uploads',
        });
      }
    }
    media.sort((a, b) => b.modified.localeCompare(a.modified));
    const resPath = path.join(ROOT_DIR, 'resume.pdf');
    const resume = fs.existsSync(resPath)
      ? { exists: true, path: 'resume.pdf', size: fs.statSync(resPath).size, modified: fs.statSync(resPath).mtime.toISOString() }
      : { exists: false };
    return sendJson(res, { ok: true, media, resume });
  }

  if (action === 'upload_media' && req.method === 'POST') {
    const buf = await readBodyBuffer(req);
    const { fields, file } = parseMultipart(buf, req.headers['content-type']);
    if (!file || !file.data.length) return sendJson(res, { ok: false, error: 'No file uploaded.' }, 400);
    const ext = path.extname(file.filename).toLowerCase();
    if (fields.target === 'resume') {
      if (ext !== '.pdf') return sendJson(res, { ok: false, error: 'Resume must be a PDF file.' }, 400);
      fs.writeFileSync(path.join(ROOT_DIR, 'resume.pdf'), file.data);
      return sendJson(res, { ok: true, path: 'resume.pdf', size: file.data.length });
    }
    const base = path.basename(file.filename, ext).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'image';
    const safeName = `${base}-${Math.floor(Date.now() / 1000)}${ext}`;
    const subDir = fields.target === 'portfolio' ? 'image/portfolio' : 'image/uploads';
    const dest = path.join(ROOT_DIR, subDir, safeName);
    fs.writeFileSync(dest, file.data);
    return sendJson(res, { ok: true, path: `${subDir}/${safeName}`, name: safeName, folder: subDir, size: file.data.length });
  }

  if (action === 'delete_media' && req.method === 'POST') {
    const body = JSON.parse((await readBodyBuffer(req)).toString('utf8') || '{}');
    const rel = String(body.path || '');
    if (!rel.startsWith('image/uploads/')) return sendJson(res, { ok: false, error: 'Only image/uploads/ files can be deleted.' }, 403);
    const full = path.resolve(ROOT_DIR, rel);
    if (!full.startsWith(UPLOAD_DIR)) return sendJson(res, { ok: false, error: 'Invalid path.' }, 400);
    if (fs.existsSync(full)) fs.unlinkSync(full);
    return sendJson(res, { ok: true });
  }

  if (action === 'list_backups') {
    const files = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith('backup_') && f.endsWith('.json')).sort().reverse();
    const backups = files.map(name => {
      const st = fs.statSync(path.join(BACKUP_DIR, name));
      return { name, size: st.size, modified: st.mtime.toISOString() };
    });
    return sendJson(res, { ok: true, backups });
  }

  if (action === 'restore_backup' && req.method === 'POST') {
    const body = JSON.parse((await readBodyBuffer(req)).toString('utf8') || '{}');
    const name = path.basename(String(body.name || ''));
    const src = path.join(BACKUP_DIR, name);
    if (!fs.existsSync(src)) return sendJson(res, { ok: false, error: 'Backup not found.' }, 404);
    createBackup('pre-restore');
    const raw = fs.readFileSync(src, 'utf8');
    fs.writeFileSync(DATA_FILE, raw, 'utf8');
    return sendJson(res, { ok: true, data: JSON.parse(raw) });
  }

  return sendJson(res, { ok: false, error: 'Unknown action.' }, 404);
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://localhost:${PORT}`);
    let pathname = decodeURIComponent(urlObj.pathname);

    if (pathname === '/cms/api.php') {
      return await handleApi(req, res, urlObj);
    }

    if (pathname === '/' || pathname === '') pathname = '/index.html';
    if (pathname === '/admin') {
      res.writeHead(301, { Location: '/admin/' });
      return res.end();
    }
    if (pathname === '/admin/') pathname = '/admin/index.html';

    let filePath = path.resolve(ROOT_DIR, '.' + pathname);
    if (!filePath.startsWith(ROOT_DIR)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    if (!fs.existsSync(filePath) && fs.existsSync(filePath + '.html')) {
      filePath += '.html';
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      return res.end('Not found');
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.json' ? 'no-store' : 'no-cache',
    });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: err.message }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Local Preview Server running at:`);
  console.log(`  Website:   http://localhost:${PORT}`);
  console.log(`  CMS Admin: http://localhost:${PORT}/admin`);
});

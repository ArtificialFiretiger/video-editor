import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data', 'projects');
fs.mkdirSync(DATA_DIR, { recursive: true });

const app = express();
const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

app.use(express.json({ limit: '2mb' }));

interface StoredProjectRecord {
  meta: {
    id: string;
    title: string;
    filename: string;
    uploadedAt: number;
    duration: number;
    width: number;
    height: number;
    fps: number;
    clipCount: number;
    sourceCount: number;
    sourceUrls: string[];
    textOverlayCount: number;
    thumbnail?: string;
    thumbnailTime?: number;
  };
  edl: Record<string, unknown>;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;

function resolveSafeProjectFile(id: string): string | null {
  if (!VALID_ID_RE.test(id)) return null;
  const resolved = path.resolve(DATA_DIR, `${id}.json`);
  if (!resolved.startsWith(DATA_DIR + path.sep)) return null;
  return resolved;
}

function sanitizeSourceUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(?:blob:|data:|javascript:|vbscript:)/i.test(trimmed)) return null;
  if (!/^(?:https?:\/\/|\/)/i.test(trimmed)) return null;
  return trimmed.slice(0, 2048);
}

function containsEmbeddedMedia(sources: unknown[]): boolean {
  return sources.some((src) => {
    if (!src || typeof src !== 'object') return false;
    const item = src as Record<string, unknown>;
    const candidate = item.sourceUrl ?? item.url ?? item.originalUrl;
    return typeof candidate === 'string' && /^data:(?:video|audio|image)\//i.test(candidate.trim());
  });
}

const THUMBNAIL_DATA_URL_RE = /^data:image\/(?:jpeg|jpg|webp|png);base64,[A-Za-z0-9+/=]+$/i;
const MAX_THUMBNAIL_LENGTH = 350_000;

function sanitizeThumbnail(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_THUMBNAIL_LENGTH) return undefined;
  if (THUMBNAIL_DATA_URL_RE.test(trimmed)) return trimmed;
  if (/^(?:https?:\/\/|\/)/i.test(trimmed) && !/^(?:javascript:|vbscript:)/i.test(trimmed)) {
    return trimmed.slice(0, 2048);
  }
  return undefined;
}

function sanitizeThumbnailTime(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.round(num * 1000) / 1000;
}

function sanitizeFilename(raw: unknown, fallbackTitle: string): string {
  const base =
    typeof raw === 'string' && raw.trim()
      ? path.basename(raw.trim())
      : `${fallbackTitle.toLowerCase().replace(/[^a-z0-9_-]+/g, '_') || 'project'}.json`;
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  return cleaned.endsWith('.json') ? cleaned : `${cleaned}.json`;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 12;

const PBKDF2_ITERS = 120000;
const DEFAULT_USER_SALT = 'cef8f430659192b012f3bd1a2327b4c0';
const DEFAULT_USER_HASH = '064ce71c326379e2bd15b423104b05dfe4dba04dd11984084e32bec7ad3f4537';
const DEFAULT_PASS_SALT = 'd8e7afbd6013e54b284997fd00f811db';
const DEFAULT_PASS_HASH = '2c29e12a472e57c272d330a328d51f55b1e95d08b6630b2f0fdff7741b54b0d0';

interface SessionEntry {
  username: string;
  expiresAt: number;
}

const activeSessions = new Map<string, SessionEntry>();
const loginAttemptsByIp = new Map<string, number[]>();

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyPbkdf2(input: string, saltHex: string, expectedHashHex: string): boolean {
  if (!input) return false;
  const saltBuf = Buffer.from(saltHex, 'hex');
  const expectedBuf = Buffer.from(expectedHashHex, 'hex');
  const derivedBuf = crypto.pbkdf2Sync(input, saltBuf, PBKDF2_ITERS, 32, 'sha256');
  if (derivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

function verifyCredentials(username: string, password: string): boolean {
  const envUser = (process.env.EDITOR_USERNAME || '').trim();
  const envPass = process.env.EDITOR_PASSWORD || '';

  const userOk = envUser
    ? timingSafeStringEqual(username, envUser)
    : verifyPbkdf2(username, DEFAULT_USER_SALT, DEFAULT_USER_HASH);

  const passOk = envPass
    ? timingSafeStringEqual(password, envPass)
    : verifyPbkdf2(password, DEFAULT_PASS_SALT, DEFAULT_PASS_HASH);

  return userOk && passOk;
}

function pruneExpiredSessions(now = Date.now()): void {
  for (const [hash, entry] of activeSessions.entries()) {
    if (entry.expiresAt <= now) {
      activeSessions.delete(hash);
    }
  }
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+([a-fA-F0-9]{32,128})$/);
  return match ? match[1] : null;
}

function getAuthenticatedSession(req: express.Request): SessionEntry | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  pruneExpiredSessions();
  const tokenHash = sha256Hex(token);
  const session = activeSessions.get(tokenHash);
  if (!session || session.expiresAt <= Date.now()) {
    return null;
  }
  return session;
}

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const session = getAuthenticatedSession(req);
  if (!session) {
    res.status(401).json({ error: 'Authentication required. Please log in to modify gallery projects.' });
    return;
  }
  next();
}

function isLoginRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (loginAttemptsByIp.get(ip) || []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
  if (recent.length >= LOGIN_MAX_ATTEMPTS) {
    loginAttemptsByIp.set(ip, recent);
    return true;
  }
  return false;
}

function recordFailedLoginAttempt(ip: string): void {
  const now = Date.now();
  const recent = (loginAttemptsByIp.get(ip) || []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
  recent.push(now);
  loginAttemptsByIp.set(ip, recent);
}

const authRouter = express.Router();

authRouter.post('/login', async (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (isLoginRateLimited(ip)) {
    res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes and try again.' });
    return;
  }

  const body = req.body as Record<string, unknown> | undefined;
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!verifyCredentials(username, password)) {
    recordFailedLoginAttempt(ip);
    await new Promise((resolve) => setTimeout(resolve, 250));
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(token);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  activeSessions.set(tokenHash, { username, expiresAt });
  loginAttemptsByIp.delete(ip);

  res.json({
    authenticated: true,
    username,
    token,
    expiresAt,
  });
});

authRouter.get('/me', (req, res) => {
  const session = getAuthenticatedSession(req);
  if (!session) {
    res.status(401).json({ authenticated: false, error: 'Not authenticated.' });
    return;
  }
  res.json({
    authenticated: true,
    username: session.username,
    expiresAt: session.expiresAt,
  });
});

authRouter.post('/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) {
    activeSessions.delete(sha256Hex(token));
  }
  res.json({ authenticated: false });
});

const projectsRouter = express.Router();

// List all stored JSON projects on the server
projectsRouter.get('/', async (_req, res) => {
  try {
    const entries = await fs.promises.readdir(DATA_DIR, { withFileTypes: true });
    const projects: StoredProjectRecord['meta'][] = [];

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const filePath = path.resolve(DATA_DIR, entry.name);
      if (!filePath.startsWith(DATA_DIR + path.sep)) continue;

      try {
        const raw = await fs.promises.readFile(filePath, 'utf-8');
        const parsed = JSON.parse(raw) as StoredProjectRecord;
        if (parsed && parsed.meta) {
          projects.push(parsed.meta);
        }
      } catch {
        // Skip unreadable or malformed entry
      }
    }

    projects.sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
    res.json({ projects });
  } catch (err) {
    console.error('[server] Error listing projects:', err);
    res.status(500).json({ error: 'Failed to list stored projects.' });
  }
});

// Upload & store a project EDL JSON file on the server
projectsRouter.post('/', requireAuth, async (req, res) => {
  try {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }

    const rawEdl = (
      body.edl && typeof body.edl === 'object' ? body.edl : body
    ) as Record<string, unknown>;

    const rawProject = (rawEdl.project || rawEdl.settings) as Record<string, unknown> | undefined;
    const rawTracks = rawEdl.tracks;
    const rawDecisions = rawEdl.editDecisions || rawEdl.clips;
    const rawSources = rawEdl.sources || rawEdl.mediaLibrary || [];

    if (
      !rawProject ||
      typeof rawProject !== 'object' ||
      !Array.isArray(rawTracks) ||
      !Array.isArray(rawDecisions) ||
      !Array.isArray(rawSources)
    ) {
      res.status(400).json({
        error: 'Project JSON must contain project settings, tracks, sources, and editDecisions.',
      });
      return;
    }

    if (containsEmbeddedMedia(rawSources)) {
      res.status(400).json({
        error: 'Embedded media files are not permitted in project JSON files. Use source URLs only.',
      });
      return;
    }

    const title =
      typeof rawProject.title === 'string' && rawProject.title.trim()
        ? rawProject.title.trim().slice(0, 120)
        : 'Untitled Project';

    const sanitizedSources = rawSources.map((src) => {
      const s = (src && typeof src === 'object' ? src : {}) as Record<string, unknown>;
      const sourceUrl = sanitizeSourceUrl(s.sourceUrl ?? s.originalUrl ?? s.url);
      return {
        id: typeof s.id === 'string' ? s.id.slice(0, 100) : `src_${crypto.randomBytes(4).toString('hex')}`,
        name: typeof s.name === 'string' ? s.name.slice(0, 160) : 'Untitled Media',
        type: typeof s.type === 'string' ? s.type : 'video',
        sourceUrl,
        duration: Number.isFinite(Number(s.duration)) ? Math.max(0, Number(s.duration)) : 5,
        ...(Number.isFinite(Number(s.width)) && Number(s.width) > 0 ? { width: Number(s.width) } : {}),
        ...(Number.isFinite(Number(s.height)) && Number(s.height) > 0 ? { height: Number(s.height) } : {}),
        ...(typeof s.proceduralType === 'string' && s.proceduralType
          ? { proceduralType: s.proceduralType.slice(0, 40) }
          : {}),
      };
    });

    const sanitizedDecisions = rawDecisions.map((d) => {
      const item = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
      const timelineStart = Number.isFinite(Number(item.timelineStart ?? item.startTime))
        ? Math.max(0, Number(item.timelineStart ?? item.startTime))
        : 0;
      const duration = Number.isFinite(Number(item.duration)) ? Math.max(0.05, Number(item.duration)) : 1;
      return {
        ...item,
        timelineStart,
        duration,
      };
    });

    const lastEnd = sanitizedDecisions.reduce(
      (max, d) => Math.max(max, d.timelineStart + d.duration),
      0
    );
    const width = Number.isFinite(Number(rawProject.width)) ? Math.max(120, Math.min(7680, Number(rawProject.width))) : 1920;
    const height = Number.isFinite(Number(rawProject.height)) ? Math.max(120, Math.min(7680, Number(rawProject.height))) : 1080;
    const fps = Number.isFinite(Number(rawProject.fps)) ? Math.max(1, Math.min(120, Number(rawProject.fps))) : 30;
    const duration = lastEnd > 0 ? Math.round(lastEnd * 1000) / 1000 : Number(rawProject.duration) || 10;

    const slug =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32) || 'project';
    const id = `${slug}-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const filePath = resolveSafeProjectFile(id);
    if (!filePath) {
      res.status(500).json({ error: 'Failed to allocate project storage path.' });
      return;
    }

    const sourceUrls = Array.from(
      new Set(
        sanitizedSources
          .map((s) => s.sourceUrl)
          .filter((u): u is string => typeof u === 'string' && u.length > 0)
      )
    );

    const textOverlayCount = sanitizedDecisions.filter(
      (d) => (d as Record<string, unknown>).type === 'text'
    ).length;

    const normalizedEdl = {
      format: 'video-studio-edl',
      version: '1.0',
      exportedAt:
        typeof rawEdl.exportedAt === 'string' ? rawEdl.exportedAt : new Date().toISOString(),
      project: {
        id,
        title,
        width,
        height,
        fps,
        backgroundColor:
          typeof rawProject.backgroundColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(rawProject.backgroundColor.trim())
            ? rawProject.backgroundColor.trim()
            : '#000000',
        duration,
        presetId: typeof rawProject.presetId === 'string' ? rawProject.presetId : '1080p',
      },
      tracks: rawTracks,
      sources: sanitizedSources,
      editDecisions: sanitizedDecisions,
    };

    const thumbnail = sanitizeThumbnail(body.thumbnail);
    const thumbnailTime = sanitizeThumbnailTime(body.thumbnailTime);

    const meta: StoredProjectRecord['meta'] = {
      id,
      title,
      filename: sanitizeFilename(body.filename, title),
      uploadedAt: Date.now(),
      duration,
      width,
      height,
      fps,
      clipCount: sanitizedDecisions.length,
      sourceCount: sanitizedSources.length,
      sourceUrls,
      textOverlayCount,
      ...(thumbnail ? { thumbnail } : {}),
      ...(thumbnailTime !== undefined ? { thumbnailTime } : {}),
    };

    const record: StoredProjectRecord = { meta, edl: normalizedEdl };
    await fs.promises.writeFile(filePath, JSON.stringify(record, null, 2), 'utf-8');

    res.status(201).json(record);
  } catch (err) {
    console.error('[server] Error storing project JSON:', err);
    res.status(500).json({ error: 'Failed to save project JSON on server.' });
  }
});

// Overwrite an existing project EDL JSON file on the server
projectsRouter.put('/:id', requireAuth, async (req, res) => {
  try {
    const filePath = resolveSafeProjectFile(req.params.id);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Project JSON not found on server.' });
      return;
    }

    let existingMeta: StoredProjectRecord['meta'] | null = null;
    try {
      const existingRaw = await fs.promises.readFile(filePath, 'utf-8');
      const existingParsed = JSON.parse(existingRaw) as StoredProjectRecord;
      if (existingParsed && existingParsed.meta) {
        existingMeta = existingParsed.meta;
      }
    } catch {
      existingMeta = null;
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }

    const rawEdl = (
      body.edl && typeof body.edl === 'object' ? body.edl : body
    ) as Record<string, unknown>;

    const rawProject = (rawEdl.project || rawEdl.settings) as Record<string, unknown> | undefined;
    const rawTracks = rawEdl.tracks;
    const rawDecisions = rawEdl.editDecisions || rawEdl.clips;
    const rawSources = rawEdl.sources || rawEdl.mediaLibrary || [];

    if (
      !rawProject ||
      typeof rawProject !== 'object' ||
      !Array.isArray(rawTracks) ||
      !Array.isArray(rawDecisions) ||
      !Array.isArray(rawSources)
    ) {
      res.status(400).json({
        error: 'Project JSON must contain project settings, tracks, sources, and editDecisions.',
      });
      return;
    }

    if (containsEmbeddedMedia(rawSources)) {
      res.status(400).json({
        error: 'Embedded media files are not permitted in project JSON files. Use source URLs only.',
      });
      return;
    }

    const id = req.params.id;
    const title =
      typeof rawProject.title === 'string' && rawProject.title.trim()
        ? rawProject.title.trim().slice(0, 120)
        : 'Untitled Project';

    const sanitizedSources = rawSources.map((src) => {
      const s = (src && typeof src === 'object' ? src : {}) as Record<string, unknown>;
      const sourceUrl = sanitizeSourceUrl(s.sourceUrl ?? s.originalUrl ?? s.url);
      return {
        id: typeof s.id === 'string' ? s.id.slice(0, 100) : `src_${crypto.randomBytes(4).toString('hex')}`,
        name: typeof s.name === 'string' ? s.name.slice(0, 160) : 'Untitled Media',
        type: typeof s.type === 'string' ? s.type : 'video',
        sourceUrl,
        duration: Number.isFinite(Number(s.duration)) ? Math.max(0, Number(s.duration)) : 5,
        ...(Number.isFinite(Number(s.width)) && Number(s.width) > 0 ? { width: Number(s.width) } : {}),
        ...(Number.isFinite(Number(s.height)) && Number(s.height) > 0 ? { height: Number(s.height) } : {}),
        ...(typeof s.proceduralType === 'string' && s.proceduralType
          ? { proceduralType: s.proceduralType.slice(0, 40) }
          : {}),
      };
    });

    const sanitizedDecisions = rawDecisions.map((d) => {
      const item = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
      const timelineStart = Number.isFinite(Number(item.timelineStart ?? item.startTime))
        ? Math.max(0, Number(item.timelineStart ?? item.startTime))
        : 0;
      const duration = Number.isFinite(Number(item.duration)) ? Math.max(0.05, Number(item.duration)) : 1;
      return {
        ...item,
        timelineStart,
        duration,
      };
    });

    const lastEnd = sanitizedDecisions.reduce(
      (max, d) => Math.max(max, d.timelineStart + d.duration),
      0
    );
    const width = Number.isFinite(Number(rawProject.width)) ? Math.max(120, Math.min(7680, Number(rawProject.width))) : 1920;
    const height = Number.isFinite(Number(rawProject.height)) ? Math.max(120, Math.min(7680, Number(rawProject.height))) : 1080;
    const fps = Number.isFinite(Number(rawProject.fps)) ? Math.max(1, Math.min(120, Number(rawProject.fps))) : 30;
    const duration = lastEnd > 0 ? Math.round(lastEnd * 1000) / 1000 : Number(rawProject.duration) || 10;

    const sourceUrls = Array.from(
      new Set(
        sanitizedSources
          .map((s) => s.sourceUrl)
          .filter((u): u is string => typeof u === 'string' && u.length > 0)
      )
    );

    const textOverlayCount = sanitizedDecisions.filter(
      (d) => (d as Record<string, unknown>).type === 'text'
    ).length;

    const normalizedEdl = {
      format: 'video-studio-edl',
      version: '1.0',
      exportedAt: new Date().toISOString(),
      project: {
        id,
        title,
        width,
        height,
        fps,
        backgroundColor:
          typeof rawProject.backgroundColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(rawProject.backgroundColor.trim())
            ? rawProject.backgroundColor.trim()
            : '#000000',
        duration,
        presetId: typeof rawProject.presetId === 'string' ? rawProject.presetId : '1080p',
      },
      tracks: rawTracks,
      sources: sanitizedSources,
      editDecisions: sanitizedDecisions,
    };

    const hasThumbnailField = Object.prototype.hasOwnProperty.call(body, 'thumbnail');
    const nextThumbnail = hasThumbnailField
      ? sanitizeThumbnail(body.thumbnail)
      : sanitizeThumbnail(existingMeta?.thumbnail);
    const hasThumbnailTimeField = Object.prototype.hasOwnProperty.call(body, 'thumbnailTime');
    const nextThumbnailTime = hasThumbnailTimeField
      ? sanitizeThumbnailTime(body.thumbnailTime)
      : sanitizeThumbnailTime(existingMeta?.thumbnailTime);

    const meta: StoredProjectRecord['meta'] = {
      id,
      title,
      filename: sanitizeFilename(body.filename, title),
      uploadedAt: Date.now(),
      duration,
      width,
      height,
      fps,
      clipCount: sanitizedDecisions.length,
      sourceCount: sanitizedSources.length,
      sourceUrls,
      textOverlayCount,
      ...(nextThumbnail ? { thumbnail: nextThumbnail } : {}),
      ...(nextThumbnailTime !== undefined ? { thumbnailTime: nextThumbnailTime } : {}),
    };

    const record: StoredProjectRecord = { meta, edl: normalizedEdl };
    await fs.promises.writeFile(filePath, JSON.stringify(record, null, 2), 'utf-8');

    res.json(record);
  } catch (err) {
    console.error('[server] Error overwriting project JSON:', err);
    res.status(500).json({ error: 'Failed to overwrite project JSON on server.' });
  }
});

// Get a single stored project JSON by ID
projectsRouter.get('/:id', async (req, res) => {
  try {
    const filePath = resolveSafeProjectFile(req.params.id);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Project JSON not found on server.' });
      return;
    }

    const raw = await fs.promises.readFile(filePath, 'utf-8');
    const record = JSON.parse(raw) as StoredProjectRecord;
    res.json(record);
  } catch (err) {
    console.error('[server] Error reading project:', err);
    res.status(500).json({ error: 'Failed to load project JSON from server.' });
  }
});

// Update stored project title by ID
projectsRouter.patch('/:id', requireAuth, async (req, res) => {
  try {
    const filePath = resolveSafeProjectFile(req.params.id);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Project JSON not found on server.' });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const rawTitle = body?.title;
    if (typeof rawTitle !== 'string' || !rawTitle.trim()) {
      res.status(400).json({ error: 'Project name cannot be empty.' });
      return;
    }

    const cleanTitle = rawTitle.trim().slice(0, 120);
    const raw = await fs.promises.readFile(filePath, 'utf-8');
    const record = JSON.parse(raw) as StoredProjectRecord;

    record.meta.title = cleanTitle;
    if (record.edl && typeof record.edl.project === 'object' && record.edl.project !== null) {
      (record.edl.project as Record<string, unknown>).title = cleanTitle;
    }

    await fs.promises.writeFile(filePath, JSON.stringify(record, null, 2), 'utf-8');
    res.json(record);
  } catch (err) {
    console.error('[server] Error renaming project:', err);
    res.status(500).json({ error: 'Failed to update project name.' });
  }
});

// Delete a stored project JSON by ID
projectsRouter.delete('/:id', requireAuth, async (req, res) => {
  try {
    const filePath = resolveSafeProjectFile(req.params.id);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath);
    }
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    console.error('[server] Error deleting project:', err);
    res.status(500).json({ error: 'Failed to delete project JSON from server.' });
  }
});

app.use('/api/auth', authRouter);
app.use('/videoeditor/api/auth', authRouter);
app.use('/api/projects', projectsRouter);
app.use('/videoeditor/api/projects', projectsRouter);

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use('/videoeditor', express.static(distDir));
    app.use(express.static(distDir));
    app.get('/videoeditor/*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();

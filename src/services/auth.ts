type AuthBackendKind = 'node' | 'php';

let detectedAuthBackend: AuthBackendKind | null = null;
let inMemoryAuthToken: string | null = null;

function getNormalizedBasePath(): string {
  const baseEnv = import.meta.env.BASE_URL || '/';
  if (baseEnv === '.' || baseEnv === './') {
    return '';
  }
  return baseEnv.endsWith('/') ? baseEnv : `${baseEnv}/`;
}

function getNodeAuthEndpoint(action: 'login' | 'me' | 'logout'): string {
  return `${getNormalizedBasePath()}api/auth/${action}`;
}

function getPhpAuthEndpoint(action: 'login' | 'me' | 'logout'): string {
  return `${getNormalizedBasePath()}api/auth.php?action=${encodeURIComponent(action)}`;
}

function isJsonContentType(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.toLowerCase().includes('application/json');
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token && token.trim() ? token.trim() : null;
}

export function getAuthHeaders(): Record<string, string> {
  if (!inMemoryAuthToken) return {};
  return { Authorization: `Bearer ${inMemoryAuthToken}` };
}

interface AuthResponsePayload {
  authenticated?: boolean;
  username?: string;
  token?: string;
  expiresAt?: number;
  error?: string;
}

async function authRequest<T extends AuthResponsePayload>(options: {
  action: 'login' | 'me' | 'logout';
  method: 'GET' | 'POST';
  body?: unknown;
  defaultError: string;
}): Promise<T> {
  const { action, method, body, defaultError } = options;

  const buildHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = { ...getAuthHeaders() };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    return headers;
  };

  const tryNode = async (): Promise<{ matched: boolean; data?: T }> => {
    const headers = buildHeaders();
    const res = await fetch(getNodeAuthEndpoint(action), {
      method,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!isJsonContentType(res)) {
      return { matched: false };
    }
    const payload = (await res.json().catch(() => ({}))) as T;
    if (!res.ok) {
      throw new Error(payload.error || defaultError);
    }
    detectedAuthBackend = 'node';
    return { matched: true, data: payload };
  };

  const tryPhp = async (): Promise<{ matched: boolean; data?: T }> => {
    const headers = buildHeaders();
    const res = await fetch(getPhpAuthEndpoint(action), {
      method,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!isJsonContentType(res)) {
      return { matched: false };
    }
    const payload = (await res.json().catch(() => ({}))) as T;
    if (!res.ok) {
      throw new Error(payload.error || defaultError);
    }
    detectedAuthBackend = 'php';
    return { matched: true, data: payload };
  };

  if (detectedAuthBackend === 'php') {
    const phpRes = await tryPhp();
    if (phpRes.matched) return phpRes.data as T;
  } else {
    try {
      const nodeRes = await tryNode();
      if (nodeRes.matched) return nodeRes.data as T;
    } catch (err) {
      if (err instanceof Error && !(err instanceof TypeError)) {
        throw err;
      }
    }

    const phpRes = await tryPhp();
    if (phpRes.matched) return phpRes.data as T;
  }

  throw new Error(
    'Authentication service is unavailable. Ensure api/auth or api/auth.php is reachable on the server.'
  );
}

export async function apiLogin(
  username: string,
  password: string
): Promise<{ username: string; expiresAt: number }> {
  const data = await authRequest<AuthResponsePayload>({
    action: 'login',
    method: 'POST',
    body: { username, password },
    defaultError: 'Invalid username or password.',
  });

  if (!data.token || !data.username) {
    throw new Error('Authentication failed: server did not return a session token.');
  }

  setAuthToken(data.token);
  return {
    username: data.username,
    expiresAt: data.expiresAt || Date.now() + 12 * 60 * 60 * 1000,
  };
}

export async function apiCheckSession(): Promise<{ username: string } | null> {
  if (!inMemoryAuthToken) return null;
  try {
    const data = await authRequest<AuthResponsePayload>({
      action: 'me',
      method: 'GET',
      defaultError: 'Session expired.',
    });
    if (data.authenticated && data.username) {
      return { username: data.username };
    }
    setAuthToken(null);
    return null;
  } catch {
    setAuthToken(null);
    return null;
  }
}

export async function apiLogout(): Promise<void> {
  try {
    if (inMemoryAuthToken) {
      await authRequest<AuthResponsePayload>({
        action: 'logout',
        method: 'POST',
        defaultError: 'Failed to log out.',
      });
    }
  } catch {
    // Always clear local in-memory token even if network fails
  } finally {
    setAuthToken(null);
  }
}

import {
  ProjectData,
  ProjectEdlJson,
  EdlSourceItem,
  EdlDecision,
  MediaItem,
  TimelineClip,
  TimelineTrack,
  ProjectSettings,
  ServerProjectMeta,
} from '../types';
import { DEFAULT_TRACKS, DEFAULT_TRANSFORM, DEFAULT_AUDIO } from '../constants/presets';
import { getAuthHeaders } from './auth';

const EMBEDDED_MEDIA_SCHEME_RE = /^(?:blob:|data:)/i;
const ALLOWED_SOURCE_URL_RE = /^(?:https?:\/\/|\/)/i;

/**
 * Extracts a clean external URL or relative path; strips blob:/data: media URLs completely.
 */
export function sanitizeExternalSourceUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || EMBEDDED_MEDIA_SCHEME_RE.test(trimmed)) {
    return null;
  }
  if (!ALLOWED_SOURCE_URL_RE.test(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Converts the active editor ProjectData into a lightweight EDL JSON object
 * containing ONLY edit decisions, tracks, settings, and external source URLs (no media bytes).
 */
export function buildEdlJsonFromProject(project: ProjectData): ProjectEdlJson {
  const mediaById = new Map<string, MediaItem>(
    (project.mediaLibrary || []).map((m) => [m.id, m])
  );

  // Collect referenced source IDs plus any external URL media in library
  const includedMediaIds = new Set<string>();
  (project.clips || []).forEach((c) => {
    if (c.mediaId) includedMediaIds.add(c.mediaId);
  });
  (project.mediaLibrary || []).forEach((m) => {
    if (sanitizeExternalSourceUrl(m.originalUrl || m.url)) {
      includedMediaIds.add(m.id);
    }
  });

  const sources: EdlSourceItem[] = [];
  includedMediaIds.forEach((id) => {
    const media = mediaById.get(id);
    if (!media) return;

    const sourceUrl = sanitizeExternalSourceUrl(media.originalUrl || media.url);
    const inferredProcedural =
      media.proceduralType ||
      (media.source === 'sample'
        ? media.name.toLowerCase().includes('sunset')
          ? 'sunset'
          : media.name.toLowerCase().includes('countdown')
          ? 'countdown'
          : media.type === 'video'
          ? 'synthwave'
          : undefined
        : undefined);

    sources.push({
      id: media.id,
      name: media.name,
      type: media.type,
      sourceUrl,
      duration: Number.isFinite(media.duration) ? media.duration : 0,
      ...(media.width ? { width: media.width } : {}),
      ...(media.height ? { height: media.height } : {}),
      ...(inferredProcedural ? { proceduralType: inferredProcedural } : {}),
    });
  });

  const sortedClips = [...(project.clips || [])].sort(
    (a, b) => a.startTime - b.startTime
  );

  const editDecisions: EdlDecision[] = sortedClips.map((clip) => ({
    id: clip.id,
    trackId: clip.trackId,
    ...(clip.mediaId ? { sourceId: clip.mediaId } : {}),
    name: clip.name,
    type: clip.type,
    timelineStart: Math.round(clip.startTime * 1000) / 1000,
    duration: Math.round(clip.duration * 1000) / 1000,
    sourceStart: Math.round(clip.sourceStart * 1000) / 1000,
    sourceDuration: Math.round(clip.sourceDuration * 1000) / 1000,
    transform: { ...clip.transform },
    audio: { ...clip.audio },
    ...(clip.linkedClipId ? { linkedClipId: clip.linkedClipId } : {}),
    ...(clip.isSeparatedAudio ? { isSeparatedAudio: true } : {}),
    ...(clip.transitionIn ? { transitionIn: { ...clip.transitionIn } } : {}),
    ...(clip.transitionOut ? { transitionOut: { ...clip.transitionOut } } : {}),
    ...(clip.textConfig ? { textConfig: { ...clip.textConfig } } : {}),
  }));

  const lastClipEnd = editDecisions.reduce(
    (max, d) => Math.max(max, d.timelineStart + d.duration),
    0
  );

  return {
    format: 'video-studio-edl',
    version: '1.0',
    exportedAt: new Date().toISOString(),
    project: {
      id: project.settings.id,
      title: project.settings.title,
      width: project.settings.width,
      height: project.settings.height,
      fps: project.settings.fps,
      backgroundColor: project.settings.backgroundColor || '#000000',
      duration: lastClipEnd > 0 ? Math.round(lastClipEnd * 1000) / 1000 : project.settings.duration,
      presetId: project.settings.presetId,
    },
    tracks: (project.tracks || DEFAULT_TRACKS).map((t) => ({ ...t })),
    sources,
    editDecisions,
  };
}

/**
 * Triggers a browser download of the project's EDL JSON file (zero embedded media).
 */
export function downloadProjectEdlJson(project: ProjectData): ProjectEdlJson {
  const edl = buildEdlJsonFromProject(project);
  const jsonStr = JSON.stringify(edl, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeName =
    (project.settings.title || 'video_project')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'video_project';
  a.download = `${safeName}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return edl;
}

/**
 * Parses either a ProjectEdlJson object/string or a legacy ProjectData JSON into runnable ProjectData.
 */
export function parseEdlJsonToProjectData(input: unknown): {
  edl: ProjectEdlJson;
  projectData: ProjectData;
  missingSourceNames: string[];
} {
  const parsed = typeof input === 'string' ? JSON.parse(input) : input;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid JSON structure: expected a project object.');
  }

  const obj = parsed as Record<string, unknown>;

  // Support both new EDL format (`project` + `editDecisions` + `sources`) and legacy `.veproj`
  const isEdlFormat =
    obj.format === 'video-studio-edl' ||
    (Array.isArray(obj.editDecisions) && typeof obj.project === 'object' && obj.project !== null);

  let edl: ProjectEdlJson;

  if (isEdlFormat) {
    const rawProject = obj.project as Record<string, unknown>;
    const rawTracks = Array.isArray(obj.tracks) ? (obj.tracks as TimelineTrack[]) : DEFAULT_TRACKS;
    const rawSources = Array.isArray(obj.sources) ? (obj.sources as EdlSourceItem[]) : [];
    const rawDecisions = Array.isArray(obj.editDecisions) ? (obj.editDecisions as EdlDecision[]) : [];

    edl = {
      format: 'video-studio-edl',
      version: '1.0',
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      project: {
        id: typeof rawProject.id === 'string' ? rawProject.id : `proj_${Date.now()}`,
        title: typeof rawProject.title === 'string' && rawProject.title.trim() ? rawProject.title.trim() : 'Untitled Project',
        width: Number(rawProject.width) || 1920,
        height: Number(rawProject.height) || 1080,
        fps: Number(rawProject.fps) || 30,
        backgroundColor: typeof rawProject.backgroundColor === 'string' ? rawProject.backgroundColor : '#000000',
        duration: Number(rawProject.duration) || 10,
        presetId: typeof rawProject.presetId === 'string' ? rawProject.presetId : '1080p',
      },
      tracks: rawTracks,
      sources: rawSources.map((s) => ({
        ...s,
        sourceUrl: sanitizeExternalSourceUrl(s.sourceUrl),
      })),
      editDecisions: rawDecisions,
    };
  } else if (obj.settings && Array.isArray(obj.tracks) && Array.isArray(obj.clips)) {
    const legacy = obj as unknown as ProjectData;
    edl = buildEdlJsonFromProject(legacy);
  } else {
    throw new Error('Unrecognized project JSON format. Expected editDecisions, tracks, and project metadata.');
  }

  const missingSourceNames: string[] = [];

  const mediaLibrary: MediaItem[] = edl.sources.map((src) => {
    const cleanUrl = sanitizeExternalSourceUrl(src.sourceUrl);
    if (!cleanUrl && !src.proceduralType && src.type !== 'text') {
      missingSourceNames.push(src.name);
    }
    return {
      id: src.id,
      name: src.name,
      type: src.type,
      url: cleanUrl || '',
      originalUrl: cleanUrl || undefined,
      duration: src.duration || 5,
      width: src.width,
      height: src.height,
      source: src.proceduralType ? 'sample' : 'url',
      proceduralType: src.proceduralType,
      createdAt: Date.now(),
    };
  });

  const clips: TimelineClip[] = edl.editDecisions.map((d) => ({
    id: d.id,
    trackId: d.trackId,
    mediaId: d.sourceId,
    name: d.name,
    type: d.type,
    startTime: Math.max(0, Number(d.timelineStart) || 0),
    duration: Math.max(0.05, Number(d.duration) || 1),
    sourceStart: Math.max(0, Number(d.sourceStart) || 0),
    sourceDuration: Math.max(0.05, Number(d.sourceDuration) || Number(d.duration) || 1),
    transform: { ...DEFAULT_TRANSFORM, ...(d.transform || {}) },
    audio: { ...DEFAULT_AUDIO, ...(d.audio || {}) },
    linkedClipId: d.linkedClipId,
    isSeparatedAudio: d.isSeparatedAudio,
    transitionIn: d.transitionIn,
    transitionOut: d.transitionOut,
    textConfig: d.textConfig,
  }));

  const maxClipEnd = clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);

  const settings: ProjectSettings = {
    id: edl.project.id,
    title: edl.project.title,
    width: edl.project.width,
    height: edl.project.height,
    fps: edl.project.fps,
    backgroundColor: edl.project.backgroundColor || '#000000',
    duration: maxClipEnd > 0 ? maxClipEnd : edl.project.duration || 10,
    presetId: edl.project.presetId || '1080p',
    lastModified: Date.now(),
  };

  return {
    edl,
    projectData: {
      settings,
      tracks: edl.tracks.length > 0 ? edl.tracks : DEFAULT_TRACKS,
      clips,
      mediaLibrary,
    },
    missingSourceNames,
  };
}

type BackendKind = 'node' | 'php';

let detectedBackend: BackendKind | null = null;

function getNormalizedBasePath(): string {
  const baseEnv = import.meta.env.BASE_URL || '/';
  if (baseEnv === '.' || baseEnv === './') {
    return '';
  }
  return baseEnv.endsWith('/') ? baseEnv : `${baseEnv}/`;
}

function getNodeEndpoint(id?: string): string {
  const base = getNormalizedBasePath();
  return id ? `${base}api/projects/${encodeURIComponent(id)}` : `${base}api/projects`;
}

function getPhpEndpoint(params?: Record<string, string>): string {
  const base = getNormalizedBasePath();
  const qs = params ? new URLSearchParams(params).toString() : '';
  return `${base}api/projects.php${qs ? `?${qs}` : ''}`;
}

function isJsonContentType(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.toLowerCase().includes('application/json');
}

async function serverRequest<T>(options: {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  id?: string;
  body?: unknown;
  defaultError: string;
}): Promise<T> {
  const { method, id, body, defaultError } = options;

  const buildHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = { ...getAuthHeaders() };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    return headers;
  };

  const tryNode = async (): Promise<{ matched: boolean; data?: T }> => {
    const headers = buildHeaders();
    const res = await fetch(getNodeEndpoint(id), {
      method,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!isJsonContentType(res)) {
      return { matched: false };
    }
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((payload as { error?: string }).error || defaultError);
    }
    detectedBackend = 'node';
    return { matched: true, data: payload as T };
  };

  const tryPhp = async (): Promise<{ matched: boolean; data?: T }> => {
    const query: Record<string, string> = {};
    if (id) query.id = id;

    // Shared Apache/ModSecurity hosts often block PUT/PATCH/DELETE verbs; tunnel via POST ?_method=
    const useOverride = method === 'PUT' || method === 'PATCH' || method === 'DELETE';
    if (useOverride) {
      query._method = method;
    }

    const headers = buildHeaders();
    const res = await fetch(getPhpEndpoint(query), {
      method: useOverride ? 'POST' : method,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!isJsonContentType(res)) {
      return { matched: false };
    }
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((payload as { error?: string }).error || defaultError);
    }
    detectedBackend = 'php';
    return { matched: true, data: payload as T };
  };

  if (detectedBackend === 'php') {
    const phpRes = await tryPhp();
    if (phpRes.matched) return phpRes.data as T;
  } else {
    try {
      const nodeRes = await tryNode();
      if (nodeRes.matched) return nodeRes.data as T;
    } catch (err) {
      // Re-throw genuine server validation/JSON errors instead of falling through
      if (err instanceof Error && !(err instanceof TypeError)) {
        throw err;
      }
    }

    const phpRes = await tryPhp();
    if (phpRes.matched) return phpRes.data as T;
  }

  throw new Error(
    'Server-side gallery storage is unavailable. Ensure api/projects or api/projects.php is reachable on the server.'
  );
}

export async function apiListServerProjects(): Promise<ServerProjectMeta[]> {
  const data = await serverRequest<{ projects?: ServerProjectMeta[] }>({
    method: 'GET',
    defaultError: 'Failed to load gallery projects from server.',
  });
  return Array.isArray(data.projects) ? data.projects : [];
}

export async function apiUploadProjectJson(
  rawJsonText: string,
  filename?: string
): Promise<{ meta: ServerProjectMeta; edl: ProjectEdlJson }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  // Normalize on client first to strip any accidental non-URL fields and validate structure
  const { edl } = parseEdlJsonToProjectData(parsed);

  return serverRequest<{ meta: ServerProjectMeta; edl: ProjectEdlJson }>({
    method: 'POST',
    body: {
      filename: filename || `${edl.project.title || 'project'}.json`,
      edl,
    },
    defaultError: 'Failed to store JSON file on server.',
  });
}

export async function apiGetServerProject(
  id: string
): Promise<{ meta: ServerProjectMeta; edl: ProjectEdlJson }> {
  return serverRequest<{ meta: ServerProjectMeta; edl: ProjectEdlJson }>({
    method: 'GET',
    id,
    defaultError: 'Project JSON not found on server.',
  });
}

export async function apiSaveProjectToGallery(
  project: ProjectData,
  options?: { thumbnail?: string | null; thumbnailTime?: number }
): Promise<{ meta: ServerProjectMeta; edl: ProjectEdlJson }> {
  const edl = buildEdlJsonFromProject(project);
  const safeBase =
    (project.settings.title || 'project')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'project';
  const filename = `${safeBase}.json`;

  const body: Record<string, unknown> = {
    filename,
    edl,
  };
  if (options && options.thumbnail !== undefined) {
    body.thumbnail = options.thumbnail;
  }
  if (options && options.thumbnailTime !== undefined) {
    body.thumbnailTime = options.thumbnailTime;
  }

  return serverRequest<{ meta: ServerProjectMeta; edl: ProjectEdlJson }>({
    method: 'POST',
    body,
    defaultError: 'Failed to save project JSON to server gallery.',
  });
}

export async function apiOverwriteProjectInGallery(
  id: string,
  project: ProjectData,
  options?: { thumbnail?: string | null; thumbnailTime?: number }
): Promise<{ meta: ServerProjectMeta; edl: ProjectEdlJson }> {
  const edl = buildEdlJsonFromProject(project);
  edl.project.id = id;
  const safeBase =
    (project.settings.title || 'project')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'project';
  const filename = `${safeBase}.json`;

  const body: Record<string, unknown> = {
    filename,
    edl,
  };
  if (options && options.thumbnail !== undefined) {
    body.thumbnail = options.thumbnail;
  }
  if (options && options.thumbnailTime !== undefined) {
    body.thumbnailTime = options.thumbnailTime;
  }

  return serverRequest<{ meta: ServerProjectMeta; edl: ProjectEdlJson }>({
    method: 'PUT',
    id,
    body,
    defaultError: 'Failed to overwrite project JSON on server.',
  });
}

export async function apiRenameServerProject(
  id: string,
  title: string
): Promise<{ meta: ServerProjectMeta; edl: ProjectEdlJson }> {
  return serverRequest<{ meta: ServerProjectMeta; edl: ProjectEdlJson }>({
    method: 'PATCH',
    id,
    body: { title },
    defaultError: 'Failed to rename project on server.',
  });
}

export async function apiDeleteServerProject(id: string): Promise<void> {
  await serverRequest<{ deleted?: boolean }>({
    method: 'DELETE',
    id,
    defaultError: 'Failed to delete project from server.',
  });
}

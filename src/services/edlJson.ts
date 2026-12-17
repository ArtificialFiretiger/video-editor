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

const STATIC_GALLERY_STORAGE_KEY = 'video_studio_static_edl_gallery_v1';

function getApiProjectsEndpoint(suffix = ''): string {
  const baseEnv = import.meta.env.BASE_URL || '/';
  if (baseEnv === '.' || baseEnv === './') {
    return `api/projects${suffix}`;
  }
  const normalizedBase = baseEnv.endsWith('/') ? baseEnv : `${baseEnv}/`;
  return `${normalizedBase}api/projects${suffix}`;
}

function isJsonContentType(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.toLowerCase().includes('application/json');
}

interface StoredStaticRecord {
  meta: ServerProjectMeta;
  edl: ProjectEdlJson;
}

function readStaticGalleryStore(): StoredStaticRecord[] {
  try {
    const raw = localStorage.getItem(STATIC_GALLERY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredStaticRecord[]) : [];
  } catch {
    return [];
  }
}

function writeStaticGalleryStore(records: StoredStaticRecord[]): void {
  localStorage.setItem(STATIC_GALLERY_STORAGE_KEY, JSON.stringify(records));
}

function saveToStaticGallery(
  edl: ProjectEdlJson,
  filename?: string
): { meta: ServerProjectMeta; edl: ProjectEdlJson } {
  const hasEmbeddedMedia = edl.sources.some(
    (s) => s.sourceUrl && /^data:(?:video|audio|image)\//i.test(s.sourceUrl.trim())
  );
  if (hasEmbeddedMedia) {
    throw new Error('Embedded media files are not permitted in project JSON files. Use source URLs only.');
  }

  const title = (edl.project.title || 'Untitled Project').trim().slice(0, 120) || 'Untitled Project';
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'project';
  const id = `${slug}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const cleanFileBase =
    (filename || `${title}.json`).split('/').pop()?.replace(/[^a-zA-Z0-9._-]/g, '_') || `${slug}.json`;
  const finalFilename = cleanFileBase.endsWith('.json') ? cleanFileBase : `${cleanFileBase}.json`;

  const sourceUrls = Array.from(
    new Set(edl.sources.map((s) => s.sourceUrl).filter((u): u is string => Boolean(u)))
  );

  const normalizedEdl: ProjectEdlJson = {
    ...edl,
    project: {
      ...edl.project,
      id,
      title,
    },
  };

  const meta: ServerProjectMeta = {
    id,
    title,
    filename: finalFilename,
    uploadedAt: Date.now(),
    duration: normalizedEdl.project.duration,
    width: normalizedEdl.project.width,
    height: normalizedEdl.project.height,
    fps: normalizedEdl.project.fps,
    clipCount: normalizedEdl.editDecisions.length,
    sourceCount: normalizedEdl.sources.length,
    sourceUrls,
    textOverlayCount: normalizedEdl.editDecisions.filter((d) => d.type === 'text').length,
  };

  const records = readStaticGalleryStore();
  records.unshift({ meta, edl: normalizedEdl });
  writeStaticGalleryStore(records);
  return { meta, edl: normalizedEdl };
}

export async function apiListServerProjects(): Promise<ServerProjectMeta[]> {
  try {
    const res = await fetch(getApiProjectsEndpoint());
    if (isJsonContentType(res)) {
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error((errBody as { error?: string }).error || 'Failed to load gallery projects from server.');
      }
      const data = (await res.json()) as { projects?: ServerProjectMeta[] };
      return Array.isArray(data.projects) ? data.projects : [];
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Failed to load gallery')) {
      throw err;
    }
  }

  // Static deployment fallback (e.g. FTP static hosting without Node backend)
  return readStaticGalleryStore()
    .map((r) => r.meta)
    .sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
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

  try {
    const res = await fetch(getApiProjectsEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: filename || `${edl.project.title || 'project'}.json`,
        edl,
      }),
    });

    if (isJsonContentType(res)) {
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error((errBody as { error?: string }).error || 'Failed to store JSON file on server.');
      }
      return (await res.json()) as { meta: ServerProjectMeta; edl: ProjectEdlJson };
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Failed to store') ||
        err.message.includes('not permitted') ||
        err.message.includes('must contain'))
    ) {
      throw err;
    }
  }

  return saveToStaticGallery(edl, filename);
}

export async function apiGetServerProject(
  id: string
): Promise<{ meta: ServerProjectMeta; edl: ProjectEdlJson }> {
  try {
    const res = await fetch(getApiProjectsEndpoint(`/${encodeURIComponent(id)}`));
    if (isJsonContentType(res)) {
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error((errBody as { error?: string }).error || 'Project JSON not found on server.');
      }
      return (await res.json()) as { meta: ServerProjectMeta; edl: ProjectEdlJson };
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('not found') || err.message.includes('Failed to load') || err.message.includes('Invalid'))
    ) {
      throw err;
    }
  }

  const found = readStaticGalleryStore().find((r) => r.meta.id === id);
  if (!found) {
    throw new Error('Project JSON not found in gallery.');
  }
  return found;
}

export async function apiSaveProjectToGallery(
  project: ProjectData
): Promise<{ meta: ServerProjectMeta; edl: ProjectEdlJson }> {
  const edl = buildEdlJsonFromProject(project);
  const safeBase =
    (project.settings.title || 'project')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'project';
  const filename = `${safeBase}.json`;

  try {
    const res = await fetch(getApiProjectsEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename,
        edl,
      }),
    });

    if (isJsonContentType(res)) {
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error((errBody as { error?: string }).error || 'Failed to save project JSON to gallery.');
      }
      return (await res.json()) as { meta: ServerProjectMeta; edl: ProjectEdlJson };
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Failed to save') ||
        err.message.includes('not permitted') ||
        err.message.includes('must contain'))
    ) {
      throw err;
    }
  }

  return saveToStaticGallery(edl, filename);
}

export async function apiRenameServerProject(
  id: string,
  title: string
): Promise<{ meta: ServerProjectMeta; edl: ProjectEdlJson }> {
  try {
    const res = await fetch(getApiProjectsEndpoint(`/${encodeURIComponent(id)}`), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });

    if (isJsonContentType(res)) {
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error((errBody as { error?: string }).error || 'Failed to rename project.');
      }
      return (await res.json()) as { meta: ServerProjectMeta; edl: ProjectEdlJson };
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Failed to rename') ||
        err.message.includes('cannot be empty') ||
        err.message.includes('not found') ||
        err.message.includes('Invalid'))
    ) {
      throw err;
    }
  }

  const cleanTitle = title.trim().slice(0, 120);
  if (!cleanTitle) {
    throw new Error('Project name cannot be empty.');
  }
  const records = readStaticGalleryStore();
  const idx = records.findIndex((r) => r.meta.id === id);
  if (idx === -1) {
    throw new Error('Project JSON not found in gallery.');
  }
  records[idx].meta.title = cleanTitle;
  records[idx].edl.project.title = cleanTitle;
  writeStaticGalleryStore(records);
  return records[idx];
}

export async function apiDeleteServerProject(id: string): Promise<void> {
  try {
    const res = await fetch(getApiProjectsEndpoint(`/${encodeURIComponent(id)}`), {
      method: 'DELETE',
    });
    if (isJsonContentType(res)) {
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error((errBody as { error?: string }).error || 'Failed to delete project from server.');
      }
      return;
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Failed to delete')) {
      throw err;
    }
  }

  const records = readStaticGalleryStore().filter((r) => r.meta.id !== id);
  writeStaticGalleryStore(records);
}

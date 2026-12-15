import { ProjectData, MediaItem, ProjectSettings } from '../types';

const DB_NAME = 'VideoEditorStudio_DB';
const DB_VERSION = 1;
const STORE_MEDIA = 'media_blobs';
const STORE_PROJECTS = 'projects';
const LOCAL_STORAGE_ACTIVE_KEY = 'video_editor_active_project';
const LOCAL_STORAGE_CATALOG_KEY = 'video_editor_saved_projects_catalog';

export interface SavedProjectMeta {
  id: string;
  title: string;
  lastModified: number;
  createdAt: number;
  duration: number;
  width: number;
  height: number;
  fps: number;
  clipCount: number;
  mediaCount: number;
}

// Open IndexedDB database
function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Store a media Blob in IndexedDB
export async function saveMediaBlob(id: string, blob: Blob): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      const store = tx.objectStore(STORE_MEDIA);
      store.put({ id, blob, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('Failed to store media blob in IndexedDB:', err);
  }
}

// Retrieve a media Blob from IndexedDB
export async function getMediaBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const store = tx.objectStore(STORE_MEDIA);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result ? req.result.blob : null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Failed to retrieve media blob from IndexedDB:', err);
    return null;
  }
}

/**
 * Re-creates valid object URLs for persisted media items whose URLs expired upon page reload
 */
export async function restoreMediaLibraryBlobs(mediaList: MediaItem[]): Promise<MediaItem[]> {
  const restored: MediaItem[] = [];
  for (const m of mediaList) {
    if (m.url && m.url.startsWith('blob:')) {
      const blob = await getMediaBlob(m.id);
      if (blob) {
        restored.push({
          ...m,
          url: URL.createObjectURL(blob),
        });
        continue;
      }
    }
    restored.push(m);
  }
  return restored;
}

// Save active project to LocalStorage and IndexedDB
export async function saveProject(project: ProjectData): Promise<void> {
  try {
    localStorage.setItem(LOCAL_STORAGE_ACTIVE_KEY, JSON.stringify(project));
    const db = await openDB();
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    const store = tx.objectStore(STORE_PROJECTS);
    store.put({ id: project.settings.id, data: project, updatedAt: Date.now() });
  } catch (err) {
    console.warn('Failed to save project:', err);
  }
}

// Load active project from LocalStorage
export function loadActiveProject(): ProjectData | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_ACTIVE_KEY);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch (err) {
    console.warn('Failed to parse active project from localStorage:', err);
  }
  return null;
}

export function clearStoredProject(): void {
  try {
    localStorage.removeItem(LOCAL_STORAGE_ACTIVE_KEY);
  } catch {
    // Ignore
  }
}

// Delete single media blob from IndexedDB
export async function deleteMediaBlob(id: string): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      const store = tx.objectStore(STORE_MEDIA);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('Failed to delete media blob from IndexedDB:', err);
  }
}

// Clear all media blobs from IndexedDB
export async function clearAllMediaBlobs(): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      const store = tx.objectStore(STORE_MEDIA);
      store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('Failed to clear media blobs from IndexedDB:', err);
  }
}

/**
 * Lists all named projects stored in localStorage
 */
export function listSavedProjects(): SavedProjectMeta[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_CATALOG_KEY);
    if (!raw) return [];
    const list: SavedProjectMeta[] = JSON.parse(raw);
    return Array.isArray(list) ? list.sort((a, b) => b.lastModified - a.lastModified) : [];
  } catch (err) {
    console.warn('Failed to list saved projects from localStorage:', err);
    return [];
  }
}

/**
 * Saves a project to localStorage under a dedicated key and updates the catalog
 */
export function saveNamedProject(project: ProjectData, customTitle?: string): SavedProjectMeta {
  const finalTitle = (customTitle && customTitle.trim().length > 0)
    ? customTitle.trim()
    : (project.settings.title?.trim() || 'Untitled Video Project');

  const projectId = project.settings.id || `proj_${Date.now()}`;
  const now = Date.now();

  const projectToSave: ProjectData = {
    ...project,
    settings: {
      ...project.settings,
      id: projectId,
      title: finalTitle,
      lastModified: now,
    },
  };

  // 1. Store full project in localStorage
  const projectStorageKey = `video_editor_proj_${projectId}`;
  localStorage.setItem(projectStorageKey, JSON.stringify(projectToSave));

  // 2. Also keep active project updated
  localStorage.setItem(LOCAL_STORAGE_ACTIVE_KEY, JSON.stringify(projectToSave));

  // 3. Update catalog in localStorage
  const currentCatalog = listSavedProjects();
  const existingIdx = currentCatalog.findIndex((p) => p.id === projectId);

  const meta: SavedProjectMeta = {
    id: projectId,
    title: finalTitle,
    lastModified: now,
    createdAt: existingIdx >= 0 ? currentCatalog[existingIdx].createdAt : now,
    duration: project.settings.duration || 30,
    width: project.settings.width || 1920,
    height: project.settings.height || 1080,
    fps: project.settings.fps || 30,
    clipCount: project.clips ? project.clips.length : 0,
    mediaCount: project.mediaLibrary ? project.mediaLibrary.length : 0,
  };

  let updatedCatalog: SavedProjectMeta[];
  if (existingIdx >= 0) {
    updatedCatalog = [...currentCatalog];
    updatedCatalog[existingIdx] = meta;
  } else {
    updatedCatalog = [meta, ...currentCatalog];
  }

  localStorage.setItem(LOCAL_STORAGE_CATALOG_KEY, JSON.stringify(updatedCatalog));
  return meta;
}

/**
 * Loads a named project by ID from localStorage
 */
export function loadSavedProject(id: string): ProjectData | null {
  try {
    const projectStorageKey = `video_editor_proj_${id}`;
    const raw = localStorage.getItem(projectStorageKey);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`Failed to load project ${id} from localStorage:`, err);
    return null;
  }
}

/**
 * Deletes a project from localStorage and updates the catalog
 */
export function deleteSavedProject(id: string): void {
  try {
    const projectStorageKey = `video_editor_proj_${id}`;
    localStorage.removeItem(projectStorageKey);

    const catalog = listSavedProjects();
    const filtered = catalog.filter((p) => p.id !== id);
    localStorage.setItem(LOCAL_STORAGE_CATALOG_KEY, JSON.stringify(filtered));
  } catch (err) {
    console.warn(`Failed to delete project ${id} from localStorage:`, err);
  }
}

/**
 * Exports a project as a downloadable JSON file
 */
export function exportProjectAsJSON(project: ProjectData): void {
  const jsonStr = JSON.stringify(project, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeName = (project.settings.title || 'project')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  a.download = `${safeName}.veproj`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Imports a project from a JSON string
 */
export function importProjectFromJSON(jsonStr: string): ProjectData {
  const parsed = JSON.parse(jsonStr);
  if (!parsed || !parsed.settings || !Array.isArray(parsed.tracks) || !Array.isArray(parsed.clips)) {
    throw new Error('Invalid project file format.');
  }
  return parsed as ProjectData;
}


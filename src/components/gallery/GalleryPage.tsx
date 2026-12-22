import React, { useEffect, useState, useRef } from 'react';
import {
  Play,
  Upload,
  Trash2,
  Loader2,
  AlertCircle,
  Film,
  ExternalLink,
  FolderOpen,
  Pencil,
  Check,
  X,
  Info,
} from 'lucide-react';
import { SiteHeader } from '../layout/SiteHeader';
import { ProjectInfoModal } from './ProjectInfoModal';
import { ProjectData, ProjectEdlJson, ServerProjectMeta } from '../../types';
import {
  apiListServerProjects,
  apiGetServerProject,
  apiUploadProjectJson,
  apiRenameServerProject,
  apiDeleteServerProject,
  parseEdlJsonToProjectData,
} from '../../services/edlJson';
import { formatDuration } from '../../utils/timeFormat';

interface GalleryPageProps {
  onNavigate: (path: string) => void;
  onOpenInEditor: (projectData: ProjectData) => void;
  isAuthenticated: boolean;
  onOpenLogin: () => void;
  onLogout: () => void;
}

export const GalleryPage: React.FC<GalleryPageProps> = ({
  onNavigate,
  onOpenInEditor,
  isAuthenticated,
  onOpenLogin,
  onLogout,
}) => {
  const [projects, setProjects] = useState<ServerProjectMeta[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState<string>('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [openingEditorId, setOpeningEditorId] = useState<string | null>(null);
  const [infoMeta, setInfoMeta] = useState<ServerProjectMeta | null>(null);
  const [infoEdl, setInfoEdl] = useState<ProjectEdlJson | null>(null);
  const [isInfoOpen, setIsInfoOpen] = useState<boolean>(false);
  const [isInfoLoading, setIsInfoLoading] = useState<boolean>(false);
  const [infoError, setInfoError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchProjects = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const list = await apiListServerProjects();
      setProjects(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load projects from server.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchProjects();
  }, []);

  const handleUploadFile = async (file: File) => {
    setIsUploading(true);
    setErrorMsg(null);
    try {
      const text = await file.text();
      const { meta } = await apiUploadProjectJson(text, file.name);
      setProjects((prev) => [meta, ...prev.filter((p) => p.id !== meta.id)]);
      // Immediately open the newly stored project in the player
      onNavigate(`/player/${meta.id}?autoplay=1`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload project JSON.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      setTimeout(() => {
        setConfirmDeleteId((curr) => (curr === id ? null : curr));
      }, 3500);
      return;
    }

    try {
      await apiDeleteServerProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete project.');
    }
  };

  const startEditing = (proj: ServerProjectMeta, e: React.MouseEvent) => {
    e.stopPropagation();
    setErrorMsg(null);
    setEditingId(proj.id);
    setEditingTitle(proj.title);
  };

  const cancelEditing = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setEditingId(null);
    setEditingTitle('');
  };

  const handleSaveRename = async (id: string, e?: React.MouseEvent | React.FormEvent) => {
    e?.stopPropagation();
    e?.preventDefault();
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setErrorMsg('Project name cannot be empty.');
      return;
    }

    setSavingId(id);
    setErrorMsg(null);
    try {
      const { meta } = await apiRenameServerProject(id, trimmed);
      setProjects((prev) => prev.map((p) => (p.id === id ? meta : p)));
      setEditingId(null);
      setEditingTitle('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to rename project.');
    } finally {
      setSavingId(null);
    }
  };

  const handleEditInEditor = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setOpeningEditorId(id);
    setErrorMsg(null);
    try {
      const { meta, edl } = await apiGetServerProject(id);
      const parsed = parseEdlJsonToProjectData(edl);
      parsed.projectData.settings.id = meta.id;
      parsed.projectData.settings.title = meta.title || parsed.projectData.settings.title;
      onOpenInEditor(parsed.projectData);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to open project in Video Editor.');
    } finally {
      setOpeningEditorId(null);
    }
  };

  const handleShowInfo = async (proj: ServerProjectMeta, e: React.MouseEvent) => {
    e.stopPropagation();
    setInfoMeta(proj);
    setInfoEdl(null);
    setInfoError(null);
    setIsInfoOpen(true);
    setIsInfoLoading(true);
    try {
      const { meta, edl } = await apiGetServerProject(proj.id);
      setInfoMeta(meta);
      setInfoEdl(edl);
    } catch (err) {
      setInfoError(err instanceof Error ? err.message : 'Failed to load project details from server.');
    } finally {
      setIsInfoLoading(false);
    }
  };

  const formatDate = (ms: number) => {
    try {
      return new Date(ms).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      <SiteHeader
        currentPath="/gallery"
        onNavigate={onNavigate}
        primaryActionLabel="Open Video Editor"
        primaryActionPath="/editor"
        isAuthenticated={isAuthenticated}
        onOpenLogin={onOpenLogin}
        onLogout={onLogout}
      />

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-6 py-10">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-8 border-b border-zinc-800/80 mb-8">
          <div>
            <h1 className="font-['Outfit'] text-3xl font-bold tracking-tight text-white">
              Project Gallery
            </h1>
            <p className="text-sm text-zinc-400 mt-1.5">
              Select any stored JSON edit list to open the Video Player, pull its source media streams, and start playback.
            </p>
          </div>

          {isAuthenticated && (
            <div className="flex items-center gap-3 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleUploadFile(file);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                {isUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{isUploading ? 'Uploading...' : 'Upload JSON to Gallery'}</span>
              </button>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="mb-6 p-4 rounded-xl bg-red-950/30 border border-red-800/50 text-red-200 text-xs flex items-start gap-3">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {isLoading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-7 h-7 text-blue-500 animate-spin" />
            <p className="text-sm text-zinc-400">Loading stored JSON projects from server...</p>
          </div>
        ) : projects.length === 0 ? (
          <div className="bg-[#121216] border border-zinc-800 rounded-xl p-12 text-center flex flex-col items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400">
              <FolderOpen className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-['Outfit'] text-lg font-semibold text-white">
                No JSON projects stored on the server yet
              </h2>
              <p className="text-sm text-zinc-400 mt-1 max-w-md mx-auto">
                {isAuthenticated
                  ? 'Export a project JSON from the Video Editor, then upload it in the Video Player or right here to save it to the gallery.'
                  : 'Check back later or log in to add and manage video projects.'}
              </p>
            </div>
            {isAuthenticated && (
              <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/player')}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Go to Video Player</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/editor')}
                  className="px-4 py-2 bg-[#1a1a20] hover:bg-[#23232b] text-zinc-200 text-xs font-medium rounded-lg border border-zinc-800 transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Open Video Editor</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {projects.map((proj) => {
              const isConfirming = confirmDeleteId === proj.id;
              return (
                <article
                  key={proj.id}
                  onClick={() => onNavigate(`/player/${proj.id}?autoplay=1`)}
                  className="bg-[#121216] border border-zinc-800 hover:border-zinc-600 rounded-xl overflow-hidden flex flex-col cursor-pointer transition-colors group"
                >
                  {/* Visual Preview Header */}
                  <div className="aspect-video bg-[#0d0d11] border-b border-zinc-800 flex flex-col justify-between relative overflow-hidden">
                    {proj.thumbnail &&
                      /^(?:data:image\/(?:jpeg|jpg|webp|png);base64,|https?:\/\/|\/)/i.test(
                        proj.thumbnail.trim()
                      ) && (
                        <>
                          <img
                            src={proj.thumbnail}
                            alt={proj.title}
                            className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            loading="lazy"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/55" />
                        </>
                      )}

                    <div className="relative z-10 flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-200 px-4 pt-3.5 drop-shadow">
                      <span>
                        {proj.width}×{proj.height}
                      </span>
                      <span>{proj.fps} FPS</span>
                    </div>

                    <div className="relative z-10 flex items-center justify-center my-auto">
                      <div className="w-12 h-12 rounded-full bg-blue-600/95 group-hover:bg-blue-500 text-white flex items-center justify-center shadow-lg transition-transform duration-150 group-hover:scale-105">
                        <Play className="w-5 h-5 ml-0.5" />
                      </div>
                    </div>

                    <div className="relative z-10 flex items-center justify-between text-[11px] text-zinc-200 font-mono tabular-nums px-4 pb-3.5 drop-shadow">
                      <span>{formatDuration(proj.duration)}</span>
                      <span>{proj.clipCount} edit decisions</span>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      {isAuthenticated && editingId === proj.id ? (
                        <form
                          onSubmit={(e) => void handleSaveRename(proj.id, e)}
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.stopPropagation();
                                cancelEditing();
                              }
                            }}
                            maxLength={120}
                            className="flex-1 min-w-0 bg-[#09090b] border border-blue-500 rounded-md px-2.5 py-1 text-sm font-semibold text-white outline-none"
                            aria-label="Edit project name"
                          />
                          <button
                            type="submit"
                            disabled={savingId === proj.id}
                            className="p-1.5 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white transition-colors cursor-pointer shrink-0"
                            title="Save project name"
                          >
                            {savingId === proj.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => cancelEditing(e)}
                            className="p-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 transition-colors cursor-pointer shrink-0"
                            title="Cancel editing"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="font-['Outfit'] text-base font-semibold text-white truncate">
                            {proj.title}
                          </h2>
                          {isAuthenticated && (
                            <button
                              type="button"
                              onClick={(e) => startEditing(proj, e)}
                              className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-md transition-colors cursor-pointer shrink-0"
                              title="Rename project"
                              aria-label={`Rename ${proj.title}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                      <div className="mt-1.5 text-xs text-zinc-400 flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] text-zinc-400 truncate max-w-[180px]">
                          {proj.filename}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDate(proj.uploadedAt)}</span>
                      </div>

                      {/* Source URLs summary */}
                      <div className="mt-3 pt-3 border-t border-zinc-800/80 text-xs text-zinc-400">
                        {proj.sourceUrls.length > 0 ? (
                          <div className="flex items-center gap-1.5 truncate">
                            <ExternalLink className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                            <span className="truncate">
                              {proj.sourceUrls.length} media URL
                              {proj.sourceUrls.length === 1 ? '' : 's'}
                              {' · '}
                              {proj.sourceUrls[0]}
                            </span>
                          </div>
                        ) : (
                          <span className="text-zinc-500">
                            {proj.sourceCount} project source{proj.sourceCount === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 pt-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigate(`/player/${proj.id}?autoplay=1`);
                          }}
                          className={`${
                            isAuthenticated ? '' : 'flex-1'
                          } py-2 px-3 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer`}
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Play</span>
                        </button>

                        {isAuthenticated ? (
                          <button
                            type="button"
                            disabled={openingEditorId === proj.id}
                            onClick={(e) => void handleEditInEditor(proj.id, e)}
                            className="flex-1 py-2 px-3 bg-[#1a1a20] hover:bg-[#24242d] disabled:opacity-60 text-zinc-100 text-xs font-semibold rounded-lg border border-zinc-800 hover:border-zinc-700 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {openingEditorId === proj.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                            ) : (
                              <Film className="w-3.5 h-3.5 text-blue-400" />
                            )}
                            <span>{openingEditorId === proj.id ? 'Opening...' : 'Edit in Video Editor'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => void handleShowInfo(proj, e)}
                            className="flex-1 py-2 px-3 bg-[#1a1a20] hover:bg-[#24242d] text-zinc-100 text-xs font-semibold rounded-lg border border-zinc-800 hover:border-zinc-700 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Info className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Show Info</span>
                          </button>
                        )}
                      </div>

                      {isAuthenticated && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => void handleShowInfo(proj, e)}
                            className="flex-1 py-2 px-3 bg-[#1a1a20] hover:bg-[#24242d] text-zinc-200 text-xs font-medium rounded-lg border border-zinc-800 hover:border-zinc-700 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Info className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Show Info</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => handleDelete(proj.id, e)}
                            className={`py-2 px-2.5 rounded-lg text-xs transition-colors inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                              isConfirming
                                ? 'bg-red-600 hover:bg-red-500 text-white font-semibold'
                                : 'text-zinc-400 hover:text-red-400 hover:bg-zinc-900 border border-zinc-800'
                            }`}
                            title={isConfirming ? 'Confirm delete from server' : 'Delete from server gallery'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {isConfirming && <span>Confirm</span>}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <ProjectInfoModal
        isOpen={isInfoOpen}
        meta={infoMeta}
        edl={infoEdl}
        isLoading={isInfoLoading}
        errorMsg={infoError}
        onClose={() => setIsInfoOpen(false)}
      />
    </div>
  );
};

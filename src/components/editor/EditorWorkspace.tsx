import React, { useState, useEffect, useCallback } from 'react';
import { useTimelineState } from '../../hooks/useTimelineState';
import { Header } from '../header/Header';
import { MediaLibrary } from '../media/MediaLibrary';
import { TextTemplates } from '../text/TextTemplates';
import { VideoPlayer } from '../player/VideoPlayer';
import { Timeline } from '../timeline/Timeline';
import { Inspector } from '../inspector/Inspector';
import { ExportModal } from '../export/ExportModal';
import { ShortcutsModal } from '../modals/ShortcutsModal';
import { ProjectManagerModal } from '../project/ProjectManagerModal';
import { Film, Type, CheckCircle2, LayoutGrid, CopyPlus, RefreshCw, X } from 'lucide-react';
import { MediaItem, AddClipOptions, ProjectData, ServerProjectMeta } from '../../types';
import { generateWaveformData } from '../../services/waveform';
import {
  downloadProjectEdlJson,
  apiListServerProjects,
  apiSaveProjectToGallery,
  apiOverwriteProjectInGallery,
} from '../../services/edlJson';
import { audioEngine } from '../../engine/AudioEngine';
import { mediaPool } from '../../engine/mediaPool';
import { formatDuration } from '../../utils/timeFormat';

interface EditorWorkspaceProps {
  onNavigate: (path: string) => void;
  onLogout?: () => void;
  pendingProjectToLoad?: ProjectData | null;
  onClearPendingProject?: () => void;
}

export const EditorWorkspace: React.FC<EditorWorkspaceProps> = ({
  onNavigate,
  onLogout,
  pendingProjectToLoad,
  onClearPendingProject,
}) => {
  const {
    settings,
    tracks,
    clips,
    mediaLibrary,
    currentTime,
    isPlaying,
    selectedClipId,
    selectedClip,
    zoom,
    isSnapping,
    isLoadingSamples,
    mediaMap,
    totalTimelineDuration,

    setCurrentTime,
    setIsPlaying,
    setSelectedClipId,
    setZoom,
    setIsSnapping,

    fitTimeline,
    addMediaItem,
    removeMediaItem,
    clearMediaLibrary,
    addClipToTimeline,
    addTextClip,
    splitClipAtPlayhead,
    trimClip,
    moveClip,
    deleteClip,
    duplicateClip,
    updateClipTransform,
    updateClipAudio,
    updateClipText,
    updateClipTransition,
    separateAudioTrack,
    toggleTrackMute,
    toggleTrackLock,
    setTrackVolume,
    addTrack,
    deleteTrack,
    updateProjectSettings,
    undo,
    redo,
    initializeDefaultProject,
    initializeBlankProject,
    saveCurrentProjectToStorage,
    loadProjectFromStorage,
    loadProjectData,
    deleteProjectFromStorage,
    getSavedProjects,
  } = useTimelineState(Boolean(pendingProjectToLoad));

  const [leftTab, setLeftTab] = useState<'media' | 'text'>('media');
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState<boolean>(false);
  const [isProjectManagerOpen, setIsProjectManagerOpen] = useState<boolean>(false);
  const [isSavingToGallery, setIsSavingToGallery] = useState<boolean>(false);
  const [gallerySaveConflict, setGallerySaveConflict] = useState<ServerProjectMeta | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastGalleryId, setToastGalleryId] = useState<string | null>(null);

  // Stop audio & media elements cleanly when navigating away from editor
  useEffect(() => {
    return () => {
      audioEngine.stopAll();
      mediaPool.pauseAll();
    };
  }, []);

  // Load an external EDL project pushed from Gallery or Player
  useEffect(() => {
    if (pendingProjectToLoad) {
      loadProjectData(pendingProjectToLoad).then(() => {
        onClearPendingProject?.();
        setToastMessage(`Loaded "${pendingProjectToLoad.settings.title}" into Editor`);
        setTimeout(() => setToastMessage(null), 3500);
      });
    }
  }, [pendingProjectToLoad, loadProjectData, onClearPendingProject]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      if (!prev && currentTime >= totalTimelineDuration - 0.05) {
        setCurrentTime(0);
      }
      return !prev;
    });
  }, [setIsPlaying, currentTime, totalTimelineDuration, setCurrentTime]);

  // Quick save to Local Storage
  const handleQuickSave = useCallback(() => {
    const meta = saveCurrentProjectToStorage();
    setToastMessage(`Project "${meta.title}" saved to Local Storage`);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  }, [saveCurrentProjectToStorage]);

  // Export Project as EDL JSON (edit decisions & source URLs only, zero embedded media)
  const handleExportJson = useCallback(() => {
    const edl = downloadProjectEdlJson({
      settings,
      tracks,
      clips,
      mediaLibrary,
    });
    const urlCount = edl.sources.filter((s) => Boolean(s.sourceUrl)).length;
    setToastGalleryId(null);
    setToastMessage(
      `Exported JSON (${edl.editDecisions.length} edit decisions, ${urlCount} source URL${urlCount === 1 ? '' : 's'}, no media)`
    );
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  }, [settings, tracks, clips, mediaLibrary]);

  const executeSaveAsNewToGallery = useCallback(async () => {
    setIsSavingToGallery(true);
    setGallerySaveConflict(null);
    setToastGalleryId(null);
    try {
      const { meta } = await apiSaveProjectToGallery({
        settings,
        tracks,
        clips,
        mediaLibrary,
      });
      updateProjectSettings({ id: meta.id, title: meta.title });
      setToastGalleryId(meta.id);
      setToastMessage(`Saved "${meta.title}" to Gallery`);
      setTimeout(() => {
        setToastMessage(null);
        setToastGalleryId(null);
      }, 5000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save project to Gallery';
      setToastMessage(msg);
      setTimeout(() => {
        setToastMessage(null);
      }, 4000);
    } finally {
      setIsSavingToGallery(false);
    }
  }, [settings, tracks, clips, mediaLibrary, updateProjectSettings]);

  const executeOverwriteGalleryProject = useCallback(
    async (targetId: string) => {
      setIsSavingToGallery(true);
      setGallerySaveConflict(null);
      setToastGalleryId(null);
      try {
        const { meta } = await apiOverwriteProjectInGallery(targetId, {
          settings: { ...settings, id: targetId },
          tracks,
          clips,
          mediaLibrary,
        });
        updateProjectSettings({ id: meta.id, title: meta.title });
        setToastGalleryId(meta.id);
        setToastMessage(`Overwrote "${meta.title}" in Gallery`);
        setTimeout(() => {
          setToastMessage(null);
          setToastGalleryId(null);
        }, 5000);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to overwrite project in Gallery';
        setToastMessage(msg);
        setTimeout(() => {
          setToastMessage(null);
        }, 4000);
      } finally {
        setIsSavingToGallery(false);
      }
    },
    [settings, tracks, clips, mediaLibrary, updateProjectSettings]
  );

  // Save Project JSON directly to Gallery — prompt Overwrite vs Save as New if it already exists
  const handleSaveToGallery = useCallback(async () => {
    setIsSavingToGallery(true);
    setToastGalleryId(null);
    try {
      const existingProjects = await apiListServerProjects();
      const normalizedTitle = (settings.title || '').trim().toLowerCase();
      const matched =
        existingProjects.find((p) => p.id === settings.id) ||
        (normalizedTitle
          ? existingProjects.find((p) => p.title.trim().toLowerCase() === normalizedTitle)
          : undefined);

      if (matched) {
        setGallerySaveConflict(matched);
        setIsSavingToGallery(false);
        return;
      }

      await executeSaveAsNewToGallery();
    } catch {
      await executeSaveAsNewToGallery();
    }
  }, [settings.id, settings.title, executeSaveAsNewToGallery]);

  // Wrapper for adding clips with toast feedback and timeline fitting
  const handleAddClipToTimeline = useCallback(
    (
      media: MediaItem,
      trackId?: string,
      targetStartTime?: number,
      options?: AddClipOptions
    ) => {
      addClipToTimeline(media, trackId, targetStartTime, options);
      if (options?.appendToEnd) {
        setToastMessage(`Added "${media.name}" to end of timeline & fitted view`);
        setTimeout(() => {
          setToastMessage(null);
        }, 3500);
      }
    },
    [addClipToTimeline]
  );

  // Global Drag & Drop: allow dropping video files anywhere in workspace
  useEffect(() => {
    const handleDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
      }
    };

    const handleDrop = async (e: DragEvent) => {
      const target = e.target as HTMLElement;
      if (target?.closest('#media-upload-dropzone') || target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') {
        return;
      }

      const files = e.dataTransfer?.files;
      if (!files || files.length === 0) return;

      const videoFiles: File[] = [];
      for (let i = 0; i < files.length; i++) {
        if (files[i].type.startsWith('video/')) {
          videoFiles.push(files[i]);
        }
      }

      if (videoFiles.length > 0) {
        e.preventDefault();
        for (let i = 0; i < videoFiles.length; i++) {
          const file = videoFiles[i];
          const url = URL.createObjectURL(file);
          let duration = 5;
          let width: number | undefined;
          let height: number | undefined;

          const tempVid = document.createElement('video');
          tempVid.src = url;
          await new Promise((resolve) => {
            tempVid.onloadedmetadata = () => {
              duration = tempVid.duration || 5;
              width = tempVid.videoWidth;
              height = tempVid.videoHeight;
              resolve(null);
            };
            tempVid.onerror = () => resolve(null);
            setTimeout(() => resolve(null), 3000);
          });

          let waveformData: number[] | undefined;
          try {
            waveformData = await generateWaveformData(file, 100);
          } catch {
            // Ignore if audio extraction from video blob is unsupported
          }

          const newMedia: MediaItem = {
            id: `media_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            name: file.name,
            type: 'video',
            url,
            duration,
            width,
            height,
            fileSize: file.size,
            source: 'upload',
            waveformData,
            createdAt: Date.now(),
          };

          addMediaItem(newMedia, file);
          handleAddClipToTimeline(newMedia, undefined, undefined, {
            appendToEnd: true,
            fitTimeline: i === videoFiles.length - 1,
          });
        }
      }
    };

    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('drop', handleDrop);
    return () => {
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('drop', handleDrop);
    };
  }, [addMediaItem, handleAddClipToTimeline]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isExportOpen || isShortcutsOpen || isProjectManagerOpen || Boolean(gallerySaveConflict)) {
        return;
      }
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        handleQuickSave();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'o' || e.key === 'O')) {
        e.preventDefault();
        setIsProjectManagerOpen(true);
      } else if (e.key === 's' || e.key === 'S') {
        if (!e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          splitClipAtPlayhead();
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteClip();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        duplicateClip();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        redo();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const frame = 1 / (settings.fps || 30);
        setCurrentTime(Math.max(0, currentTime - frame));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const frame = 1 / (settings.fps || 30);
        setCurrentTime(Math.min(totalTimelineDuration, currentTime + frame));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setCurrentTime(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setCurrentTime(totalTimelineDuration);
      } else if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        setCurrentTime(Math.max(0, currentTime - 0.5));
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        setIsPlaying(false);
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        setCurrentTime(Math.min(totalTimelineDuration, currentTime + 0.5));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isPlaying,
    currentTime,
    totalTimelineDuration,
    settings.fps,
    setIsPlaying,
    setCurrentTime,
    splitClipAtPlayhead,
    deleteClip,
    duplicateClip,
    undo,
    redo,
    handleTogglePlay,
    handleQuickSave,
    isExportOpen,
    isShortcutsOpen,
    isProjectManagerOpen,
    gallerySaveConflict,
  ]);

  return (
    <div id="video-editor-root" className="flex flex-col h-screen w-screen bg-[#121212] text-gray-200 overflow-hidden select-none font-sans">
      {/* 1. Header Bar */}
      <Header
        settings={settings}
        onUpdateSettings={updateProjectSettings}
        onUndo={undo}
        onRedo={redo}
        onOpenExport={() => {
          setIsPlaying(false);
          setIsExportOpen(true);
        }}
        onExportJson={handleExportJson}
        onSaveToGallery={handleSaveToGallery}
        isSavingToGallery={isSavingToGallery}
        onOpenShortcuts={() => setIsShortcutsOpen(true)}
        onResetDemo={initializeDefaultProject}
        onLoadBlankProject={() => initializeBlankProject(false)}
        onOpenProjectManager={() => setIsProjectManagerOpen(true)}
        onQuickSave={handleQuickSave}
        onNavigate={(path) => {
          setIsPlaying(false);
          audioEngine.stopAll();
          mediaPool.pauseAll();
          onNavigate(path);
        }}
        onLogout={
          onLogout
            ? () => {
                setIsPlaying(false);
                audioEngine.stopAll();
                mediaPool.pauseAll();
                onLogout();
              }
            : undefined
        }
        isLoadingSamples={isLoadingSamples}
      />

      {/* 2. Middle Main Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <div className="w-12 bg-[#181818] border-r border-[#2a2a2a] flex flex-col items-center py-3 gap-2 shrink-0 z-20">
          <button
            onClick={() => setLeftTab('media')}
            className={`p-2.5 rounded-lg transition-colors ${
              leftTab === 'media'
                ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40 shadow-sm'
                : 'text-gray-400 hover:text-gray-200 hover:bg-[#252525]'
            }`}
            title="Media Assets Library"
          >
            <Film className="w-4 h-4" />
          </button>

          <button
            onClick={() => setLeftTab('text')}
            className={`p-2.5 rounded-lg transition-colors ${
              leftTab === 'text'
                ? 'bg-amber-600/20 text-amber-300 border border-amber-500/40 shadow-sm'
                : 'text-gray-400 hover:text-gray-200 hover:bg-[#252525]'
            }`}
            title="Text & Titles Generator"
          >
            <Type className="w-4 h-4" />
          </button>
        </div>

        <div className="w-72 shrink-0 h-full overflow-hidden border-r border-[#2a2a2a] bg-[#181818]">
          {leftTab === 'media' ? (
            <MediaLibrary
              mediaList={mediaLibrary}
              onAddMedia={addMediaItem}
              onAddClipToTimeline={handleAddClipToTimeline}
              onRemoveMedia={removeMediaItem}
              onClearLibrary={clearMediaLibrary}
            />
          ) : (
            <TextTemplates onAddTextClip={addTextClip} />
          )}
        </div>

        <div className="flex-1 flex flex-col min-w-0 h-full bg-[#121212]">
          <VideoPlayer
            settings={settings}
            tracks={tracks}
            clips={clips}
            mediaMap={mediaMap}
            currentTime={currentTime}
            isPlaying={isPlaying}
            selectedClipId={selectedClipId}
            totalDuration={totalTimelineDuration}
            onTimeUpdate={setCurrentTime}
            onTogglePlay={handleTogglePlay}
            onPause={() => setIsPlaying(false)}
            onUpdateClipTransform={(clipId, partial) => updateClipTransform(clipId, partial)}
          />
        </div>

        <Inspector
          selectedClip={selectedClip}
          settings={settings}
          tracks={tracks}
          onUpdateTransform={updateClipTransform}
          onUpdateAudio={updateClipAudio}
          onUpdateText={updateClipText}
          onUpdateTransition={updateClipTransition}
          onUpdateSettings={updateProjectSettings}
          onSeparateAudio={separateAudioTrack}
          onMoveClip={moveClip}
        />
      </div>

      {/* 3. Bottom Multi-Track Timeline */}
      <Timeline
        tracks={tracks}
        clips={clips}
        mediaMap={mediaMap}
        currentTime={currentTime}
        selectedClipId={selectedClipId}
        zoom={zoom}
        isSnapping={isSnapping}
        totalDuration={totalTimelineDuration}
        onTimeUpdate={setCurrentTime}
        onSelectClip={setSelectedClipId}
        onSplitClip={splitClipAtPlayhead}
        onDeleteClip={deleteClip}
        onDuplicateClip={duplicateClip}
        onTrimClip={trimClip}
        onMoveClip={moveClip}
        onToggleTrackMute={toggleTrackMute}
        onToggleTrackLock={toggleTrackLock}
        onSetTrackVolume={setTrackVolume}
        onSetZoom={setZoom}
        onSetSnapping={setIsSnapping}
        onSeparateAudio={separateAudioTrack}
        onAddTrack={addTrack}
        onDeleteTrack={deleteTrack}
        isPlaying={isPlaying}
        onPausePlayback={() => setIsPlaying(false)}
        onZoomToFit={fitTimeline}
      />

      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        settings={settings}
        tracks={tracks}
        clips={clips}
        mediaMap={mediaMap}
        onUpdateSettings={updateProjectSettings}
      />

      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      <ProjectManagerModal
        isOpen={isProjectManagerOpen}
        onClose={() => setIsProjectManagerOpen(false)}
        settings={settings}
        tracks={tracks}
        clips={clips}
        mediaLibrary={mediaLibrary}
        onSaveCurrentProject={saveCurrentProjectToStorage}
        onLoadProject={loadProjectFromStorage}
        onLoadProjectData={loadProjectData}
        onDeleteProject={deleteProjectFromStorage}
        getSavedProjects={getSavedProjects}
      />

      {gallerySaveConflict && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setGallerySaveConflict(null)}
        >
          <div
            className="w-full max-w-md bg-[#16161b] border border-zinc-800 rounded-xl shadow-2xl p-6 flex flex-col gap-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <LayoutGrid className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-['Outfit'] text-base font-semibold text-white">
                    Project Already Exists in Gallery
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {gallerySaveConflict.title} · {formatDuration(gallerySaveConflict.duration)} ·{' '}
                    {gallerySaveConflict.clipCount} clips
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGallerySaveConflict(null)}
                className="p-1 text-zinc-400 hover:text-white rounded-md hover:bg-zinc-800 transition-colors cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-zinc-300 leading-relaxed">
              A project matching <span className="font-semibold text-white">“{gallerySaveConflict.title}”</span> is already saved in your Gallery. Would you like to overwrite that entry or save this version as a new Gallery project?
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setGallerySaveConflict(null)}
                className="px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-save-gallery-new"
                onClick={() => void executeSaveAsNewToGallery()}
                className="px-4 py-2 text-xs font-semibold text-zinc-100 bg-[#22222a] hover:bg-[#2c2c36] border border-zinc-700 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <CopyPlus className="w-3.5 h-3.5 text-blue-400" />
                <span>Save as New</span>
              </button>
              <button
                type="button"
                id="btn-save-gallery-overwrite"
                onClick={() => void executeOverwriteGalleryProject(gallerySaveConflict.id)}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Overwrite Existing</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div
          id="toast-notification"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 bg-[#1e293b] border border-[#3b82f6]/40 text-blue-200 px-4 py-2.5 rounded-lg shadow-2xl animate-in fade-in slide-in-from-bottom-3 duration-200 text-xs font-medium"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
          {toastGalleryId && (
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                audioEngine.stopAll();
                mediaPool.pauseAll();
                onNavigate('/gallery');
              }}
              className="ml-1 text-xs font-semibold text-white underline hover:text-blue-300 cursor-pointer shrink-0"
            >
              Open Gallery
            </button>
          )}
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Upload,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  AlertCircle,
  Loader2,
  LayoutGrid,
  Film,
  ExternalLink,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { SiteHeader } from '../layout/SiteHeader';
import {
  MediaItem,
  ProjectData,
  ProjectEdlJson,
  ServerProjectMeta,
} from '../../types';
import {
  apiGetServerProject,
  apiListServerProjects,
  apiUploadProjectJson,
  parseEdlJsonToProjectData,
} from '../../services/edlJson';
import { compositor } from '../../engine/Compositor';
import { mediaPool } from '../../engine/mediaPool';
import { audioEngine } from '../../engine/AudioEngine';
import { formatTimecode, formatDuration } from '../../utils/timeFormat';

interface EdlPlayerPageProps {
  projectId?: string;
  autoPlayOnLoad?: boolean;
  onNavigate: (path: string) => void;
  onOpenInEditor: (projectData: ProjectData) => void;
}

type SourcePullStatus = 'loading' | 'ready' | 'error' | 'procedural' | 'missing-url';

export const EdlPlayerPage: React.FC<EdlPlayerPageProps> = ({
  projectId,
  autoPlayOnLoad = false,
  onNavigate,
  onOpenInEditor,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [serverMeta, setServerMeta] = useState<ServerProjectMeta | null>(null);
  const [edl, setEdl] = useState<ProjectEdlJson | null>(null);
  const [projectData, setProjectData] = useState<ProjectData | null>(null);
  const [mediaMap, setMediaMap] = useState<Map<string, MediaItem>>(new Map());
  const [sourceStatuses, setSourceStatuses] = useState<Record<string, SourcePullStatus>>({});
  const [missingSourceNames, setMissingSourceNames] = useState<string[]>([]);
  const [recentProjects, setRecentProjects] = useState<ServerProjectMeta[]>([]);

  const [isLoadingProject, setIsLoadingProject] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadSuccessMsg, setUploadSuccessMsg] = useState<string | null>(null);

  // Playback state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(1);
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const currentTimeRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const projectDataRef = useRef<ProjectData | null>(null);
  const mediaMapRef = useRef<Map<string, MediaItem>>(new Map());
  const isLoopingRef = useRef<boolean>(false);

  currentTimeRef.current = currentTime;
  isPlayingRef.current = isPlaying;
  projectDataRef.current = projectData;
  mediaMapRef.current = mediaMap;
  isLoopingRef.current = isLooping;

  const totalDuration = projectData
    ? Math.max(
        0.1,
        projectData.clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0) ||
          projectData.settings.duration ||
          10
      )
    : 0;

  // Cleanup audio & video elements when leaving Player
  useEffect(() => {
    return () => {
      audioEngine.stopAll();
      mediaPool.pauseAll();
    };
  }, []);

  // Fetch stored projects list for quick selection when no ID is selected
  useEffect(() => {
    apiListServerProjects()
      .then((list) => setRecentProjects(list))
      .catch(() => {});
  }, [projectId]);

  // Pull remote media streams from the JSON's source URLs
  const pullMediaSources = useCallback(async (data: ProjectData, shouldAutoPlay: boolean) => {
    audioEngine.stopAll();
    mediaPool.pauseAll();

    const map = new Map<string, MediaItem>();
    const initialStatuses: Record<string, SourcePullStatus> = {};

    data.mediaLibrary.forEach((m) => {
      map.set(m.id, m);
      if (m.proceduralType) {
        initialStatuses[m.id] = 'procedural';
      } else if (!m.url) {
        initialStatuses[m.id] = 'missing-url';
      } else {
        initialStatuses[m.id] = 'loading';
      }
    });

    setMediaMap(map);
    mediaMapRef.current = map;
    setSourceStatuses(initialStatuses);

    const setStatus = (id: string, status: SourcePullStatus) => {
      setSourceStatuses((prev) => ({ ...prev, [id]: status }));
    };

    const pullPromises = data.mediaLibrary.map(async (media) => {
      if (media.proceduralType || !media.url) return;

      if (media.type === 'video') {
        const video = mediaPool.getVideoElement(media);
        audioEngine.getAudioBuffer(media).catch(() => {});
        await new Promise<void>((resolve) => {
          if (video.readyState >= 2 && video.videoWidth > 0) {
            setStatus(media.id, 'ready');
            resolve();
            return;
          }
          let settled = false;
          const finish = (status: SourcePullStatus) => {
            if (settled) return;
            settled = true;
            video.removeEventListener('loadeddata', onReady);
            video.removeEventListener('canplay', onReady);
            video.removeEventListener('error', onErr);
            setStatus(media.id, status);
            resolve();
          };
          const onReady = () => finish('ready');
          const onErr = () => finish('error');
          video.addEventListener('loadeddata', onReady);
          video.addEventListener('canplay', onReady);
          video.addEventListener('error', onErr);
          setTimeout(() => finish(video.readyState >= 2 ? 'ready' : 'error'), 8000);
        });
      } else if (media.type === 'audio') {
        try {
          const buf = await audioEngine.getAudioBuffer(media);
          setStatus(media.id, buf ? 'ready' : 'error');
        } catch {
          setStatus(media.id, 'error');
        }
      } else if (media.type === 'image') {
        const img = mediaPool.getImageElement(media);
        await new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) {
            setStatus(media.id, 'ready');
            resolve();
            return;
          }
          let settled = false;
          const finish = (status: SourcePullStatus) => {
            if (settled) return;
            settled = true;
            setStatus(media.id, status);
            resolve();
          };
          img.addEventListener('load', () => finish('ready'), { once: true });
          img.addEventListener('error', () => finish('error'), { once: true });
          setTimeout(() => finish(img.complete && img.naturalWidth > 0 ? 'ready' : 'error'), 6000);
        });
      }
    });

    await Promise.allSettled(pullPromises);

    if (shouldAutoPlay) {
      setCurrentTime(0);
      currentTimeRef.current = 0;
      setIsPlaying(true);
    }
  }, []);

  // Load project from server when projectId changes
  useEffect(() => {
    if (!projectId) {
      return;
    }

    let cancelled = false;
    setIsLoadingProject(true);
    setErrorMsg(null);
    setIsPlaying(false);
    setCurrentTime(0);

    apiGetServerProject(projectId)
      .then(async ({ meta, edl: loadedEdl }) => {
        if (cancelled) return;
        const parsed = parseEdlJsonToProjectData(loadedEdl);
        setServerMeta(meta);
        setEdl(parsed.edl);
        setProjectData(parsed.projectData);
        setMissingSourceNames(parsed.missingSourceNames);
        setIsLoadingProject(false);
        await pullMediaSources(parsed.projectData, autoPlayOnLoad);
      })
      .catch((err) => {
        if (cancelled) return;
        setIsLoadingProject(false);
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load project JSON from server.');
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, autoPlayOnLoad, pullMediaSources]);

  // Handle JSON file upload -> validate & store on server -> pull media & play
  const handleJsonFileUpload = async (file: File) => {
    setIsUploading(true);
    setErrorMsg(null);
    setUploadSuccessMsg(null);
    setIsPlaying(false);

    try {
      const text = await file.text();
      const { meta, edl: storedEdl } = await apiUploadProjectJson(text, file.name);
      const parsed = parseEdlJsonToProjectData(storedEdl);

      setServerMeta(meta);
      setEdl(parsed.edl);
      setProjectData(parsed.projectData);
      setMissingSourceNames(parsed.missingSourceNames);
      setUploadSuccessMsg(`Saved "${meta.filename}" to server and pulled source media.`);

      setRecentProjects((prev) => [meta, ...prev.filter((p) => p.id !== meta.id)]);
      // Update URL cleanly to reflect the stored server project ID
      if (window.location.pathname !== `/player/${meta.id}`) {
        window.history.replaceState({}, '', `/player/${meta.id}`);
      }

      await pullMediaSources(parsed.projectData, true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to upload project JSON.');
    } finally {
      setIsUploading(false);
    }
  };

  // Render static frame helper when paused / seeking
  const renderStaticFrame = useCallback((time: number) => {
    const data = projectDataRef.current;
    if (!canvasRef.current || !data) return;

    const activeVideoClips = data.clips.filter(
      (c) => c.type === 'video' && time >= c.startTime && time < c.startTime + c.duration
    );
    activeVideoClips.forEach((clip) => {
      if (clip.mediaId) {
        const media = mediaMapRef.current.get(clip.mediaId);
        if (media && !media.proceduralType && media.url) {
          const mediaTime = Math.max(0, clip.sourceStart + (time - clip.startTime));
          mediaPool.syncVideoPlayback(media, mediaTime, false);
        }
      }
    });

    compositor.render({
      canvas: canvasRef.current,
      settings: data.settings,
      tracks: data.tracks,
      clips: data.clips,
      mediaMap: mediaMapRef.current,
      currentTime: time,
      drawGizmo: false,
      showSafeAreas: false,
    });
  }, []);

  // Re-render static canvas whenever media elements finish buffering or seeking
  useEffect(() => {
    const unsubscribe = mediaPool.subscribeFrame(() => {
      if (!isPlayingRef.current && projectDataRef.current) {
        renderStaticFrame(currentTimeRef.current);
      }
    });
    return unsubscribe;
  }, [renderStaticFrame]);

  // Render static frame whenever paused and currentTime / projectData changes
  useEffect(() => {
    if (!isPlaying && projectData) {
      renderStaticFrame(currentTime);
      audioEngine.syncAudioPlayback(currentTime, false, projectData.clips, projectData.tracks, mediaMap);
    }
  }, [isPlaying, currentTime, projectData, mediaMap, renderStaticFrame]);

  // Master volume sync
  useEffect(() => {
    audioEngine.setMasterVolume(isMuted ? 0 : volume);
  }, [isMuted, volume]);

  // Main real-time playback loop
  useEffect(() => {
    const data = projectDataRef.current;
    if (!isPlaying || !data) {
      audioEngine.stopAll();
      mediaPool.pauseAll();
      return;
    }

    let animId: number;
    let startPerfTime = performance.now();
    let startLocalTime = currentTimeRef.current;
    const duration = Math.max(
      0.1,
      data.clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0) ||
        data.settings.duration ||
        10
    );

    if (startLocalTime >= duration - 0.05) {
      startLocalTime = 0;
      currentTimeRef.current = 0;
      setCurrentTime(0);
    }

    let lastReactSyncPerf = performance.now();

    audioEngine.startPlayback(startLocalTime, data.clips, data.tracks, mediaMapRef.current);

    const loop = (now: number) => {
      const currentData = projectDataRef.current;
      if (!currentData) return;

      if (Math.abs(currentTimeRef.current - (startLocalTime + (now - startPerfTime) / 1000)) > 0.08) {
        startPerfTime = now;
        startLocalTime = currentTimeRef.current;
        audioEngine.startPlayback(startLocalTime, currentData.clips, currentData.tracks, mediaMapRef.current);
      }

      const elapsedSec = (now - startPerfTime) / 1000;
      let localTime = startLocalTime + elapsedSec;

      if (localTime >= duration) {
        if (isLoopingRef.current) {
          startPerfTime = now;
          startLocalTime = 0;
          localTime = 0;
          currentTimeRef.current = 0;
          setCurrentTime(0);
          audioEngine.startPlayback(0, currentData.clips, currentData.tracks, mediaMapRef.current);
        } else {
          localTime = duration;
          currentTimeRef.current = localTime;
          setCurrentTime(localTime);
          audioEngine.stopAll();
          mediaPool.pauseAll();
          setIsPlaying(false);
          return;
        }
      }

      currentTimeRef.current = localTime;
      if (now - lastReactSyncPerf >= 33) {
        setCurrentTime(localTime);
        lastReactSyncPerf = now;
      }

      // Pre-cue upcoming video clips
      currentData.clips
        .filter((c) => c.type === 'video' && c.startTime > localTime && c.startTime <= localTime + 0.8)
        .forEach((clip) => {
          if (clip.mediaId) {
            const media = mediaMapRef.current.get(clip.mediaId);
            if (media && !media.proceduralType && media.url) {
              void mediaPool.preCueMedia(media, clip.sourceStart);
            }
          }
        });

      // Sync active video clips
      const activeVideoClips = currentData.clips.filter(
        (c) => c.type === 'video' && localTime >= c.startTime && localTime < c.startTime + c.duration
      );
      activeVideoClips.forEach((clip) => {
        if (clip.mediaId) {
          const media = mediaMapRef.current.get(clip.mediaId);
          if (media && !media.proceduralType && media.url) {
            const mediaTime = Math.max(0, clip.sourceStart + (localTime - clip.startTime));
            mediaPool.syncVideoPlayback(media, mediaTime, true);
          }
        }
      });

      // Pause inactive video elements
      const activeMediaIds = new Set(activeVideoClips.map((c) => c.mediaId).filter(Boolean));
      const inactiveMediaIds = new Set<string>();
      currentData.clips.forEach((c) => {
        if (c.type === 'video' && c.mediaId && !activeMediaIds.has(c.mediaId)) {
          inactiveMediaIds.add(c.mediaId);
        }
      });
      inactiveMediaIds.forEach((id) => {
        const media = mediaMapRef.current.get(id);
        if (media && !media.proceduralType && media.url) {
          const vid = mediaPool.getVideoElement(media);
          if (!vid.paused) vid.pause();
        }
      });

      if (canvasRef.current) {
        compositor.render({
          canvas: canvasRef.current,
          settings: currentData.settings,
          tracks: currentData.tracks,
          clips: currentData.clips,
          mediaMap: mediaMapRef.current,
          currentTime: localTime,
          drawGizmo: false,
          showSafeAreas: false,
        });
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      audioEngine.stopAll();
      mediaPool.pauseAll();
    };
  }, [isPlaying, projectData]);

  const handleTogglePlay = () => {
    if (!projectData) return;
    audioEngine.getAudioContext().resume().catch(() => {});
    if (!isPlaying && currentTime >= totalDuration - 0.05) {
      setCurrentTime(0);
    }
    setIsPlaying((prev) => !prev);
  };

  const handleToggleFullscreen = () => {
    if (!stageContainerRef.current) return;
    if (!document.fullscreenElement) {
      stageContainerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const statusLabel = (status?: SourcePullStatus) => {
    switch (status) {
      case 'ready':
        return { text: 'Stream ready', color: 'text-emerald-400' };
      case 'procedural':
        return { text: 'Procedural graphic', color: 'text-blue-400' };
      case 'loading':
        return { text: 'Pulling media...', color: 'text-zinc-300' };
      case 'missing-url':
        return { text: 'No source URL', color: 'text-amber-400' };
      case 'error':
        return { text: 'Stream unavailable', color: 'text-red-400' };
      default:
        return { text: 'Pending', color: 'text-zinc-500' };
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      <SiteHeader
        currentPath={projectId ? `/player/${projectId}` : '/player'}
        onNavigate={onNavigate}
        primaryActionLabel="Open Gallery"
        primaryActionPath="/gallery"
      />

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 py-8 flex flex-col gap-6">
        {/* Top Upload / Project Header Strip */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-zinc-800/80">
          <div>
            <h1 className="font-['Outfit'] text-2xl font-bold tracking-tight text-white">
              {projectData ? projectData.settings.title : 'JSON Video Player'}
            </h1>
            {projectData && serverMeta ? (
              <div className="text-xs text-zinc-400 mt-1 flex flex-wrap items-center gap-2">
                <span className="font-mono">{serverMeta.filename}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {projectData.settings.width}×{projectData.settings.height}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{projectData.settings.fps} FPS</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatDuration(totalDuration)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{projectData.clips.length} edit decisions</span>
              </div>
            ) : (
              <p className="text-sm text-zinc-400 mt-1">
                Upload an exported project JSON file to store it on the server, pull source media URLs, and play the timeline.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleJsonFileUpload(file);
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              id="btn-upload-player-json"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              {isUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>{isUploading ? 'Storing on Server...' : 'Upload JSON File'}</span>
            </button>

            {projectData && (
              <button
                type="button"
                onClick={() => onOpenInEditor(projectData)}
                className="px-4 py-2 bg-[#141418] hover:bg-[#1d1d24] text-zinc-200 text-xs font-medium rounded-lg border border-zinc-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Film className="w-3.5 h-3.5 text-zinc-400" />
                <span>Open in Editor</span>
              </button>
            )}
          </div>
        </div>

        {/* Status / Feedback Banners */}
        {errorMsg && (
          <div className="p-4 rounded-xl bg-red-950/30 border border-red-800/50 text-red-200 text-xs flex items-start gap-3">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {uploadSuccessMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-950/25 border border-emerald-800/40 text-emerald-200 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{uploadSuccessMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/gallery')}
              className="text-xs font-semibold text-emerald-300 hover:text-white underline whitespace-nowrap cursor-pointer"
            >
              View in Gallery
            </button>
          </div>
        )}

        {missingSourceNames.length > 0 && (
          <div className="p-3.5 rounded-xl bg-amber-950/25 border border-amber-800/40 text-amber-200 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              The following clip sources had local uploads without external URLs and were omitted from the JSON: {missingSourceNames.join(', ')}.
            </span>
          </div>
        )}

        {/* Loading State */}
        {isLoadingProject && (
          <div className="py-24 flex flex-col items-center justify-center gap-3 bg-[#121216] border border-zinc-800 rounded-xl">
            <Loader2 className="w-7 h-7 text-blue-500 animate-spin" />
            <p className="text-sm text-zinc-300">Loading project JSON from server and pulling media...</p>
          </div>
        )}

        {/* Empty / Initial Upload Dropzone */}
        {!isLoadingProject && !projectData && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) {
                  void handleJsonFileUpload(file);
                }
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`lg:col-span-8 border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-colors flex flex-col items-center justify-center gap-4 min-h-[340px] ${
                isDragging
                  ? 'border-blue-500 bg-blue-500/10'
                  : 'border-zinc-800 hover:border-zinc-600 bg-[#121216]'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-blue-400">
                <Upload className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-['Outfit'] text-lg font-semibold text-white">
                  Drop an exported project JSON file here
                </h2>
                <p className="text-sm text-zinc-400 mt-1 max-w-md mx-auto">
                  The file is uploaded and stored on the server, added to the Gallery, and streamed directly from its source URLs.
                </p>
              </div>
              <button
                type="button"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Choose .json File
              </button>
            </div>

            <div className="lg:col-span-4 bg-[#121216] border border-zinc-800 rounded-xl p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h3 className="font-['Outfit'] text-sm font-semibold text-white">
                  Stored in Server Gallery
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('/gallery')}
                  className="text-xs text-blue-400 hover:text-blue-300 cursor-pointer"
                >
                  Open Gallery
                </button>
              </div>

              {recentProjects.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  No JSON projects uploaded to the server yet. Export one from the Video Editor or upload a file here.
                </div>
              ) : (
                <div className="divide-y divide-zinc-800/80">
                  {recentProjects.slice(0, 6).map((proj) => (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => onNavigate(`/player/${proj.id}?autoplay=1`)}
                      className="w-full py-3 text-left flex items-center justify-between gap-3 hover:bg-zinc-900/60 px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100 truncate">{proj.title}</p>
                        <p className="text-[11px] text-zinc-500 mt-0.5 font-mono tabular-nums">
                          {formatDuration(proj.duration)} · {proj.clipCount} clips
                        </p>
                      </div>
                      <Play className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Active Player Stage + Edit Decisions / Source URLs Sidebar */}
        {!isLoadingProject && projectData && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Video Compositor Viewport & Controls */}
            <div className="lg:col-span-8 flex flex-col gap-3">
              <div
                ref={stageContainerRef}
                className="bg-black border border-zinc-800 rounded-xl overflow-hidden flex flex-col"
              >
                <div className="w-full bg-black flex items-center justify-center p-2 sm:p-4 min-h-[280px] max-h-[62vh]">
                  <div
                    className="relative max-w-full max-h-[56vh] bg-black flex items-center justify-center"
                    style={{
                      aspectRatio: `${projectData.settings.width} / ${projectData.settings.height}`,
                    }}
                  >
                    <canvas
                      ref={canvasRef}
                      width={projectData.settings.width}
                      height={projectData.settings.height}
                      onClick={handleTogglePlay}
                      className="w-full h-full object-contain cursor-pointer"
                    />
                  </div>
                </div>

                {/* Scrubber Bar */}
                <div
                  onMouseDown={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const p = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    setCurrentTime(p * totalDuration);

                    const onMove = (ev: MouseEvent) => {
                      const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
                      setCurrentTime(ratio * totalDuration);
                    };
                    const onUp = () => {
                      window.removeEventListener('mousemove', onMove);
                      window.removeEventListener('mouseup', onUp);
                    };
                    window.addEventListener('mousemove', onMove);
                    window.addEventListener('mouseup', onUp);
                  }}
                  className="h-2 bg-zinc-900 hover:h-2.5 transition-all cursor-pointer relative border-t border-zinc-800"
                  title="Seek timeline"
                >
                  <div
                    className="h-full bg-blue-500"
                    style={{ width: `${(currentTime / Math.max(0.01, totalDuration)) * 100}%` }}
                  />
                </div>

                {/* Transport Controls */}
                <div className="h-14 px-4 bg-[#121216] border-t border-zinc-800 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      id="btn-edl-player-toggle"
                      onClick={handleTogglePlay}
                      className="w-9 h-9 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                      title={isPlaying ? 'Pause' : 'Play'}
                    >
                      {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsLooping((v) => !v)}
                      className={`p-2 rounded-lg text-xs transition-colors cursor-pointer ${
                        isLooping
                          ? 'bg-blue-600/20 text-blue-400'
                          : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
                      }`}
                      title="Loop playback"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>

                    <div className="font-mono tabular-nums text-xs text-zinc-300">
                      <span className="text-white font-semibold">
                        {formatTimecode(currentTime, projectData.settings.fps)}
                      </span>
                      <span className="text-zinc-600 mx-1.5">/</span>
                      <span className="text-zinc-400">
                        {formatTimecode(totalDuration, projectData.settings.fps)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsMuted((m) => !m)}
                      className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
                      title={isMuted ? 'Unmute' : 'Mute'}
                    >
                      {isMuted || volume === 0 ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={isMuted ? 0 : volume}
                      onChange={(e) => {
                        setVolume(parseFloat(e.target.value));
                        if (isMuted) setIsMuted(false);
                      }}
                      className="w-20 h-1 bg-zinc-800 accent-blue-500 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={handleToggleFullscreen}
                      className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-md transition-colors cursor-pointer"
                      title="Toggle fullscreen"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="w-4 h-4" />
                      ) : (
                        <Maximize2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Source URLs & Edit Decisions Inspector */}
            <div className="lg:col-span-4 flex flex-col gap-5">
              {/* Pulled Source URLs */}
              <div className="bg-[#121216] border border-zinc-800 rounded-xl p-5">
                <h2 className="font-['Outfit'] text-sm font-semibold text-white mb-1">
                  Source URLs ({edl?.sources.length || 0})
                </h2>
                <p className="text-xs text-zinc-500 mb-4">
                  Media pulled directly from source URLs referenced in the JSON.
                </p>

                {!edl || edl.sources.length === 0 ? (
                  <p className="text-xs text-zinc-500">No external sources in this project.</p>
                ) : (
                  <div className="divide-y divide-zinc-800/80 max-h-60 overflow-y-auto pr-1">
                    {edl.sources.map((src) => {
                      const st = statusLabel(sourceStatuses[src.id]);
                      return (
                        <div key={src.id} className="py-2.5 first:pt-0 last:pb-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-zinc-200 truncate">
                              {src.name}
                            </span>
                            <span className={`text-[11px] font-medium shrink-0 ${st.color}`}>
                              {st.text}
                            </span>
                          </div>
                          {src.sourceUrl ? (
                            <a
                              href={src.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 text-[11px] text-zinc-500 hover:text-blue-400 flex items-center gap-1 truncate"
                            >
                              <span className="truncate">{src.sourceUrl}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ) : (
                            <p className="mt-1 text-[11px] text-zinc-500">
                              {src.proceduralType
                                ? `Generated motion (${src.proceduralType})`
                                : 'Local-only asset (no remote URL)'}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Edit Decisions List */}
              <div className="bg-[#121216] border border-zinc-800 rounded-xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-['Outfit'] text-sm font-semibold text-white">
                    Edit Decisions ({edl?.editDecisions.length || 0})
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('/gallery')}
                    className="text-xs text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Gallery</span>
                  </button>
                </div>

                <div className="divide-y divide-zinc-800/80 max-h-72 overflow-y-auto pr-1">
                  {edl?.editDecisions.map((decision) => {
                    const isActive =
                      currentTime >= decision.timelineStart &&
                      currentTime < decision.timelineStart + decision.duration;
                    return (
                      <button
                        key={decision.id}
                        type="button"
                        onClick={() => setCurrentTime(decision.timelineStart)}
                        className={`w-full py-2.5 px-2 -mx-2 rounded-lg text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          isActive ? 'bg-blue-600/15' : 'hover:bg-zinc-900/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <p
                            className={`text-xs font-medium truncate ${
                              isActive ? 'text-blue-300' : 'text-zinc-200'
                            }`}
                          >
                            {decision.name}
                          </p>
                          <p className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1.5 font-mono tabular-nums">
                            <span className="capitalize">{decision.type}</span>
                            <span aria-hidden="true">·</span>
                            <span>in {decision.sourceStart.toFixed(1)}s</span>
                            <span aria-hidden="true">·</span>
                            <span>len {decision.duration.toFixed(1)}s</span>
                          </p>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0 flex items-center gap-1">
                          <Clock className="w-3 h-3 text-zinc-500" />
                          {decision.timelineStart.toFixed(1)}s
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

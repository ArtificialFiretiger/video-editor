import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  SkipBack,
  SkipForward,
  ChevronLeft,
  ChevronRight,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Layers,
  ZoomIn,
  ZoomOut,
  Crosshair,
  ShieldAlert,
} from 'lucide-react';
import {
  ProjectSettings,
  TimelineClip,
  TimelineTrack,
  MediaItem,
} from '../../types';
import { compositor } from '../../engine/Compositor';
import { mediaPool } from '../../engine/mediaPool';
import { audioEngine } from '../../engine/AudioEngine';
import { formatTimecode } from '../../utils/timeFormat';

interface VideoPlayerProps {
  settings: ProjectSettings;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  mediaMap: Map<string, MediaItem>;
  currentTime: number;
  isPlaying: boolean;
  selectedClipId: string | null;
  totalDuration: number;
  onTimeUpdate: (time: number) => void;
  onTogglePlay: () => void;
  onPause?: () => void;
  onUpdateClipTransform?: (clipId: string, partial: { x?: number; y?: number; scale?: number }) => void;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  settings,
  tracks,
  clips,
  mediaMap,
  currentTime,
  isPlaying,
  selectedClipId,
  totalDuration,
  onTimeUpdate,
  onTogglePlay,
  onPause,
  onUpdateClipTransform,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isMuted, setIsMuted] = useState(false);
  const [masterVolume, setMasterVolume] = useState(1);
  const [showSafeAreas, setShowSafeAreas] = useState(false);
  const [showGizmo, setShowGizmo] = useState(true);
  const [isLooping, setIsLooping] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Store refs to eliminate unnecessary effect restarts and stutter
  const currentTimeRef = useRef<number>(currentTime);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const clipsRef = useRef<TimelineClip[]>(clips);
  const tracksRef = useRef<TimelineTrack[]>(tracks);
  const mediaMapRef = useRef<Map<string, MediaItem>>(mediaMap);
  const settingsRef = useRef<ProjectSettings>(settings);
  const selectedClipIdRef = useRef<string | null>(selectedClipId);
  const showGizmoRef = useRef<boolean>(showGizmo);
  const showSafeAreasRef = useRef<boolean>(showSafeAreas);
  const isLoopingRef = useRef<boolean>(isLooping);
  const totalDurationRef = useRef<number>(totalDuration);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  onTimeUpdateRef.current = onTimeUpdate;
  const onTogglePlayRef = useRef(onTogglePlay);
  onTogglePlayRef.current = onTogglePlay;
  const onPauseRef = useRef(onPause);
  onPauseRef.current = onPause;

  // Keep refs in sync
  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    clipsRef.current = clips;
    tracksRef.current = tracks;
    mediaMapRef.current = mediaMap;
    settingsRef.current = settings;
    selectedClipIdRef.current = selectedClipId;
    showGizmoRef.current = showGizmo;
    showSafeAreasRef.current = showSafeAreas;
    isLoopingRef.current = isLooping;
    totalDurationRef.current = totalDuration;
  }, [clips, tracks, mediaMap, settings, selectedClipId, showGizmo, showSafeAreas, isLooping, totalDuration]);

  // On-canvas interactive dragging state
  const isDraggingCanvasRef = useRef(false);
  const dragStartPos = useRef<{ mouseX: number; mouseY: number; startX: number; startY: number } | null>(null);

  // Step 1 frame (e.g. 1/30s)
  const stepFrame = useCallback(
    (direction: 1 | -1) => {
      const frameDuration = 1 / (settings.fps || 30);
      const newTime = Math.max(0, Math.min(totalDuration, currentTime + direction * frameDuration));
      onTimeUpdate(newTime);
    },
    [currentTime, totalDuration, settings.fps, onTimeUpdate]
  );

  // Static render pass helper (when paused or scrubbing)
  const renderCurrentStaticFrame = useCallback((time: number) => {
    if (!canvasRef.current || mediaPool.getIsExporting()) return;

    // Sync video frames for active clips
    const activeVideoClips = clipsRef.current.filter(
      (c) => c.type === 'video' && time >= c.startTime && time < c.startTime + c.duration
    );

    activeVideoClips.forEach((clip) => {
      if (clip.mediaId) {
        const media = mediaMapRef.current.get(clip.mediaId);
        if (media) {
          const mediaTime = Math.max(0, clip.sourceStart + (time - clip.startTime));
          mediaPool.syncVideoPlayback(media, mediaTime, false);
        }
      }
    });

    compositor.render({
      canvas: canvasRef.current,
      settings: settingsRef.current,
      tracks: tracksRef.current,
      clips: clipsRef.current,
      mediaMap: mediaMapRef.current,
      currentTime: time,
      selectedClipId: selectedClipIdRef.current,
      drawGizmo: showGizmoRef.current,
      showSafeAreas: showSafeAreasRef.current,
    });
  }, []);

  // Subscribe to MediaPool frame readiness events
  useEffect(() => {
    const unsubscribe = mediaPool.subscribeFrame(() => {
      if (!isPlayingRef.current && !mediaPool.getIsExporting()) {
        renderCurrentStaticFrame(currentTimeRef.current);
      }
    });
    return unsubscribe;
  }, [renderCurrentStaticFrame]);

  // When paused, render frame whenever currentTime, clips, or settings change
  useEffect(() => {
    if (!isPlaying && !mediaPool.getIsExporting()) {
      renderCurrentStaticFrame(currentTime);
      audioEngine.syncAudioPlayback(currentTime, false, clips, tracks, mediaMap);
    }
  }, [isPlaying, currentTime, clips, tracks, mediaMap, settings, selectedClipId, showGizmo, showSafeAreas, renderCurrentStaticFrame]);

  // Main high-performance playback loop (only active when isPlaying is true)
  useEffect(() => {
    if (!isPlaying) {
      if (!mediaPool.getIsExporting()) {
        audioEngine.stopAll();
        mediaPool.pauseAll();
      }
      return;
    }
    if (mediaPool.getIsExporting()) {
      return;
    }

    let animId: number;
    let startPerfTime = performance.now();
    let startLocalTime = currentTimeRef.current;
    if (startLocalTime >= totalDurationRef.current - 0.05) {
      startLocalTime = 0;
      currentTimeRef.current = 0;
      onTimeUpdateRef.current(0);
    }
    let lastTimeUpdateSent = performance.now();

    // Initial audio playback start with sample-accurate Web Audio clock
    audioEngine.startPlayback(
      startLocalTime,
      clipsRef.current,
      tracksRef.current,
      mediaMapRef.current
    );

    const playLoop = (now: number) => {
      // If external playhead seek occurred during playback, resynchronize playback clock
      if (Math.abs(currentTimeRef.current - (startLocalTime + (now - startPerfTime) / 1000)) > 0.08) {
        startPerfTime = now;
        startLocalTime = currentTimeRef.current;
        audioEngine.startPlayback(
          startLocalTime,
          clipsRef.current,
          tracksRef.current,
          mediaMapRef.current
        );
      }

      const elapsedSec = (now - startPerfTime) / 1000;
      let localTime = startLocalTime + elapsedSec;

      if (localTime >= totalDurationRef.current) {
        if (isLoopingRef.current) {
          startPerfTime = now;
          startLocalTime = 0;
          localTime = 0;
          currentTimeRef.current = 0;
          onTimeUpdateRef.current(0);
          audioEngine.startPlayback(0, clipsRef.current, tracksRef.current, mediaMapRef.current);
        } else {
          localTime = totalDurationRef.current;
          currentTimeRef.current = localTime;
          onTimeUpdateRef.current(localTime);
          audioEngine.stopAll();
          mediaPool.pauseAll();
          if (onPauseRef.current) {
            onPauseRef.current();
          } else {
            onTogglePlayRef.current();
          }
          return;
        }
      }

      currentTimeRef.current = localTime;

      // Throttle React state updates (~30fps updates to React state)
      if (now - lastTimeUpdateSent >= 33) {
        onTimeUpdateRef.current(localTime);
        lastTimeUpdateSent = now;
      }

      // Look-ahead: pre-cue any video clips starting in the next 0.8 second
      const upcomingVideoClips = clipsRef.current.filter(
        (c) => c.type === 'video' && c.startTime > localTime && c.startTime <= localTime + 0.8
      );
      upcomingVideoClips.forEach((clip) => {
        if (clip.mediaId) {
          const media = mediaMapRef.current.get(clip.mediaId);
          if (media) {
            mediaPool.preCueMedia(media, clip.sourceStart);
          }
        }
      });

      // Sync active videos in MediaPool
      const activeVideoClips = clipsRef.current.filter(
        (c) => c.type === 'video' && localTime >= c.startTime && localTime < c.startTime + c.duration
      );

      activeVideoClips.forEach((clip) => {
        if (clip.mediaId) {
          const media = mediaMapRef.current.get(clip.mediaId);
          if (media) {
            const mediaTime = Math.max(0, clip.sourceStart + (localTime - clip.startTime));
            mediaPool.syncVideoPlayback(media, mediaTime, true);
          }
        }
      });

      // Pause non-active video media elements
      const activeMediaIds = new Set(activeVideoClips.map((c) => c.mediaId).filter(Boolean));
      const inactiveMediaIds = new Set<string>();
      clipsRef.current.forEach((c) => {
        if (c.type === 'video' && c.mediaId && !activeMediaIds.has(c.mediaId)) {
          inactiveMediaIds.add(c.mediaId);
        }
      });
      inactiveMediaIds.forEach((mediaId) => {
        const media = mediaMapRef.current.get(mediaId);
        if (media && !media.proceduralType && media.source !== 'sample') {
          const video = mediaPool.getVideoElement(media);
          if (!video.paused) video.pause();
        }
      });

      // Render canvas frame
      if (canvasRef.current) {
        compositor.render({
          canvas: canvasRef.current,
          settings: settingsRef.current,
          tracks: tracksRef.current,
          clips: clipsRef.current,
          mediaMap: mediaMapRef.current,
          currentTime: localTime,
          selectedClipId: selectedClipIdRef.current,
          drawGizmo: false,
          showSafeAreas: showSafeAreasRef.current,
        });
      }

      animId = requestAnimationFrame(playLoop);
    };

    animId = requestAnimationFrame(playLoop);

    return () => {
      cancelAnimationFrame(animId);
      audioEngine.stopAll();
      mediaPool.pauseAll();
    };
  }, [isPlaying]);

  // Handle master volume changes
  useEffect(() => {
    audioEngine.setMasterVolume(isMuted ? 0 : masterVolume);
  }, [isMuted, masterVolume]);

  // Canvas Mouse Dragging to move selected clip on screen
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!selectedClipId || isPlaying || !canvasRef.current) return;
    const selectedClip = clips.find((c) => c.id === selectedClipId);
    if (!selectedClip) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = settings.width / rect.width;
    const scaleY = settings.height / rect.height;

    const mouseCanvasX = (e.clientX - rect.left) * scaleX;
    const mouseCanvasY = (e.clientY - rect.top) * scaleY;

    isDraggingCanvasRef.current = true;
    dragStartPos.current = {
      mouseX: mouseCanvasX,
      mouseY: mouseCanvasY,
      startX: selectedClip.transform.x || 0,
      startY: selectedClip.transform.y || 0,
    };
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDraggingCanvasRef.current || !dragStartPos.current || !selectedClipId || !canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const scaleX = settings.width / rect.width;
    const scaleY = settings.height / rect.height;

    const currentCanvasX = (e.clientX - rect.left) * scaleX;
    const currentCanvasY = (e.clientY - rect.top) * scaleY;

    const deltaX = currentCanvasX - dragStartPos.current.mouseX;
    const deltaY = currentCanvasY - dragStartPos.current.mouseY;

    if (onUpdateClipTransform) {
      onUpdateClipTransform(selectedClipId, {
        x: Math.round(dragStartPos.current.startX + deltaX),
        y: Math.round(dragStartPos.current.startY + deltaY),
      });
    }
  };

  const handleCanvasMouseUp = () => {
    isDraggingCanvasRef.current = false;
    dragStartPos.current = null;
  };

  // Toggle Fullscreen
  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  return (
    <div
      ref={containerRef}
      id="video-player-container"
      className="flex-1 flex flex-col bg-[#121212] select-none overflow-hidden relative border-b border-[#2a2a2a]"
    >
      {/* Canvas Viewport Stage */}
      <div className="flex-1 flex items-center justify-center p-4 relative min-h-0 overflow-hidden">
        {/* Canvas container with aspect ratio containment */}
        <div
          className="relative max-w-full max-h-full flex items-center justify-center shadow-2xl shadow-black/90 rounded-lg overflow-hidden border border-[#2a2a2a] bg-black"
          style={{
            aspectRatio: `${settings.width} / ${settings.height}`,
          }}
        >
          <canvas
            ref={canvasRef}
            id="video-compositor-canvas"
            width={settings.width}
            height={settings.height}
            className="w-full h-full object-contain cursor-crosshair"
            onMouseDown={handleCanvasMouseDown}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
            onMouseLeave={handleCanvasMouseUp}
          />
        </div>

        {/* Viewport Overlay Tool Badges (Top Left & Top Right) */}
        <div className="absolute top-6 left-6 flex items-center gap-2 pointer-events-auto">
          <div className="bg-[#181818]/90 backdrop-blur border border-[#2a2a2a] rounded-md px-2.5 py-1 text-[11px] text-gray-300 font-mono flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>
              {settings.width}×{settings.height} @ {settings.fps}FPS
            </span>
          </div>

          <button
            onClick={() => setShowSafeAreas(!showSafeAreas)}
            className={`p-1.5 rounded-md border text-xs flex items-center gap-1.5 transition-colors ${
              showSafeAreas
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                : 'bg-[#181818]/90 border-[#2a2a2a] text-gray-400 hover:text-gray-200'
            }`}
            title="Toggle Safe Area Guides (Action Safe / TikTok Overlays)"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span className="text-[10px]">Safe Guides</span>
          </button>
        </div>
      </div>

      {/* Mini Scrubber Progress Bar for direct seeking under preview */}
      <div
        id="video-player-scrubber"
        onMouseDown={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const p = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          onTimeUpdate(p * totalDuration);

          const handleMove = (ev: MouseEvent) => {
            const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
            onTimeUpdate(ratio * totalDuration);
          };
          const handleUp = () => {
            window.removeEventListener('mousemove', handleMove);
            window.removeEventListener('mouseup', handleUp);
          };
          window.addEventListener('mousemove', handleMove);
          window.addEventListener('mouseup', handleUp);
        }}
        className="h-1.5 hover:h-2.5 bg-[#181818] hover:bg-[#252525] relative cursor-pointer transition-all border-t border-[#222222] group/scrubber select-none"
        title="Click or drag to seek playhead"
      >
        <div
          style={{ width: `${(currentTime / Math.max(0.01, totalDuration)) * 100}%` }}
          className="h-full bg-rose-500 relative transition-[width] duration-75"
        >
          <div className="w-2.5 h-2.5 bg-white rounded-full absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 shadow-md opacity-0 group-hover/scrubber:opacity-100 transition-opacity"></div>
        </div>
      </div>

      {/* Playback Controls Toolbar */}
      <div className="h-12 bg-[#181818] border-t border-[#2a2a2a] px-4 flex items-center justify-between shrink-0">
        {/* Left: Timecode and Frame Stepper */}
        <div className="flex items-center gap-2">
          {/* Timecode display */}
          <div className="font-mono text-xs bg-[#222222] border border-[#2a2a2a] px-3 py-1 rounded-md text-blue-400 font-semibold tracking-wider">
            {formatTimecode(currentTime, settings.fps)}
          </div>
          <span className="text-gray-500 text-xs font-mono">/</span>
          <div className="font-mono text-xs text-gray-400">
            {formatTimecode(totalDuration, settings.fps)}
          </div>

          {/* Jump to start */}
          <button
            onClick={() => onTimeUpdate(0)}
            className="p-1.5 hover:bg-[#282828] text-gray-400 hover:text-white rounded transition-colors ml-2"
            title="Jump to Start (Home)"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          {/* Frame Step Back */}
          <button
            onClick={() => stepFrame(-1)}
            className="p-1.5 hover:bg-[#282828] text-gray-400 hover:text-white rounded transition-colors"
            title="Previous Frame (Left Arrow)"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {/* Frame Step Forward */}
          <button
            onClick={() => stepFrame(1)}
            className="p-1.5 hover:bg-[#282828] text-gray-400 hover:text-white rounded transition-colors"
            title="Next Frame (Right Arrow)"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Center: Play / Pause Big Button */}
        <div className="flex items-center gap-2">
          <button
            id="btn-play-pause"
            onClick={() => {
              if (!isPlaying && currentTime >= totalDuration - 0.05) {
                onTimeUpdate(0);
              }
              onTogglePlay();
            }}
            className="w-10 h-10 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shadow-lg shadow-blue-950/50 hover:scale-105 active:scale-95 transition-all"
            title="Play / Pause (Space)"
          >
            {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
          </button>

          <button
            onClick={() => setIsLooping(!isLooping)}
            className={`p-2 rounded-md transition-colors ${
              isLooping
                ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40'
                : 'text-gray-400 hover:text-white hover:bg-[#282828]'
            }`}
            title="Loop Playback"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* Right: Audio Volume, Gizmo toggle & Fullscreen */}
        <div className="flex items-center gap-3">
          {/* Volume control */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsMuted(!isMuted)}
              className="text-gray-400 hover:text-white transition-colors"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || masterVolume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : masterVolume}
              onChange={(e) => {
                setMasterVolume(parseFloat(e.target.value));
                if (isMuted) setIsMuted(false);
              }}
              className="w-16 h-1 bg-[#2a2a2a] accent-blue-500 cursor-pointer"
              title={`Master Volume: ${Math.round((isMuted ? 0 : masterVolume) * 100)}%`}
            />
          </div>

          {/* Canvas Gizmo Toggle */}
          <button
            onClick={() => setShowGizmo(!showGizmo)}
            className={`p-1.5 rounded-md border text-xs transition-colors ${
              showGizmo
                ? 'bg-blue-600/20 border-blue-500/40 text-blue-300'
                : 'bg-[#222222] border-[#2a2a2a] text-gray-400 hover:text-gray-200'
            }`}
            title="Toggle Canvas On-Screen Transform Gizmo"
          >
            <Crosshair className="w-4 h-4" />
          </button>

          {/* Fullscreen */}
          <button
            onClick={toggleFullscreen}
            className="p-1.5 hover:bg-[#282828] text-gray-400 hover:text-white rounded transition-colors"
            title="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};

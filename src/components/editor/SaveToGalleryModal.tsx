import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  X,
  LayoutGrid,
  Loader2,
  CopyPlus,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  AlertCircle,
  Camera,
} from 'lucide-react';
import {
  MediaItem,
  ProjectSettings,
  ServerProjectMeta,
  TimelineClip,
  TimelineTrack,
} from '../../types';
import { compositor } from '../../engine/Compositor';
import { mediaPool } from '../../engine/mediaPool';
import { formatTimecode, formatDuration } from '../../utils/timeFormat';

interface SaveToGalleryModalProps {
  isOpen: boolean;
  isCheckingConflict: boolean;
  isSaving: boolean;
  conflictProject: ServerProjectMeta | null;
  settings: ProjectSettings;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  mediaMap: Map<string, MediaItem>;
  totalDuration: number;
  initialTime: number;
  onClose: () => void;
  onSaveAsNew: (payload: { thumbnail: string | null; thumbnailTime: number }) => void;
  onOverwrite: (
    targetId: string,
    payload: { thumbnail: string | null; thumbnailTime: number }
  ) => void;
}

const THUMB_MAX_WIDTH = 640;
const THUMB_JPEG_QUALITY = 0.78;

export const SaveToGalleryModal: React.FC<SaveToGalleryModalProps> = ({
  isOpen,
  isCheckingConflict,
  isSaving,
  conflictProject,
  settings,
  tracks,
  clips,
  mediaMap,
  totalDuration,
  initialTime,
  onClose,
  onSaveAsNew,
  onOverwrite,
}) => {
  const safeDuration = Math.max(0.1, totalDuration || settings.duration || 10);
  const fps = Math.max(1, settings.fps || 30);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedTime, setSelectedTime] = useState<number>(0);
  const [captureWarning, setCaptureWarning] = useState<string | null>(null);
  const [isSeekingFrame, setIsSeekingFrame] = useState<boolean>(false);

  const selectedTimeRef = useRef<number>(selectedTime);
  selectedTimeRef.current = selectedTime;

  // Reset selected thumbnail frame when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const clamped = Math.max(0, Math.min(safeDuration, initialTime || 0));
    setSelectedTime(clamped);
    setCaptureWarning(null);
  }, [isOpen, initialTime, safeDuration]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  const drawFrameAt = useCallback(
    (time: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      compositor.render({
        canvas,
        settings,
        tracks,
        clips,
        mediaMap,
        currentTime: time,
        drawGizmo: false,
        showSafeAreas: false,
      });
    },
    [settings, tracks, clips, mediaMap]
  );

  // Seek active video clips to the chosen thumbnail time and render once decoded
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    const activeVideoClips = clips.filter(
      (c) => c.type === 'video' && selectedTime >= c.startTime && selectedTime < c.startTime + c.duration
    );

    const activeVideos: HTMLVideoElement[] = [];

    activeVideoClips.forEach((clip) => {
      if (!clip.mediaId) return;
      const media = mediaMap.get(clip.mediaId);
      if (!media || media.proceduralType || !media.url) return;
      const mediaTime = Math.max(0, clip.sourceStart + (selectedTime - clip.startTime));
      const vid = mediaPool.getVideoElement(media);
      activeVideos.push(vid);
      mediaPool.syncVideoPlayback(media, mediaTime, false);
    });

    // Draw immediately with whatever cached/ready frame is available
    drawFrameAt(selectedTime);

    const needsSeek = activeVideos.some((v) => v.seeking || v.readyState < 2);
    if (needsSeek) {
      setIsSeekingFrame(true);
    }

    const unsubscribe = mediaPool.subscribeFrame(() => {
      if (cancelled) return;
      drawFrameAt(selectedTimeRef.current);
      const stillSeeking = activeVideos.some((v) => v.seeking);
      if (!stillSeeking) {
        setIsSeekingFrame(false);
      }
    });

    const fallbackTimer = setTimeout(() => {
      if (cancelled) return;
      drawFrameAt(selectedTimeRef.current);
      setIsSeekingFrame(false);
    }, 800);

    return () => {
      cancelled = true;
      clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, [isOpen, selectedTime, clips, mediaMap, drawFrameAt]);

  const captureThumbnailDataUrl = useCallback((): string | null => {
    const srcCanvas = canvasRef.current;
    if (!srcCanvas) return null;

    // Ensure latest frame is painted before capturing
    drawFrameAt(selectedTimeRef.current);

    try {
      const srcW = srcCanvas.width || settings.width || 1280;
      const srcH = srcCanvas.height || settings.height || 720;
      const scale = Math.min(1, THUMB_MAX_WIDTH / Math.max(1, srcW));
      const outW = Math.max(1, Math.round(srcW * scale));
      const outH = Math.max(1, Math.round(srcH * scale));

      const outCanvas = document.createElement('canvas');
      outCanvas.width = outW;
      outCanvas.height = outH;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = settings.backgroundColor || '#000000';
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(srcCanvas, 0, 0, outW, outH);

      const dataUrl = outCanvas.toDataURL('image/jpeg', THUMB_JPEG_QUALITY);
      if (dataUrl.length > 340_000) {
        return outCanvas.toDataURL('image/jpeg', 0.6);
      }
      return dataUrl;
    } catch {
      setCaptureWarning(
        'Thumbnail could not be captured due to cross-origin media restrictions. Saving project without updating thumbnail.'
      );
      return null;
    }
  }, [drawFrameAt, settings.width, settings.height, settings.backgroundColor]);

  const stepTime = (deltaSeconds: number) => {
    setCaptureWarning(null);
    setSelectedTime((prev) => Math.max(0, Math.min(safeDuration, prev + deltaSeconds)));
  };

  if (!isOpen) return null;

  const handleTriggerSaveAsNew = () => {
    const thumb = captureThumbnailDataUrl();
    onSaveAsNew({ thumbnail: thumb, thumbnailTime: selectedTime });
  };

  const handleTriggerOverwrite = () => {
    if (!conflictProject) return;
    const thumb = captureThumbnailDataUrl();
    onOverwrite(conflictProject.id, { thumbnail: thumb, thumbnailTime: selectedTime });
  };

  const frameStep = 1 / fps;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => !isSaving && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-gallery-modal-title"
    >
      <div
        className="w-full max-w-2xl bg-[#121216] border border-zinc-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <LayoutGrid className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="save-gallery-modal-title"
                className="font-['Outfit'] text-lg font-bold tracking-tight text-white truncate"
              >
                Save to Gallery
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5 truncate">
                {settings.title} · {formatDuration(safeDuration)} · {clips.length} clips
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-md transition-colors cursor-pointer shrink-0 disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5">
          {/* Thumbnail Frame Preview */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-blue-400" />
                Choose Thumbnail Frame
              </span>
              <span className="text-xs font-mono tabular-nums text-zinc-300">
                {formatTimecode(selectedTime, fps)}
                <span className="text-zinc-500"> / {formatTimecode(safeDuration, fps)}</span>
              </span>
            </div>

            <div className="relative w-full bg-black border border-zinc-800 rounded-lg overflow-hidden flex items-center justify-center aspect-video">
              <canvas
                ref={canvasRef}
                width={settings.width || 1280}
                height={settings.height || 720}
                className="max-w-full max-h-full w-full h-full object-contain"
              />
              {isSeekingFrame && (
                <div className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-black/75 border border-zinc-700 text-[11px] text-zinc-200 inline-flex items-center gap-1.5">
                  <Loader2 className="w-3 h-3 animate-spin text-blue-400" />
                  <span>Loading frame...</span>
                </div>
              )}
            </div>

            {/* Scrubber & Step Controls */}
            <div className="flex flex-col gap-2.5">
              <input
                type="range"
                id="thumbnail-frame-slider"
                min={0}
                max={safeDuration}
                step={Math.max(0.01, Math.round(frameStep * 1000) / 1000)}
                value={selectedTime}
                onChange={(e) => {
                  setCaptureWarning(null);
                  setSelectedTime(parseFloat(e.target.value));
                }}
                className="w-full h-1.5 bg-zinc-800 rounded-lg accent-blue-500 cursor-pointer"
                aria-label="Thumbnail frame time"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stepTime(-1)}
                    className="px-2.5 py-1 text-[11px] font-mono text-zinc-300 hover:text-white bg-[#1a1a20] hover:bg-[#24242d] border border-zinc-800 rounded-md transition-colors cursor-pointer"
                  >
                    -1s
                  </button>
                  <button
                    type="button"
                    onClick={() => stepTime(-frameStep)}
                    className="px-2 py-1 text-[11px] text-zinc-300 hover:text-white bg-[#1a1a20] hover:bg-[#24242d] border border-zinc-800 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer"
                    title="Previous frame"
                  >
                    <ChevronLeft className="w-3 h-3" />
                    <span>1f</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => stepTime(frameStep)}
                    className="px-2 py-1 text-[11px] text-zinc-300 hover:text-white bg-[#1a1a20] hover:bg-[#24242d] border border-zinc-800 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer"
                    title="Next frame"
                  >
                    <span>1f</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepTime(1)}
                    className="px-2.5 py-1 text-[11px] font-mono text-zinc-300 hover:text-white bg-[#1a1a20] hover:bg-[#24242d] border border-zinc-800 rounded-md transition-colors cursor-pointer"
                  >
                    +1s
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCaptureWarning(null);
                    setSelectedTime(Math.max(0, Math.min(safeDuration, initialTime || 0)));
                  }}
                  className="px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:text-white bg-[#1a1a20] hover:bg-[#24242d] border border-zinc-800 rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Crosshair className="w-3 h-3 text-blue-400" />
                  <span>Use Playhead</span>
                </button>
              </div>
            </div>
          </div>

          {captureWarning && (
            <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-800/40 text-amber-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{captureWarning}</span>
            </div>
          )}

          {/* Conflict Notice */}
          {!isCheckingConflict && conflictProject && (
            <div className="p-3.5 rounded-lg bg-[#16161c] border border-zinc-700/80 text-xs text-zinc-300 leading-relaxed">
              A project matching{' '}
              <span className="font-semibold text-white">“{conflictProject.title}”</span> already
              exists in your Gallery ({formatDuration(conflictProject.duration)} ·{' '}
              {conflictProject.clipCount} clips). Choose whether to overwrite it or save as a new
              Gallery entry.
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-zinc-800 bg-[#0d0d11] flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>

          {isCheckingConflict ? (
            <button
              type="button"
              disabled
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600/60 rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Checking Gallery...</span>
            </button>
          ) : conflictProject ? (
            <>
              <button
                type="button"
                id="btn-save-gallery-new"
                disabled={isSaving}
                onClick={handleTriggerSaveAsNew}
                className="px-4 py-2 text-xs font-semibold text-zinc-100 bg-[#22222a] hover:bg-[#2c2c36] border border-zinc-700 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <CopyPlus className="w-3.5 h-3.5 text-blue-400" />
                <span>Save as New</span>
              </button>
              <button
                type="button"
                id="btn-save-gallery-overwrite"
                disabled={isSaving}
                onClick={handleTriggerOverwrite}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{isSaving ? 'Saving...' : 'Overwrite Existing'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              id="btn-save-gallery-confirm"
              disabled={isSaving}
              onClick={handleTriggerSaveAsNew}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LayoutGrid className="w-3.5 h-3.5" />
              )}
              <span>{isSaving ? 'Saving...' : 'Save to Gallery'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

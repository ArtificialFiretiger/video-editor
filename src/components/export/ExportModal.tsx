import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Download,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Film,
  Sparkles,
  Check,
} from 'lucide-react';
import {
  ProjectSettings,
  TimelineClip,
  TimelineTrack,
  MediaItem,
  ExportProgress,
} from '../../types';
import { exportPipeline } from '../../engine/ExportPipeline';
import { RESOLUTION_PRESETS } from '../../constants/presets';
import { formatDuration } from '../../utils/timeFormat';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ProjectSettings;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  mediaMap: Map<string, MediaItem>;
  onUpdateSettings?: (partial: Partial<ProjectSettings>) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  settings,
  tracks,
  clips,
  mediaMap,
  onUpdateSettings,
}) => {
  const [exportSettings, setExportSettings] = useState({
    presetId: settings.presetId,
    fps: settings.fps || 30,
    format: 'webm',
    addBlackFrame: true,
  });

  const [progress, setProgress] = useState<ExportProgress>({
    status: 'idle',
    progress: 0,
    currentFrame: 0,
    totalFrames: 0,
    currentTime: 0,
    totalTime: 0,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Compute calculated duration of clips
  const lastClipEnd = clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);
  const totalDuration = lastClipEnd > 0 ? lastClipEnd : (settings.duration || 10);

  // Always keep presetId synchronized when modal opens or settings change from Header
  useEffect(() => {
    if (isOpen) {
      setExportSettings((prev) => ({
        ...prev,
        presetId: settings.presetId,
        fps: settings.fps || 30,
      }));
      setProgress({
        status: 'idle',
        progress: 0,
        currentFrame: 0,
        totalFrames: 0,
        currentTime: 0,
        totalTime: totalDuration,
      });
    }
  }, [isOpen, settings.presetId, settings.fps, totalDuration]);

  if (!isOpen) return null;

  const currentPreset = RESOLUTION_PRESETS.find((p) => p.id === exportSettings.presetId) || RESOLUTION_PRESETS[0];

  const handleStartExport = async () => {
    const customSettings: ProjectSettings = {
      ...settings,
      presetId: currentPreset.id,
      width: currentPreset.width,
      height: currentPreset.height,
      fps: exportSettings.fps,
      duration: totalDuration,
    };

    try {
      await exportPipeline.exportVideo(
        customSettings,
        tracks,
        clips,
        mediaMap,
        (p) => setProgress(p),
        canvasRef.current,
        exportSettings.format as 'webm' | 'mp4',
        { addBlackFrame: exportSettings.addBlackFrame }
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Video export failed';
      if (!message.includes('cancelled')) {
        setProgress((prev) => ({
          ...prev,
          status: 'error',
          error: message,
        }));
      }
    }
  };

  const handleCancelExport = () => {
    exportPipeline.cancel();
    setProgress((prev) => ({ ...prev, status: 'idle' }));
  };

  const handleDownload = () => {
    if (!progress.exportedBlobUrl) return;
    const a = document.createElement('a');
    a.href = progress.exportedBlobUrl;
    const ext = progress.exportedBlob?.type.includes('mp4') ? 'mp4' : 'webm';
    a.download = `${settings.title.replace(/[^a-zA-Z0-9_-]/g, '_')}_rendered.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div
      id="export-video-modal"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-none"
    >
      <div className="bg-[#181818] border border-[#2a2a2a] rounded-xl max-w-lg w-full overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <div className="h-14 border-b border-[#2a2a2a] px-5 flex items-center justify-between bg-[#141414]">
          <div className="flex items-center gap-2 text-gray-100 font-bold text-sm">
            <Film className="w-4 h-4 text-blue-400" />
            <span>Export & Render Video</span>
          </div>
          <button
            onClick={() => {
              if (progress.status === 'rendering' || progress.status === 'buffering') {
                handleCancelExport();
              }
              onClose();
            }}
            className="p-1 hover:bg-[#252525] text-gray-400 hover:text-white rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          {/* STATE 1: CONFIGURATION */}
          {progress.status === 'idle' && (
            <div className="space-y-4">
              {/* Preset Selector */}
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Resolution / Aspect Ratio
                </label>
                <select
                  value={exportSettings.presetId}
                  onChange={(e) => {
                    const newPresetId = e.target.value;
                    setExportSettings({ ...exportSettings, presetId: newPresetId });
                    onUpdateSettings?.({ presetId: newPresetId });
                  }}
                  className="w-full bg-[#121212] border border-[#2a2a2a] rounded-lg px-3 py-2 text-xs text-gray-200 focus:border-blue-500 outline-none cursor-pointer"
                >
                  {RESOLUTION_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.width}×{p.height})
                    </option>
                  ))}
                </select>
              </div>

              {/* Framerate */}
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Framerate
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[24, 30, 60].map((fps) => (
                    <button
                      key={fps}
                      onClick={() => setExportSettings({ ...exportSettings, fps })}
                      className={`py-2 rounded-lg font-mono text-xs transition-colors border ${
                        exportSettings.fps === fps
                          ? 'bg-blue-600/30 text-blue-300 border-blue-500 font-bold'
                          : 'bg-[#121212] text-gray-400 hover:text-white border-[#2a2a2a]'
                      }`}
                    >
                      {fps} FPS
                    </button>
                  ))}
                </div>
              </div>

              {/* Container format */}
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Format Container
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setExportSettings({ ...exportSettings, format: 'webm' })}
                    className={`py-2 px-3 rounded-lg text-xs transition-colors border text-left ${
                      exportSettings.format === 'webm'
                        ? 'bg-blue-600/30 text-blue-300 border-blue-500 font-semibold'
                        : 'bg-[#121212] text-gray-400 hover:text-white border-[#2a2a2a]'
                    }`}
                  >
                    <p className="font-bold">WebM (VP9 / Opus)</p>
                    <p className="text-[10px] opacity-70">Duration-fixed & seekable</p>
                  </button>

                  <button
                    onClick={() => setExportSettings({ ...exportSettings, format: 'mp4' })}
                    className={`py-2 px-3 rounded-lg text-xs transition-colors border text-left ${
                      exportSettings.format === 'mp4'
                        ? 'bg-blue-600/30 text-blue-300 border-blue-500 font-semibold'
                        : 'bg-[#121212] text-gray-400 hover:text-white border-[#2a2a2a]'
                    }`}
                  >
                    <p className="font-bold">MP4 Container</p>
                    <p className="text-[10px] opacity-70">Universal video format</p>
                  </button>
                </div>
              </div>

              {/* Flash Frame Prevention: Black Frame Lead-in */}
              <div
                className="bg-[#121212] p-3 rounded-lg border border-[#2a2a2a] flex items-center justify-between cursor-pointer hover:border-[#383838] transition-colors"
                onClick={() => setExportSettings((prev) => ({ ...prev, addBlackFrame: !prev.addBlackFrame }))}
              >
                <div className="flex flex-col pr-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-gray-200">Black Frame Lead-in</span>
                    <span className="text-[10px] bg-emerald-950/70 text-emerald-400 border border-emerald-800/60 px-1.5 py-0.5 rounded font-mono font-semibold">
                      Fixes Flash Frames
                    </span>
                  </div>
                  <span className="text-[11px] text-gray-400 mt-0.5">
                    Paints clean solid black before clip playback to eliminate browser codec flash frames.
                  </span>
                </div>
                <div
                  className={`w-5 h-5 rounded flex items-center justify-center border transition-colors shrink-0 ${
                    exportSettings.addBlackFrame
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-[#181818] border-[#3a3a3a] text-transparent'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Summary Box */}
              <div className="bg-[#121212] p-3 rounded-lg border border-[#2a2a2a] text-[11px] text-gray-400 space-y-1.5">
                <div className="flex justify-between">
                  <span>Timeline Duration:</span>
                  <span className="font-mono text-gray-200 font-semibold">
                    {formatDuration(totalDuration)} ({totalDuration.toFixed(1)}s)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Output Dimensions:</span>
                  <span className="font-mono text-gray-200">
                    {currentPreset.width} × {currentPreset.height} px
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Target Bitrate:</span>
                  <span className="font-mono text-gray-200">10.0 Mbps (Crisp Quality)</span>
                </div>
                <div className="flex justify-between">
                  <span>Audio Track:</span>
                  <span className="font-mono text-gray-200">Synchronized Stereo WebAudio</span>
                </div>
                <div className="flex justify-between">
                  <span>Black Lead Frame:</span>
                  <span className={`font-mono ${exportSettings.addBlackFrame ? 'text-emerald-400 font-semibold' : 'text-gray-400'}`}>
                    {exportSettings.addBlackFrame ? 'Active (Flash prevention)' : 'Disabled'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 mt-2">
                <button
                  onClick={handleStartExport}
                  className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-lg shadow-lg shadow-blue-950/50 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-blue-200" />
                  <span>Start Client-Side Render</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    import('../../services/edlJson').then(({ downloadProjectEdlJson }) => {
                      downloadProjectEdlJson({
                        settings: {
                          ...settings,
                          presetId: currentPreset.id,
                          width: currentPreset.width,
                          height: currentPreset.height,
                          fps: exportSettings.fps,
                          duration: totalDuration,
                        },
                        tracks,
                        clips,
                        mediaLibrary: Array.from(mediaMap.values()),
                      });
                    });
                  }}
                  className="py-3 px-4 bg-[#222222] hover:bg-[#2a2a2a] text-gray-200 font-semibold text-xs rounded-lg border border-[#333333] transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  title="Download edit decisions and source URLs as JSON (no media)"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Export JSON</span>
                </button>
              </div>
            </div>
          )}

          {/* STATE 2: BUFFERING & RENDERING IN PROGRESS */}
          {(progress.status === 'rendering' || progress.status === 'buffering') && (
            <div className="space-y-3.5 text-center">
              {/* Live Render Canvas Viewport */}
              <div
                className="relative w-full max-h-56 bg-black rounded-lg overflow-hidden border border-[#2a2a2a] flex items-center justify-center shadow-inner mx-auto"
                style={{
                  aspectRatio: `${currentPreset.width} / ${currentPreset.height}`,
                }}
              >
                <canvas
                  ref={canvasRef}
                  width={currentPreset.width}
                  height={currentPreset.height}
                  className="w-full h-full object-contain"
                />

                <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2 py-0.5 rounded bg-red-600/90 text-white text-[10px] font-bold uppercase tracking-wider shadow">
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                  <span>RECORDING • {exportSettings.fps} FPS</span>
                </div>

                <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-black/80 backdrop-blur-sm text-gray-200 text-[10px] font-mono border border-white/10">
                  {formatDuration(progress.currentTime)} / {formatDuration(progress.totalTime)}
                </div>

                {progress.status === 'buffering' && (
                  <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-white">
                    <Loader2 className="w-7 h-7 text-blue-400 animate-spin" />
                    <span className="text-xs font-semibold">Pre-buffering audio & video clips...</span>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-gray-300 font-semibold mb-1">
                  <span>
                    {progress.status === 'buffering'
                      ? 'Preparing assets...'
                      : `Rendering Frame ${progress.currentFrame} / ${progress.totalFrames}`}
                  </span>
                  <span className="font-mono text-blue-400">{progress.progress}%</span>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2 bg-[#121212] rounded-full overflow-hidden border border-[#2a2a2a]">
                  <div
                    style={{ width: `${Math.max(2, progress.progress)}%` }}
                    className="h-full bg-blue-500 transition-all duration-150 rounded-full"
                  />
                </div>
              </div>

              {progress.estimatedSecondsRemaining !== undefined && progress.status === 'rendering' && (
                <p className="text-[11px] font-mono text-gray-400">
                  Estimated time remaining: ~{progress.estimatedSecondsRemaining}s
                </p>
              )}

              <button
                onClick={handleCancelExport}
                className="mt-1 px-4 py-1.5 bg-[#252525] hover:bg-red-600/80 text-gray-300 hover:text-white rounded-lg text-xs font-medium transition-colors border border-[#2a2a2a] cursor-pointer"
              >
                Cancel Export
              </button>
            </div>
          )}

          {/* STATE 3: COMPLETED */}
          {progress.status === 'completed' && progress.exportedBlobUrl && (
            <div className="space-y-4 text-center">
              <div className="flex items-center justify-center gap-2 text-emerald-400 text-sm font-bold">
                <CheckCircle2 className="w-5 h-5" />
                <span>Export Successfully Completed!</span>
              </div>

              {/* Video Preview */}
              <div
                className="rounded-lg overflow-hidden border border-[#2a2a2a] bg-black max-h-56 mx-auto shadow-lg flex items-center justify-center"
                style={{
                  aspectRatio: `${currentPreset.width} / ${currentPreset.height}`,
                }}
              >
                <video
                  src={progress.exportedBlobUrl}
                  controls
                  autoPlay
                  className="w-full h-full object-contain"
                />
              </div>

              <div className="flex items-center justify-between text-xs text-gray-400 bg-[#121212] px-3 py-2 rounded-lg border border-[#2a2a2a]">
                <span>Output File Size:</span>
                <span className="font-mono text-gray-200 font-semibold">
                  {progress.exportedSize ? `${(progress.exportedSize / 1024 / 1024).toFixed(2)} MB` : 'Rendered Blob'}
                </span>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={handleDownload}
                  className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg shadow-lg shadow-emerald-950/50 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Video File</span>
                </button>

                <button
                  onClick={onClose}
                  className="px-4 py-3 bg-[#252525] hover:bg-[#303030] text-gray-200 font-semibold text-xs rounded-lg transition-colors border border-[#2a2a2a] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* STATE 4: ERROR */}
          {progress.status === 'error' && (
            <div className="space-y-4 text-center py-4">
              <div className="w-12 h-12 rounded-full bg-red-950/60 border border-red-800/50 flex items-center justify-center mx-auto text-red-400">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-red-300 text-sm">Export Failed</h3>
              <p className="text-xs text-gray-400">{progress.error || 'An error occurred during encoding.'}</p>
              <button
                onClick={() => setProgress({ status: 'idle', progress: 0, currentFrame: 0, totalFrames: 0, currentTime: 0, totalTime: totalDuration })}
                className="px-4 py-2 bg-[#252525] hover:bg-[#303030] text-gray-200 rounded-lg text-xs font-semibold border border-[#2a2a2a] cursor-pointer"
              >
                Try Again
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

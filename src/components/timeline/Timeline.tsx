import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  Scissors,
  Trash2,
  Copy,
  Magnet,
  ZoomIn,
  ZoomOut,
  Volume2,
  VolumeX,
  Lock,
  Unlock,
  Film,
  Music,
  Type,
  Maximize,
  Maximize2,
  Sparkles,
  Plus,
  Layers,
  X,
} from 'lucide-react';
import {
  TimelineClip,
  TimelineTrack,
  MediaItem,
} from '../../types';
import { formatTimecode, formatDuration } from '../../utils/timeFormat';

interface TimelineProps {
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  mediaMap: Map<string, MediaItem>;
  currentTime: number;
  selectedClipId: string | null;
  zoom: number;
  isSnapping: boolean;
  totalDuration: number;
  onTimeUpdate: (time: number) => void;
  onSelectClip: (clipId: string | null) => void;
  onSplitClip: (clipId?: string) => void;
  onDeleteClip: (clipId?: string) => void;
  onDuplicateClip: (clipId?: string) => void;
  onTrimClip: (clipId: string, newStartTime: number, newDuration: number, newSourceStart: number) => void;
  onMoveClip: (clipId: string, newStartTime: number, newTrackId?: string) => void;
  onToggleTrackMute: (trackId: string) => void;
  onToggleTrackLock: (trackId: string) => void;
  onSetTrackVolume: (trackId: string, volume: number) => void;
  onSetZoom: (zoom: number) => void;
  onSetSnapping: (snapping: boolean) => void;
  onSeparateAudio?: (clipId: string) => void;
  onAddTrack?: (type: 'video' | 'audio', name?: string) => void;
  onDeleteTrack?: (trackId: string) => void;
  isPlaying?: boolean;
  onPausePlayback?: () => void;
  onZoomToFit?: () => void;
}

export const Timeline: React.FC<TimelineProps> = ({
  tracks,
  clips,
  mediaMap,
  currentTime,
  selectedClipId,
  zoom,
  isSnapping,
  totalDuration,
  onTimeUpdate,
  onSelectClip,
  onSplitClip,
  onDeleteClip,
  onDuplicateClip,
  onTrimClip,
  onMoveClip,
  onToggleTrackMute,
  onToggleTrackLock,
  onSetTrackVolume,
  onSetZoom,
  onSetSnapping,
  onSeparateAudio,
  onAddTrack,
  onDeleteTrack,
  isPlaying,
  onPausePlayback,
  onZoomToFit,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);

  // Interaction dragging states
  const [draggingClip, setDraggingClip] = useState<{
    id: string;
    startX: number;
    clipStartTime: number;
    trackId: string;
    targetTrackId: string;
  } | null>(null);

  const [trimmingClip, setTrimmingClip] = useState<{
    id: string;
    edge: 'start' | 'end';
    startX: number;
    originalStart: number;
    originalDuration: number;
    originalSourceStart: number;
    sourceDuration: number;
  } | null>(null);

  const [isScrubbingPlayhead, setIsScrubbingPlayhead] = useState(false);

  // Calculate snap points (start and end times of other clips; exclude playhead when scrubbing playhead)
  const getSnapPoints = useCallback(
    (excludeClipId?: string): number[] => {
      if (!isSnapping) return [];
      const points = new Set<number>([0]);
      if (excludeClipId !== '__playhead__') {
        points.add(currentTime);
      }
      clips.forEach((c) => {
        if (c.id !== excludeClipId) {
          points.add(c.startTime);
          points.add(c.startTime + c.duration);
        }
      });
      return Array.from(points);
    },
    [isSnapping, clips, currentTime]
  );

  const findNearestSnap = (time: number, snapPoints: number[], thresholdSec = 0.2): number => {
    let nearest = time;
    let minDiff = thresholdSec;
    snapPoints.forEach((p) => {
      const diff = Math.abs(p - time);
      if (diff < minDiff) {
        minDiff = diff;
        nearest = p;
      }
    });
    return nearest;
  };

  // Update Playhead Position from Mouse Client X
  const updatePlayheadFromMouse = useCallback(
    (clientX: number, snap = true) => {
      if (!scrollAreaRef.current) return;
      const rect = scrollAreaRef.current.getBoundingClientRect();
      const scrollLeft = scrollAreaRef.current.scrollLeft;
      const offsetX = clientX - rect.left + scrollLeft;
      let newTime = Math.max(0, Math.min(totalDuration, offsetX / zoom));

      if (snap && isSnapping) {
        const snapPoints = getSnapPoints('__playhead__');
        newTime = findNearestSnap(newTime, snapPoints, 8 / zoom);
        newTime = Math.max(0, Math.min(totalDuration, newTime));
      }

      onTimeUpdate(newTime);
    },
    [zoom, totalDuration, isSnapping, getSnapPoints, onTimeUpdate]
  );

  // Handle Playhead Scrubbing from Time Ruler
  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    onPausePlayback?.();
    setIsScrubbingPlayhead(true);
    updatePlayheadFromMouse(e.clientX, true);
  };

  // Handle Playhead Scrubbing from Playhead Handle / Line
  const handlePlayheadMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    onPausePlayback?.();
    setIsScrubbingPlayhead(true);
    updatePlayheadFromMouse(e.clientX, true);
  };

  // Handle Direct Positioning by clicking anywhere on empty track lane space
  const handleTracksAreaMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    // Don't reposition if user clicked on a clip or button
    if (target.closest('[data-clip-id]') || target.closest('button')) {
      return;
    }
    onPausePlayback?.();
    setIsScrubbingPlayhead(true);
    updatePlayheadFromMouse(e.clientX, false);
  };

  // Zoom to Fit full timeline duration
  const handleZoomToFit = useCallback(() => {
    if (onZoomToFit) {
      onZoomToFit();
      return;
    }
    if (!scrollAreaRef.current) return;
    const containerWidth = scrollAreaRef.current.clientWidth || 900;
    const optimalZoom = Math.max(2, Math.min(250, (containerWidth - 60) / Math.max(1, totalDuration)));
    onSetZoom(Math.round(optimalZoom * 10) / 10);
    scrollAreaRef.current.scrollLeft = 0;
  }, [totalDuration, onSetZoom, onZoomToFit]);

  const handleZoomIn = () => {
    if (zoom < 15) onSetZoom(Math.min(250, zoom + 3));
    else if (zoom < 40) onSetZoom(Math.min(250, zoom + 10));
    else onSetZoom(Math.min(250, zoom + 20));
  };

  const handleZoomOut = () => {
    if (zoom > 40) onSetZoom(Math.max(2, zoom - 20));
    else if (zoom > 15) onSetZoom(Math.max(2, zoom - 10));
    else onSetZoom(Math.max(2, zoom - 3));
  };

  // Smooth wheel zoom (Alt / Ctrl + Wheel)
  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.85;
      const nextZoom = Math.max(2, Math.min(250, Math.round(zoom * factor * 10) / 10));
      onSetZoom(nextZoom);
    }
  };

  // Global mouse handlers for Dragging, Trimming, and Ruler Scrubbing
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isScrubbingPlayhead) {
        const shouldSnap = e.shiftKey ? !isSnapping : isSnapping;
        updatePlayheadFromMouse(e.clientX, shouldSnap);
      } else if (draggingClip) {
        const deltaPx = e.clientX - draggingClip.startX;
        const deltaSec = deltaPx / zoom;
        let newStartTime = Math.max(0, draggingClip.clipStartTime + deltaSec);

        if (isSnapping) {
          const snapPoints = getSnapPoints(draggingClip.id);
          newStartTime = findNearestSnap(newStartTime, snapPoints, 15 / zoom);
        }

        // Track lane vertical detection
        let targetTrackId = draggingClip.targetTrackId;
        const hoveredElem = document.elementFromPoint(e.clientX, e.clientY);
        const trackElem = hoveredElem?.closest('[data-track-id]');
        const detectedTrackId = trackElem?.getAttribute('data-track-id');

        if (detectedTrackId) {
          const targetTrack = tracks.find((t) => t.id === detectedTrackId);
          const currentClip = clips.find((c) => c.id === draggingClip.id);
          if (targetTrack && !targetTrack.locked && currentClip) {
            let isCompatible = false;
            if (currentClip.type === 'audio') {
              isCompatible = targetTrack.type === 'audio';
            } else if (currentClip.type === 'video') {
              isCompatible = targetTrack.type === 'video';
            } else if (currentClip.type === 'text') {
              isCompatible = targetTrack.type === 'text' || targetTrack.type === 'video';
            }

            if (isCompatible) {
              targetTrackId = targetTrack.id;
            }
          }
        }

        if (targetTrackId !== draggingClip.targetTrackId) {
          setDraggingClip((prev) => (prev ? { ...prev, targetTrackId } : null));
        }

        onMoveClip(draggingClip.id, newStartTime, targetTrackId);
      } else if (trimmingClip) {
        const deltaPx = e.clientX - trimmingClip.startX;
        const deltaSec = deltaPx / zoom;

        if (trimmingClip.edge === 'start') {
          // Trimming start edge (in-point)
          let newStartTime = trimmingClip.originalStart + deltaSec;
          let newDuration = trimmingClip.originalDuration - deltaSec;
          let newSourceStart = trimmingClip.originalSourceStart + deltaSec;

          if (isSnapping) {
            const snapPoints = getSnapPoints(trimmingClip.id);
            newStartTime = findNearestSnap(newStartTime, snapPoints, 15 / zoom);
            const actualDelta = newStartTime - trimmingClip.originalStart;
            newDuration = trimmingClip.originalDuration - actualDelta;
            newSourceStart = trimmingClip.originalSourceStart + actualDelta;
          }

          if (newDuration >= 0.2 && newSourceStart >= 0) {
            onTrimClip(trimmingClip.id, newStartTime, newDuration, newSourceStart);
          }
        } else {
          // Trimming end edge (out-point)
          let newDuration = trimmingClip.originalDuration + deltaSec;
          const maxAllowedDuration = trimmingClip.sourceDuration - trimmingClip.originalSourceStart;

          if (isSnapping) {
            const snapPoints = getSnapPoints(trimmingClip.id);
            const targetEndTime = findNearestSnap(trimmingClip.originalStart + newDuration, snapPoints, 15 / zoom);
            newDuration = targetEndTime - trimmingClip.originalStart;
          }

          if (newDuration >= 0.2 && newDuration <= maxAllowedDuration + 0.1) {
            onTrimClip(
              trimmingClip.id,
              trimmingClip.originalStart,
              Math.min(newDuration, maxAllowedDuration),
              trimmingClip.originalSourceStart
            );
          }
        }
      }
    };

    const handleMouseUp = () => {
      setIsScrubbingPlayhead(false);
      setDraggingClip(null);
      setTrimmingClip(null);
    };

    if (isScrubbingPlayhead || draggingClip || trimmingClip) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [
    isScrubbingPlayhead,
    draggingClip,
    trimmingClip,
    zoom,
    isSnapping,
    totalDuration,
    tracks,
    clips,
    getSnapPoints,
    updatePlayheadFromMouse,
    onMoveClip,
    onTrimClip,
  ]);

  // Dynamic Ruler Ticks Step based on zoom level to ensure no text collisions
  const getSecondStep = (z: number) => {
    const raw = 50 / z;
    if (raw <= 1) return 1;
    if (raw <= 2) return 2;
    if (raw <= 5) return 5;
    if (raw <= 10) return 10;
    if (raw <= 15) return 15;
    if (raw <= 30) return 30;
    if (raw <= 60) return 60;
    if (raw <= 120) return 120;
    return 300;
  };

  const secondStep = getSecondStep(zoom);
  const totalTimelineWidth = Math.max(
    scrollAreaRef.current?.clientWidth || 1000,
    totalDuration * zoom + 60
  );
  const rulerTicks = [];
  for (let s = 0; s <= totalDuration + secondStep * 2; s += secondStep) {
    rulerTicks.push(s);
  }

  // Selected Clip Details
  const selectedClip = clips.find((c) => c.id === selectedClipId);

  return (
    <div
      id="timeline-panel"
      ref={containerRef}
      className="h-80 bg-[#141414] flex flex-col select-none border-t border-[#2a2a2a]"
    >
      {/* Timeline Toolbar Header */}
      <div className="h-10 bg-[#181818] border-b border-[#2a2a2a] px-3 flex items-center justify-between shrink-0">
        {/* Left Actions: Split, Delete, Duplicate */}
        <div className="flex items-center gap-1.5">
          <button
            id="btn-split-clip"
            onClick={() => onSplitClip()}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#222222] hover:bg-blue-600 border border-[#2a2a2a] hover:border-blue-500 text-gray-300 hover:text-white text-xs font-medium transition-colors shadow-sm"
            title="Split Clip at Playhead (S)"
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Split (S)</span>
          </button>

          <button
            id="btn-delete-clip"
            onClick={() => onDeleteClip()}
            disabled={!selectedClipId}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#222222] hover:bg-red-600 border border-[#2a2a2a] hover:border-red-500 disabled:opacity-40 disabled:hover:bg-[#222222] disabled:hover:border-[#2a2a2a] text-gray-300 hover:text-white text-xs font-medium transition-colors"
            title="Delete Selected Clip (Delete / Backspace)"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>

          <button
            id="btn-duplicate-clip"
            onClick={() => onDuplicateClip()}
            disabled={!selectedClipId}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#222222] hover:bg-[#2e2e2e] border border-[#2a2a2a] disabled:opacity-40 text-gray-300 hover:text-white text-xs font-medium transition-colors"
            title="Duplicate Selected Clip"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicate</span>
          </button>

          {selectedClip && selectedClip.type === 'video' && onSeparateAudio && (
            <button
              id="btn-timeline-separate-audio"
              onClick={() => onSeparateAudio(selectedClip.id)}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 hover:text-emerald-200 text-xs font-medium transition-colors shadow-sm"
              title="Detach & Separate Audio into independent track"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Separate Audio</span>
            </button>
          )}

          {/* Add Video Layer Button */}
          {onAddTrack && (
            <button
              id="btn-add-video-layer"
              onClick={() => onAddTrack('video')}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#222222] hover:bg-blue-600 border border-[#2a2a2a] hover:border-blue-500 text-blue-300 hover:text-white text-xs font-medium transition-colors shadow-sm"
              title="Add a new Video Layer on top (overlays, B-roll, PIP)"
            >
              <Plus className="w-3.5 h-3.5 text-blue-400 group-hover:text-white" />
              <span>+ Video Layer</span>
            </button>
          )}

          {/* Add Audio Track Button */}
          {onAddTrack && (
            <button
              id="btn-add-audio-track"
              onClick={() => onAddTrack('audio')}
              className="flex items-center gap-1 px-2 py-1 rounded bg-[#222222] hover:bg-emerald-600 border border-[#2a2a2a] hover:border-emerald-500 text-emerald-300 hover:text-white text-xs font-medium transition-colors shadow-sm"
              title="Add an additional Audio Track"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-400 group-hover:text-white" />
              <span>+ Audio</span>
            </button>
          )}
        </div>

        {/* Center: Selected Clip info badge */}
        {selectedClip ? (
          <div className="hidden md:flex items-center gap-2 text-[11px] text-gray-400 font-mono bg-[#1e1e1e] px-2.5 py-0.5 rounded border border-[#2a2a2a]">
            <span className="text-blue-400 font-semibold truncate max-w-[120px]">{selectedClip.name}</span>
            <span>•</span>
            <span>Start: {formatDuration(selectedClip.startTime)}</span>
            <span>•</span>
            <span>Duration: {formatDuration(selectedClip.duration)}</span>
          </div>
        ) : (
          <span className="text-[11px] text-gray-500 italic hidden md:inline">
            Select a clip on timeline to adjust trim, split, or drag between tracks
          </span>
        )}

        {/* Right Actions: Snapping & Zoom controls */}
        <div className="flex items-center gap-2">
          {/* Snapping toggle */}
          <button
            onClick={() => onSetSnapping(!isSnapping)}
            className={`flex items-center gap-1 text-xs px-2 py-1 rounded transition-colors ${
              isSnapping
                ? 'bg-blue-600/20 text-blue-400 border border-blue-500/40'
                : 'text-gray-400 hover:text-gray-200'
            }`}
            title="Magnetic Snapping (Snaps to clip boundaries and playhead)"
          >
            <Magnet className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Snap</span>
          </button>

          {/* Zoom to Fit Full Timeline */}
          <button
            id="btn-zoom-to-fit"
            onClick={handleZoomToFit}
            className="flex items-center gap-1 text-xs px-2 py-1 rounded bg-[#222222] hover:bg-blue-600/30 border border-[#2a2a2a] hover:border-blue-500/50 text-gray-300 hover:text-blue-300 transition-colors shadow-sm"
            title="Zoom to Fit the entire timeline into view"
          >
            <Maximize2 className="w-3.5 h-3.5 text-blue-400" />
            <span className="font-medium">Fit</span>
          </button>

          {/* Zoom Controls */}
          <div className="flex items-center gap-1.5 bg-[#222222] px-2 py-0.5 rounded border border-[#2a2a2a]">
            <button
              onClick={handleZoomOut}
              className="text-gray-400 hover:text-white p-0.5 transition-colors"
              title="Zoom Out (Min 2px/sec)"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <input
              type="range"
              min="2"
              max="250"
              value={zoom}
              onChange={(e) => onSetZoom(parseFloat(e.target.value))}
              className="w-16 h-1 bg-[#2a2a2a] accent-blue-500 cursor-pointer"
              title={`Zoom: ${Math.round(zoom)}px/sec`}
            />
            <button
              onClick={handleZoomIn}
              className="text-gray-400 hover:text-white p-0.5 transition-colors"
              title="Zoom In (Max 250px/sec)"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <span className="text-[10px] font-mono text-gray-400 w-8 text-right shrink-0">
              {Math.round(zoom)}px
            </span>
          </div>
        </div>
      </div>

      {/* Main Multi-Track Layout: Left Track Headers + Right Track Canvas Lanes */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* LEFT COLUMN: Track Headers */}
        <div className="w-48 bg-[#181818] border-r border-[#2a2a2a] flex flex-col shrink-0 z-20 shadow-md">
          {/* Ruler Corner Spacer */}
          <div className="h-7 bg-[#1a1a1a] border-b border-[#2a2a2a] px-3 flex items-center justify-between text-[10px] font-mono text-gray-400 uppercase tracking-wider">
            <span>Tracks ({tracks.length})</span>
            {onAddTrack && (
              <button
                onClick={() => onAddTrack('video')}
                className="flex items-center gap-0.5 text-[9px] text-blue-400 hover:text-blue-300 font-sans font-medium"
                title="Add Video Layer"
              >
                <Plus className="w-2.5 h-2.5" /> video
              </button>
            )}
          </div>

          {/* Track Headers List */}
          <div className="flex-1 flex flex-col overflow-y-hidden">
            {tracks.map((track) => {
              const sameTypeCount = tracks.filter((t) => t.type === track.type).length;

              return (
                <div
                  key={track.id}
                  style={{ height: `${track.height || 64}px` }}
                  className="border-b border-[#2a2a2a]/80 px-2.5 py-1.5 flex items-center justify-between bg-[#181818] hover:bg-[#202020] transition-colors group/track"
                >
                  {/* Track Icon & Label */}
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-6 h-6 rounded flex items-center justify-center shrink-0 ${
                        track.type === 'video'
                          ? 'bg-blue-600/20 text-blue-400'
                          : track.type === 'audio'
                          ? 'bg-emerald-600/20 text-emerald-400'
                          : 'bg-amber-600/20 text-amber-400'
                      }`}
                    >
                      {track.type === 'video' ? (
                        <Film className="w-3.5 h-3.5" />
                      ) : track.type === 'audio' ? (
                        <Music className="w-3.5 h-3.5" />
                      ) : (
                        <Type className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-gray-200 truncate">{track.name}</p>
                      <p className="text-[9px] text-gray-500 font-mono uppercase">{track.type}</p>
                    </div>
                  </div>

                  {/* Track Controls: Mute, Lock, Delete */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    {track.type === 'audio' && (
                      <button
                        onClick={() => onToggleTrackMute(track.id)}
                        className={`p-1 rounded transition-colors ${
                          track.muted ? 'text-red-400 bg-red-950/50' : 'text-gray-400 hover:text-gray-200'
                        }`}
                        title={track.muted ? 'Unmute Track' : 'Mute Track'}
                      >
                        {track.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                      </button>
                    )}

                    <button
                      onClick={() => onToggleTrackLock(track.id)}
                      className={`p-1 rounded transition-colors ${
                        track.locked ? 'text-amber-400 bg-amber-950/50' : 'text-gray-400 hover:text-gray-200'
                      }`}
                      title={track.locked ? 'Unlock Track' : 'Lock Track'}
                    >
                      {track.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    </button>

                    {/* Delete Track button (only visible if more than 1 of that type exists) */}
                    {onDeleteTrack && sameTypeCount > 1 && (
                      <button
                        onClick={() => onDeleteTrack(track.id)}
                        className="p-1 rounded text-gray-500 hover:text-red-400 hover:bg-red-950/40 transition-colors opacity-0 group-hover/track:opacity-100"
                        title={`Remove ${track.name}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT COLUMN: Scrollable Timeline Lanes + Playhead */}
        <div
          ref={scrollAreaRef}
          id="timeline-scroll-area"
          onWheel={handleWheel}
          className="flex-1 overflow-x-auto overflow-y-hidden relative bg-[#121212] select-none"
        >
          <div style={{ width: `${totalTimelineWidth}px` }} className="h-full flex flex-col relative">
            {/* 1. Time Ruler Bar */}
            <div
              id="timeline-ruler"
              onMouseDown={handleRulerMouseDown}
              className="h-8 bg-[#1a1a1a] border-b border-[#2a2a2a] relative cursor-pointer sticky top-0 z-20 select-none hover:bg-[#1e1e1e] transition-colors"
            >
              {rulerTicks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: `${sec * zoom}px` }}
                  className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                >
                  <span className="text-[9px] font-mono text-gray-400 pl-1 pt-0.5">
                    {sec >= 60 ? `${Math.floor(sec / 60)}m${sec % 60 ? ` ${sec % 60}s` : ''}` : `${sec}s`}
                  </span>
                  <div className="w-[1px] h-2 bg-[#333333]"></div>
                </div>
              ))}
            </div>

            {/* 2. Track Lanes */}
            <div
              id="timeline-tracks-lanes"
              onMouseDown={handleTracksAreaMouseDown}
              className="flex-1 flex flex-col relative cursor-pointer"
            >
              {clips.length === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-10">
                  <div className="bg-[#181818]/90 border border-[#2a2a2a] rounded-lg px-4 py-2.5 flex items-center gap-3 shadow-lg">
                    <Film className="w-4 h-4 text-blue-400 shrink-0" />
                    <span className="text-xs text-gray-400">
                      Timeline is blank. Add media or text clips, or load the demo project from the top bar.
                    </span>
                  </div>
                </div>
              )}
              {tracks.map((track) => {
                const trackClips = clips.filter((c) => c.trackId === track.id);
                const isDragTarget = draggingClip && draggingClip.targetTrackId === track.id && draggingClip.trackId !== track.id;

                return (
                  <div
                    key={track.id}
                    data-track-id={track.id}
                    style={{ height: `${track.height || 64}px` }}
                    className={`border-b border-[#222222] relative transition-colors ${
                      isDragTarget
                        ? 'bg-blue-500/20 ring-1 ring-inset ring-blue-500/60'
                        : 'bg-[#151515] hover:bg-[#191919]'
                    }`}
                  >
                    {/* Track Clips */}
                    {trackClips.map((clip) => {
                      const isSelected = clip.id === selectedClipId;
                      const clipLeft = clip.startTime * zoom;
                      const clipWidth = Math.max(16, clip.duration * zoom);
                      const media = clip.mediaId ? mediaMap.get(clip.mediaId) : null;

                      return (
                        <div
                          key={clip.id}
                          data-clip-id={clip.id}
                          style={{
                            left: `${clipLeft}px`,
                            width: `${clipWidth}px`,
                          }}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            onSelectClip(clip.id);
                            if (!track.locked) {
                              setDraggingClip({
                                id: clip.id,
                                startX: e.clientX,
                                clipStartTime: clip.startTime,
                                trackId: clip.trackId,
                                targetTrackId: clip.trackId,
                              });
                            }
                          }}
                          className={`absolute top-1 bottom-1 rounded-md overflow-hidden flex flex-col justify-between transition-shadow cursor-grab active:cursor-grabbing select-none border group ${
                            isSelected
                              ? 'ring-2 ring-blue-500 border-blue-400 shadow-lg shadow-blue-950/60 z-10'
                              : 'border-white/10 hover:border-white/30'
                          } ${
                            clip.type === 'video'
                              ? 'bg-gradient-to-r from-blue-950/90 to-indigo-900/90'
                              : clip.type === 'audio'
                              ? clip.trackId === 'track-audio-bgm'
                                ? 'bg-gradient-to-r from-purple-950/90 to-violet-900/90'
                                : 'bg-gradient-to-r from-emerald-950/90 to-teal-900/90'
                              : 'bg-gradient-to-r from-amber-950/90 to-yellow-900/90'
                          }`}
                        >
                          {/* Top Header Label */}
                          <div className="px-2 py-0.5 flex items-center justify-between text-[10px] font-semibold text-white truncate bg-black/40">
                            <span className="truncate">{clip.name}</span>
                            <span className="font-mono text-[9px] text-gray-300 shrink-0 ml-1">
                              {formatDuration(clip.duration)}
                            </span>
                          </div>

                          {/* Center Visual: Waveform for Audio or Text Preview or Video Stripes */}
                          <div className="flex-1 px-2 flex items-center overflow-hidden">
                            {clip.type === 'audio' && (
                              <div className="w-full h-5 flex items-center gap-[2px] opacity-80 overflow-hidden">
                                {(media?.waveformData || [0.3, 0.6, 0.9, 0.4, 0.7, 0.5, 0.8, 0.3, 0.5, 0.9, 0.6]).map(
                                  (peak, pIdx) => (
                                    <div
                                      key={pIdx}
                                      style={{ height: `${Math.max(4, peak * 20)}px` }}
                                      className="w-1 bg-emerald-400 rounded-full shrink-0"
                                    />
                                  )
                                )}
                              </div>
                            )}

                            {clip.type === 'text' && clip.textConfig && (
                              <span className="text-[10px] font-mono text-amber-200 truncate italic">
                                "{clip.textConfig.text.split('\n')[0]}"
                              </span>
                            )}
                          </div>

                          {/* Transition & Audio Fade Badges */}
                          <div className="px-1.5 pb-0.5 flex items-center justify-between text-[8px] font-mono select-none">
                            {clip.type !== 'audio' && clip.transitionIn && clip.transitionIn.type !== 'none' && (
                              <span className="bg-blue-600/50 px-1 rounded text-blue-200 flex items-center gap-0.5">
                                ◧ {clip.transitionIn.type === 'fade-black' ? 'fade black' : clip.transitionIn.type} ({clip.transitionIn.duration.toFixed(1)}s)
                              </span>
                            )}
                            {clip.type === 'audio' && (clip.audio.fadeIn || 0) > 0 && (
                              <span className="bg-emerald-600/50 px-1 rounded text-emerald-200 flex items-center gap-0.5">
                                ◢ in: {(clip.audio.fadeIn || 0).toFixed(1)}s
                              </span>
                            )}
                            {clip.type !== 'audio' && clip.transitionOut && clip.transitionOut.type !== 'none' && (
                              <span className="bg-blue-600/50 px-1 rounded text-blue-200 ml-auto flex items-center gap-0.5">
                                {clip.transitionOut.type === 'fade-black' ? 'fade black' : clip.transitionOut.type} ({clip.transitionOut.duration.toFixed(1)}s) ◨
                              </span>
                            )}
                            {clip.type === 'audio' && (clip.audio.fadeOut || 0) > 0 && (
                              <span className="bg-emerald-600/50 px-1 rounded text-emerald-200 ml-auto flex items-center gap-0.5">
                                out: {(clip.audio.fadeOut || 0).toFixed(1)}s ◣
                              </span>
                            )}
                          </div>

                          {/* LEFT RESIZE TRIM HANDLE (In-Point) */}
                          {!track.locked && (
                            <div
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id);
                                setTrimmingClip({
                                  id: clip.id,
                                  edge: 'start',
                                  startX: e.clientX,
                                  originalStart: clip.startTime,
                                  originalDuration: clip.duration,
                                  originalSourceStart: clip.sourceStart,
                                  sourceDuration: clip.sourceDuration,
                                });
                              }}
                              className="absolute top-0 bottom-0 left-0 w-2.5 bg-blue-500/0 hover:bg-blue-500/80 active:bg-blue-500 cursor-ew-resize flex items-center justify-center transition-colors group-hover:bg-white/10"
                              title="Drag to trim start (In-point)"
                            >
                              <div className="w-[2px] h-3 bg-white/70 rounded"></div>
                            </div>
                          )}

                          {/* RIGHT RESIZE TRIM HANDLE (Out-Point) */}
                          {!track.locked && (
                            <div
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                onSelectClip(clip.id);
                                setTrimmingClip({
                                  id: clip.id,
                                  edge: 'end',
                                  startX: e.clientX,
                                  originalStart: clip.startTime,
                                  originalDuration: clip.duration,
                                  originalSourceStart: clip.sourceStart,
                                  sourceDuration: clip.sourceDuration,
                                });
                              }}
                              className="absolute top-0 bottom-0 right-0 w-2.5 bg-blue-500/0 hover:bg-blue-500/80 active:bg-blue-500 cursor-ew-resize flex items-center justify-center transition-colors group-hover:bg-white/10"
                              title="Drag to trim end (Out-point)"
                            >
                              <div className="w-[2px] h-3 bg-white/70 rounded"></div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* End of Timeline Boundary Line & Tag */}
            {totalDuration > 0 && (
              <div
                style={{ left: `${totalDuration * zoom}px` }}
                className="absolute top-0 bottom-0 z-20 pointer-events-none -translate-x-1/2 flex flex-col items-center"
              >
                <div className="bg-red-600/90 text-white text-[8px] font-mono px-1 py-0.5 rounded-b shadow font-bold tracking-wider uppercase whitespace-nowrap border-b border-red-400">
                  END
                </div>
                <div className="w-[1.5px] flex-1 bg-red-500/70 shadow-[0_0_6px_rgba(239,68,68,0.4)]"></div>
              </div>
            )}

            {/* Post-Timeline Dimmed Area */}
            {totalDuration > 0 && (
              <div
                style={{
                  left: `${totalDuration * zoom}px`,
                  width: `${Math.max(0, totalTimelineWidth - totalDuration * zoom)}px`
                }}
                className="absolute top-0 bottom-0 bg-black/35 pointer-events-none z-[3]"
              />
            )}

            {/* 3. PLAYHEAD RED CURSOR & SCRUBBER HEAD (Full Height: ruler + tracks) */}
            <div
              id="timeline-playhead"
              style={{ left: `${currentTime * zoom}px` }}
              className="absolute top-0 bottom-0 z-30 pointer-events-none -translate-x-1/2 flex flex-col items-center select-none"
            >
              {/* Draggable Playhead Scrubber Handle (Sits directly inside the ruler) */}
              <div
                onMouseDown={handlePlayheadMouseDown}
                className="pointer-events-auto cursor-ew-resize group/playhead relative flex flex-col items-center h-8 justify-start pt-0.5"
                title={`Playhead: ${formatDuration(currentTime)} (Click & Drag to scrub, Shift to toggle snap)`}
              >
                {/* Visual Scrubber Badge */}
                <div className="w-5 h-6 bg-rose-500 hover:bg-rose-400 active:bg-rose-600 rounded-b-md shadow-lg shadow-rose-950 flex flex-col items-center justify-center border border-white/60 transition-colors">
                  <div className="w-1.5 h-1.5 bg-white rounded-full mb-0.5"></div>
                  <div className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[4px] border-t-white"></div>
                </div>

                {/* Floating time tooltip on hover / drag */}
                <div className="opacity-0 group-hover/playhead:opacity-100 absolute -top-5 bg-black/95 text-rose-300 border border-rose-500/50 text-[9px] font-mono px-1.5 py-0.5 rounded whitespace-nowrap shadow-md pointer-events-none z-50">
                  {formatDuration(currentTime)}
                </div>
              </div>

              {/* Vertical Guide Line extending down through all tracks */}
              <div
                onMouseDown={handlePlayheadMouseDown}
                className="w-4 flex justify-center flex-1 cursor-ew-resize pointer-events-auto group/line"
                title={`Playhead: ${formatDuration(currentTime)} (Click & Drag to scrub)`}
              >
                <div className="w-[2px] h-full bg-rose-500 group-hover/line:w-[3px] group-hover/line:bg-rose-400 transition-all shadow-[0_0_8px_rgba(244,63,94,0.7)]"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

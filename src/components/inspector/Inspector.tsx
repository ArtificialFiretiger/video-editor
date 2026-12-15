import React, { useState } from 'react';
import {
  Sliders,
  Move,
  Maximize2,
  RotateCw,
  Eye,
  Volume2,
  Type,
  Sparkles,
  Settings,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Palette,
  Layers,
  RotateCcw,
} from 'lucide-react';
import {
  TimelineClip,
  ProjectSettings,
  ClipTransform,
  ClipAudio,
  ClipTextConfig,
  TransitionType,
  TimelineTrack,
} from '../../types';
import {
  AVAILABLE_FONTS,
  TRANSITION_TYPES_IN,
  TRANSITION_TYPES_OUT,
  RESOLUTION_PRESETS,
  DEFAULT_TRANSFORM,
} from '../../constants/presets';

interface InspectorProps {
  selectedClip: TimelineClip | null;
  settings: ProjectSettings;
  tracks?: TimelineTrack[];
  onUpdateTransform: (clipId: string, partial: Partial<ClipTransform>) => void;
  onUpdateAudio: (clipId: string, partial: Partial<ClipAudio>) => void;
  onUpdateText: (clipId: string, partial: Partial<ClipTextConfig>) => void;
  onUpdateTransition: (clipId: string, position: 'in' | 'out', type: TransitionType, duration?: number) => void;
  onUpdateSettings: (partial: Partial<ProjectSettings>) => void;
  onSeparateAudio?: (clipId: string) => void;
  onMoveClip?: (clipId: string, newStartTime: number, newTrackId?: string) => void;
}

export const Inspector: React.FC<InspectorProps> = ({
  selectedClip,
  settings,
  tracks,
  onUpdateTransform,
  onUpdateAudio,
  onUpdateText,
  onUpdateTransition,
  onUpdateSettings,
  onSeparateAudio,
  onMoveClip,
}) => {
  const [activeTab, setActiveTab] = useState<'properties' | 'transitions' | 'audio' | 'project'>('properties');

  if (!selectedClip) {
    return (
      <div id="inspector-panel" className="w-80 bg-[#181818] border-l border-[#2a2a2a] flex flex-col h-full select-none">
        {/* Header */}
        <div className="h-11 border-b border-[#2a2a2a] px-4 flex items-center justify-between bg-[#141414]">
          <div className="flex items-center gap-2 text-gray-300 text-xs font-bold uppercase tracking-wider">
            <Settings className="w-4 h-4 text-blue-400" />
            <span>Project Settings</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Preset Selector */}
          <div>
            <label className="block text-gray-400 font-medium mb-1.5">Canvas Resolution</label>
            <select
              value={settings.presetId}
              onChange={(e) => onUpdateSettings({ presetId: e.target.value })}
              className="w-full bg-[#121212] border border-[#2a2a2a] rounded-md px-2.5 py-1.5 text-gray-200 focus:border-blue-500 outline-none"
            >
              {RESOLUTION_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Custom Width / Height */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-gray-400 text-[11px] mb-1">Width (px)</label>
              <input
                type="number"
                value={settings.width}
                onChange={(e) => onUpdateSettings({ width: parseInt(e.target.value) || 1920 })}
                className="w-full bg-[#121212] border border-[#2a2a2a] rounded px-2 py-1 text-gray-200 font-mono"
              />
            </div>
            <div>
              <label className="block text-gray-400 text-[11px] mb-1">Height (px)</label>
              <input
                type="number"
                value={settings.height}
                onChange={(e) => onUpdateSettings({ height: parseInt(e.target.value) || 1080 })}
                className="w-full bg-[#121212] border border-[#2a2a2a] rounded px-2 py-1 text-gray-200 font-mono"
              />
            </div>
          </div>

          {/* Frame Rate */}
          <div>
            <label className="block text-gray-400 font-medium mb-1.5">Frame Rate (FPS)</label>
            <div className="grid grid-cols-3 gap-1.5">
              {[24, 30, 60].map((fps) => (
                <button
                  key={fps}
                  onClick={() => onUpdateSettings({ fps })}
                  className={`py-1.5 rounded font-mono text-xs transition-colors ${
                    settings.fps === fps
                      ? 'bg-blue-600 text-white font-bold shadow-sm'
                      : 'bg-[#121212] text-gray-400 hover:text-white border border-[#2a2a2a]'
                  }`}
                >
                  {fps} FPS
                </button>
              ))}
            </div>
          </div>

          {/* Background Color */}
          <div>
            <label className="block text-gray-400 font-medium mb-1.5">Canvas Background</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.backgroundColor}
                onChange={(e) => onUpdateSettings({ backgroundColor: e.target.value })}
                className="w-8 h-8 rounded border border-[#2a2a2a] bg-[#121212] cursor-pointer p-0.5"
              />
              <span className="font-mono text-gray-300">{settings.backgroundColor}</span>
            </div>
          </div>

          {/* Duration */}
          <div>
            <label className="block text-gray-400 font-medium mb-1.5">Project Duration (Seconds)</label>
            <input
              type="number"
              min="5"
              max="600"
              value={settings.duration}
              onChange={(e) => onUpdateSettings({ duration: Math.max(5, parseInt(e.target.value) || 30) })}
              className="w-full bg-[#121212] border border-[#2a2a2a] rounded px-2.5 py-1 text-gray-200 font-mono"
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="inspector-panel" className="w-80 bg-[#181818] border-l border-[#2a2a2a] flex flex-col h-full select-none">
      {/* Header */}
      <div className="h-11 border-b border-[#2a2a2a] px-3 flex items-center justify-between bg-[#141414] shrink-0">
        <div className="flex items-center gap-2 text-gray-200 text-xs font-bold truncate">
          <Sliders className="w-4 h-4 text-blue-400 shrink-0" />
          <span className="truncate">{selectedClip.name}</span>
        </div>
        <span className="uppercase text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#222222] text-gray-400 border border-[#2a2a2a]">
          {selectedClip.type}
        </span>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[#2a2a2a] p-1 bg-[#141414] text-xs font-medium gap-1">
        <button
          onClick={() => setActiveTab('properties')}
          className={`flex-1 py-1 rounded transition-colors ${
            activeTab === 'properties'
              ? 'bg-[#252525] text-white shadow-sm border border-[#333333]'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          Transform
        </button>

        <button
          onClick={() => setActiveTab('transitions')}
          className={`flex-1 py-1 rounded transition-colors ${
            activeTab === 'transitions'
              ? 'bg-[#252525] text-white shadow-sm border border-[#333333]'
              : 'text-gray-400 hover:text-gray-200'
          }`}
        >
          Transitions
        </button>

        {(selectedClip.type === 'video' || selectedClip.type === 'audio') && (
          <button
            onClick={() => setActiveTab('audio')}
            className={`flex-1 py-1 rounded transition-colors ${
              activeTab === 'audio'
                ? 'bg-[#252525] text-white shadow-sm border border-[#333333]'
                : 'text-gray-400 hover:text-gray-200'
            }`}
          >
            Audio
          </button>
        )}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {/* Track Assignment / Layer Selector */}
        {tracks && onMoveClip && (
          <div className="bg-[#1e1e1e] p-2.5 rounded-lg border border-[#2a2a2a] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-gray-300 font-semibold flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-400" />
                Track Layer
              </span>
              <select
                value={selectedClip.trackId}
                onChange={(e) => onMoveClip(selectedClip.id, selectedClip.startTime, e.target.value)}
                className="bg-[#141414] border border-[#333333] hover:border-blue-500 rounded px-2 py-1 text-xs text-gray-200 focus:outline-none focus:ring-1 focus:ring-blue-500 max-w-[150px] truncate"
              >
                {tracks
                  .filter((t) => {
                    if (selectedClip.type === 'audio') return t.type === 'audio';
                    if (selectedClip.type === 'video') return t.type === 'video';
                    if (selectedClip.type === 'text') return t.type === 'text' || t.type === 'video';
                    return true;
                  })
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </div>
            <p className="text-[10px] text-gray-400">
              {selectedClip.type === 'audio'
                ? 'Switch between Voice/Sync and Music & BGM tracks'
                : 'Select video layer for overlay ordering'}
            </p>
          </div>
        )}

        {/* TAB 1: TRANSFORM & STYLES */}
        {activeTab === 'properties' && (
          <>
            {/* Visual Transforms */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-gray-300 font-semibold flex items-center gap-1.5">
                  <Move className="w-3.5 h-3.5 text-blue-400" />
                  Position (X / Y)
                </span>
                <button
                  onClick={() => onUpdateTransform(selectedClip.id, { x: 0, y: 0, scale: 1, rotation: 0 })}
                  className="text-[10px] text-gray-500 hover:text-blue-400 flex items-center gap-1"
                  title="Reset Transform"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-gray-400 block mb-1">X Offset (px)</label>
                  <input
                    type="number"
                    value={selectedClip.transform.x || 0}
                    onChange={(e) => onUpdateTransform(selectedClip.id, { x: parseInt(e.target.value) || 0 })}
                    className="w-full bg-[#121212] border border-[#2a2a2a] rounded px-2 py-1 text-gray-200 font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-gray-400 block mb-1">Y Offset (px)</label>
                  <input
                    type="number"
                    value={selectedClip.transform.y || 0}
                    onChange={(e) => onUpdateTransform(selectedClip.id, { y: parseInt(e.target.value) || 0 })}
                    className="w-full bg-[#121212] border border-[#2a2a2a] rounded px-2 py-1 text-gray-200 font-mono"
                  />
                </div>
              </div>

              {/* Scale */}
              <div>
                <div className="flex justify-between text-[11px] text-gray-400 mb-1">
                  <span>Scale</span>
                  <span className="font-mono">{Math.round((selectedClip.transform.scale || 1) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="3"
                  step="0.05"
                  value={selectedClip.transform.scale || 1}
                  onChange={(e) => onUpdateTransform(selectedClip.id, { scale: parseFloat(e.target.value) })}
                  className="w-full h-1 bg-[#2a2a2a] accent-blue-500 cursor-pointer"
                />
              </div>

              {/* Rotation */}
              <div>
                <div className="flex justify-between text-[11px] text-gray-400 mb-1">
                  <span>Rotation</span>
                  <span className="font-mono">{selectedClip.transform.rotation || 0}°</span>
                </div>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="1"
                  value={selectedClip.transform.rotation || 0}
                  onChange={(e) => onUpdateTransform(selectedClip.id, { rotation: parseInt(e.target.value) })}
                  className="w-full h-1 bg-[#2a2a2a] accent-blue-500 cursor-pointer"
                />
              </div>

              {/* Opacity */}
              <div>
                <div className="flex justify-between text-[11px] text-gray-400 mb-1">
                  <span>Opacity</span>
                  <span className="font-mono">{Math.round((selectedClip.transform.opacity ?? 1) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={selectedClip.transform.opacity ?? 1}
                  onChange={(e) => onUpdateTransform(selectedClip.id, { opacity: parseFloat(e.target.value) })}
                  className="w-full h-1 bg-[#2a2a2a] accent-blue-500 cursor-pointer"
                />
              </div>
            </div>

            {/* TEXT CONFIG (if clip is text) */}
            {selectedClip.type === 'text' && selectedClip.textConfig && (
              <div className="border-t border-[#2a2a2a] pt-4 space-y-3">
                <span className="text-gray-300 font-semibold flex items-center gap-1.5">
                  <Type className="w-3.5 h-3.5 text-amber-400" />
                  Text Typography
                </span>

                {/* Text string */}
                <div>
                  <label className="text-[11px] text-gray-400 block mb-1">Content</label>
                  <textarea
                    rows={2}
                    value={selectedClip.textConfig.text}
                    onChange={(e) => onUpdateText(selectedClip.id, { text: e.target.value })}
                    className="w-full bg-[#121212] border border-[#2a2a2a] rounded px-2.5 py-1.5 text-gray-200 focus:border-amber-500 outline-none font-sans text-xs"
                  />
                </div>

                {/* Font Family */}
                <div>
                  <label className="text-[11px] text-gray-400 block mb-1">Font Family</label>
                  <select
                    value={selectedClip.textConfig.fontFamily}
                    onChange={(e) => onUpdateText(selectedClip.id, { fontFamily: e.target.value })}
                    className="w-full bg-[#121212] border border-[#2a2a2a] rounded px-2.5 py-1.5 text-gray-200 outline-none"
                  >
                    {AVAILABLE_FONTS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Font Size & Weight */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-gray-400 block mb-1">Size (px)</label>
                    <input
                      type="number"
                      min="16"
                      max="180"
                      value={selectedClip.textConfig.fontSize}
                      onChange={(e) => onUpdateText(selectedClip.id, { fontSize: parseInt(e.target.value) || 56 })}
                      className="w-full bg-[#121212] border border-[#2a2a2a] rounded px-2 py-1 text-gray-200 font-mono"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-gray-400 block mb-1">Weight</label>
                    <select
                      value={selectedClip.textConfig.fontWeight}
                      onChange={(e) =>
                        onUpdateText(selectedClip.id, {
                          fontWeight: e.target.value as '400' | '600' | '700' | '900',
                        })
                      }
                      className="w-full bg-[#121212] border border-[#2a2a2a] rounded px-2 py-1 text-gray-200 outline-none"
                    >
                      <option value="400">Regular (400)</option>
                      <option value="600">Semi-Bold (600)</option>
                      <option value="700">Bold (700)</option>
                      <option value="900">Black (900)</option>
                    </select>
                  </div>
                </div>

                {/* Alignment */}
                <div>
                  <label className="text-[11px] text-gray-400 block mb-1">Alignment</label>
                  <div className="grid grid-cols-3 gap-1 bg-[#121212] p-1 rounded border border-[#2a2a2a]">
                    {(['left', 'center', 'right'] as const).map((align) => (
                      <button
                        key={align}
                        onClick={() => onUpdateText(selectedClip.id, { textAlign: align })}
                        className={`py-1 rounded flex justify-center ${
                          selectedClip.textConfig?.textAlign === align
                            ? 'bg-[#252525] text-white shadow-sm'
                            : 'text-gray-400 hover:text-gray-200'
                        }`}
                      >
                        {align === 'left' ? (
                          <AlignLeft className="w-3.5 h-3.5" />
                        ) : align === 'center' ? (
                          <AlignCenter className="w-3.5 h-3.5" />
                        ) : (
                          <AlignRight className="w-3.5 h-3.5" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color & Background Pill */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-gray-400 block mb-1">Text Color</label>
                    <div className="flex items-center gap-1.5 bg-[#121212] p-1 rounded border border-[#2a2a2a]">
                      <input
                        type="color"
                        value={selectedClip.textConfig.color}
                        onChange={(e) => onUpdateText(selectedClip.id, { color: e.target.value })}
                        className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                      />
                      <span className="font-mono text-[10px] text-gray-300 truncate">
                        {selectedClip.textConfig.color}
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] text-gray-400 block mb-1">Pill Background</label>
                    <div className="flex items-center gap-1.5 bg-[#121212] p-1 rounded border border-[#2a2a2a]">
                      <button
                        onClick={() =>
                          onUpdateText(selectedClip.id, {
                            backgroundColor:
                              selectedClip.textConfig?.backgroundColor === 'transparent'
                                ? 'rgba(0, 0, 0, 0.75)'
                                : 'transparent',
                          })
                        }
                        className="text-[10px] text-blue-400 hover:underline px-1 py-1 font-mono"
                      >
                        {selectedClip.textConfig.backgroundColor === 'transparent' ? 'Add Box' : 'Remove'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Shadow & Outline toggles */}
                <div className="flex items-center gap-4 pt-1">
                  <label className="flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedClip.textConfig.shadow}
                      onChange={(e) => onUpdateText(selectedClip.id, { shadow: e.target.checked })}
                      className="accent-amber-500"
                    />
                    <span>Drop Shadow</span>
                  </label>

                  <label className="flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedClip.textConfig.stroke}
                      onChange={(e) => onUpdateText(selectedClip.id, { stroke: e.target.checked })}
                      className="accent-amber-500"
                    />
                    <span>Outline Stroke</span>
                  </label>
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 2: TRANSITIONS */}
        {activeTab === 'transitions' && (
          <div className="space-y-4">
            {/* In Transition */}
            <div className="space-y-2 bg-[#141414] p-3 rounded-lg border border-[#2a2a2a]">
              <span className="text-gray-300 font-semibold block">In-Transition (Start)</span>
              <select
                value={selectedClip.transitionIn?.type || 'none'}
                onChange={(e) =>
                  onUpdateTransition(selectedClip.id, 'in', e.target.value as TransitionType, selectedClip.transitionIn?.duration || 0.8)
                }
                className="w-full bg-[#1e1e1e] border border-[#2a2a2a] rounded px-2.5 py-1.5 text-gray-200 outline-none"
              >
                {TRANSITION_TYPES_IN.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>

              {selectedClip.transitionIn && selectedClip.transitionIn.type !== 'none' && (
                <div>
                  <div className="flex justify-between text-[11px] text-gray-400 mb-1">
                    <span>Duration</span>
                    <span className="font-mono">{(selectedClip.transitionIn.duration || 0.8).toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min="0.2"
                    max="2.5"
                    step="0.1"
                    value={selectedClip.transitionIn.duration || 0.8}
                    onChange={(e) =>
                      onUpdateTransition(selectedClip.id, 'in', selectedClip.transitionIn!.type, parseFloat(e.target.value))
                    }
                    className="w-full h-1 bg-[#2a2a2a] accent-blue-500 cursor-pointer"
                  />
                </div>
              )}
            </div>

            {/* Out Transition */}
            <div className="space-y-2 bg-[#141414] p-3 rounded-lg border border-[#2a2a2a]">
              <span className="text-gray-300 font-semibold block">Out-Transition (End)</span>
              <select
                value={selectedClip.transitionOut?.type || 'none'}
                onChange={(e) =>
                  onUpdateTransition(selectedClip.id, 'out', e.target.value as TransitionType, selectedClip.transitionOut?.duration || 0.8)
                }
                className="w-full bg-[#1e1e1e] border border-[#2a2a2a] rounded px-2.5 py-1.5 text-gray-200 outline-none"
              >
                {TRANSITION_TYPES_OUT.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>

              {selectedClip.transitionOut && selectedClip.transitionOut.type !== 'none' && (
                <div>
                  <div className="flex justify-between text-[11px] text-gray-400 mb-1">
                    <span>Duration</span>
                    <span className="font-mono">{(selectedClip.transitionOut.duration || 0.8).toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min="0.2"
                    max="2.5"
                    step="0.1"
                    value={selectedClip.transitionOut.duration || 0.8}
                    onChange={(e) =>
                      onUpdateTransition(selectedClip.id, 'out', selectedClip.transitionOut!.type, parseFloat(e.target.value))
                    }
                    className="w-full h-1 bg-[#2a2a2a] accent-blue-500 cursor-pointer"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: AUDIO CONTROLS */}
        {activeTab === 'audio' && (
          <div className="space-y-3">
            <span className="text-gray-300 font-semibold flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              Clip Audio Mixer
            </span>

            {/* Volume */}
            <div>
              <div className="flex justify-between text-[11px] text-gray-400 mb-1">
                <span>Volume</span>
                <span className="font-mono">{Math.round((selectedClip.audio.volume || 1) * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="2"
                step="0.05"
                value={selectedClip.audio.volume ?? 1}
                onChange={(e) => onUpdateAudio(selectedClip.id, { volume: parseFloat(e.target.value) })}
                className="w-full h-1 bg-[#2a2a2a] accent-emerald-500 cursor-pointer"
              />
            </div>

            {/* Fade In */}
            <div>
              <div className="flex justify-between text-[11px] text-gray-400 mb-1">
                <span>Fade In</span>
                <span className="font-mono">{(selectedClip.audio.fadeIn || 0).toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min="0"
                max="5"
                step="0.2"
                value={selectedClip.audio.fadeIn || 0}
                onChange={(e) => onUpdateAudio(selectedClip.id, { fadeIn: parseFloat(e.target.value) })}
                className="w-full h-1 bg-[#2a2a2a] accent-emerald-500 cursor-pointer"
              />
            </div>

            {/* Fade Out */}
            <div>
              <div className="flex justify-between text-[11px] text-gray-400 mb-1">
                <span>Fade Out</span>
                <span className="font-mono">{(selectedClip.audio.fadeOut || 0).toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min="0"
                max="5"
                step="0.2"
                value={selectedClip.audio.fadeOut || 0}
                onChange={(e) => onUpdateAudio(selectedClip.id, { fadeOut: parseFloat(e.target.value) })}
                className="w-full h-1 bg-[#2a2a2a] accent-emerald-500 cursor-pointer"
              />
            </div>

            {/* Mute toggle */}
            <div className="pt-2">
              <label className="flex items-center gap-2 text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedClip.audio.muted}
                  onChange={(e) => onUpdateAudio(selectedClip.id, { muted: e.target.checked })}
                  className="accent-emerald-500"
                />
                <span>Mute this clip</span>
              </label>
            </div>

            {/* Separate Audio Track Button */}
            {selectedClip.type === 'video' && onSeparateAudio && (
              <div className="pt-3 border-t border-[#2a2a2a]">
                <button
                  id="btn-inspector-separate-audio"
                  onClick={() => onSeparateAudio(selectedClip.id)}
                  className="w-full py-2 px-3 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 rounded-lg flex items-center justify-center gap-2 text-xs font-semibold transition-colors"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Extract / Separate Audio Track</span>
                </button>
                <p className="text-[10px] text-gray-500 mt-1.5 leading-relaxed">
                  Creates an independent, editable audio track linked to this video clip.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

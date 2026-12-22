import React from 'react';
import {
  Film,
  Undo2,
  Redo2,
  Download,
  Keyboard,
  RotateCcw,
  Sparkles,
  Monitor,
  Smartphone,
  Square,
  Clapperboard,
  FilePlus,
  Save,
  FolderOpen,
  FileCode2,
  Home,
  PlayCircle,
  LayoutGrid,
  Loader2,
  LogOut,
} from 'lucide-react';
import { ProjectSettings } from '../../types';
import { RESOLUTION_PRESETS } from '../../constants/presets';

interface HeaderProps {
  settings: ProjectSettings;
  onUpdateSettings: (partial: Partial<ProjectSettings>) => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenExport: () => void;
  onExportJson: () => void;
  onSaveToGallery: () => void;
  isSavingToGallery?: boolean;
  onOpenShortcuts: () => void;
  onResetDemo: () => void;
  onLoadBlankProject: () => void;
  onOpenProjectManager: (tab?: 'save' | 'load') => void;
  onQuickSave: () => void;
  onNavigate?: (path: string) => void;
  onLogout?: () => void;
  isLoadingSamples: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  settings,
  onUpdateSettings,
  onUndo,
  onRedo,
  onOpenExport,
  onExportJson,
  onSaveToGallery,
  isSavingToGallery = false,
  onOpenShortcuts,
  onResetDemo,
  onLoadBlankProject,
  onOpenProjectManager,
  onQuickSave,
  onNavigate,
  onLogout,
  isLoadingSamples,
}) => {
  const currentPreset = RESOLUTION_PRESETS.find((p) => p.id === settings.presetId) || RESOLUTION_PRESETS[0];

  const getPresetIcon = (category: string) => {
    switch (category) {
      case 'Vertical':
        return <Smartphone className="w-3.5 h-3.5" />;
      case 'Square':
        return <Square className="w-3.5 h-3.5" />;
      case 'Cinema':
        return <Clapperboard className="w-3.5 h-3.5" />;
      default:
        return <Monitor className="w-3.5 h-3.5" />;
    }
  };

  return (
    <header
      id="app-header"
      className="h-14 bg-[#181818] border-b border-[#2a2a2a] px-3 flex items-center justify-between gap-2 select-none z-30 shrink-0 overflow-x-auto"
    >
      {/* Brand, Navigation & Project Title */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate?.('/')}
          className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white px-2.5 py-1.5 rounded-md shadow-sm font-semibold text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          title="Back to Home Landing Page"
        >
          <Home className="w-3.5 h-3.5 text-blue-100" />
          <span>Studio</span>
        </button>

        {onNavigate && (
          <div className="hidden xl:flex items-center bg-[#222222] border border-[#2a2a2a] rounded-md p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/player')}
              className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-300 hover:text-white hover:bg-[#2e2e2e] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Open JSON Video Player"
            >
              <PlayCircle className="w-3.5 h-3.5 text-blue-400" />
              <span>Player</span>
            </button>
            <div className="w-[1px] h-3.5 bg-[#333333] mx-0.5" />
            <button
              type="button"
              onClick={() => onNavigate('/gallery')}
              className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-300 hover:text-white hover:bg-[#2e2e2e] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Open Server Gallery"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-emerald-400" />
              <span>Gallery</span>
            </button>
          </div>
        )}

        <input
          id="project-title-input"
          type="text"
          value={settings.title}
          onChange={(e) => onUpdateSettings({ title: e.target.value })}
          className="bg-transparent hover:bg-[#222222] focus:bg-[#222222] px-2 py-1 rounded-md text-sm font-medium text-gray-200 focus:text-white outline-none border border-transparent focus:border-[#333333] transition-colors w-40 truncate"
          title="Click to rename project"
        />
      </div>

      {/* Center Tools: Preset Selector & Undo/Redo */}
      <div className="flex items-center gap-2">
        {/* Preset Selector Dropdown */}
        <div className="flex items-center bg-[#222222] border border-[#2a2a2a] rounded-md px-2.5 py-1 text-xs text-gray-300">
          <span className="text-gray-400 mr-2 flex items-center gap-1">
            {getPresetIcon(currentPreset.category)}
            Ratio:
          </span>
          <select
            id="resolution-preset-select"
            value={settings.presetId}
            onChange={(e) => onUpdateSettings({ presetId: e.target.value })}
            className="bg-transparent text-gray-200 font-medium outline-none cursor-pointer pr-1"
          >
            {RESOLUTION_PRESETS.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#1e1e1e] text-gray-200">
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Undo / Redo */}
        <div className="flex items-center bg-[#222222] border border-[#2a2a2a] rounded-md p-0.5">
          <button
            id="btn-undo"
            onClick={onUndo}
            title="Undo (Ctrl+Z)"
            className="p-1.5 hover:bg-[#2e2e2e] text-gray-400 hover:text-gray-200 rounded transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            id="btn-redo"
            onClick={onRedo}
            title="Redo (Ctrl+Y)"
            className="p-1.5 hover:bg-[#2e2e2e] text-gray-400 hover:text-gray-200 rounded transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Project Templates: Blank Project or Demo Project */}
        <div className="flex items-center bg-[#222222] border border-[#2a2a2a] rounded-md p-0.5">
          <button
            id="btn-blank-project"
            onClick={onLoadBlankProject}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-gray-300 hover:text-white hover:bg-[#2e2e2e] rounded transition-colors"
            title="Start a fresh blank project (empty timeline and media library)"
          >
            <FilePlus className="w-3.5 h-3.5 text-blue-400" />
            <span>Blank</span>
          </button>

          <div className="w-[1px] h-3.5 bg-[#333333] mx-0.5" />

          <button
            id="btn-reload-demo"
            onClick={onResetDemo}
            disabled={isLoadingSamples}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-gray-300 hover:text-white hover:bg-[#2e2e2e] rounded transition-colors"
            title="Load demo project with sample clips & tracks"
          >
            <Sparkles className={`w-3.5 h-3.5 text-amber-400 ${isLoadingSamples ? 'animate-spin' : ''}`} />
            <span>Demo</span>
          </button>
        </div>

        {/* Local Storage: Save & Projects */}
        <div className="flex items-center bg-[#222222] border border-[#2a2a2a] rounded-md p-0.5">
          <button
            id="btn-save-project"
            onClick={onQuickSave}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-gray-300 hover:text-white hover:bg-[#2e2e2e] rounded transition-colors"
            title="Save Project to Local Storage (Ctrl+S)"
          >
            <Save className="w-3.5 h-3.5 text-emerald-400" />
            <span>Save</span>
          </button>

          <div className="w-[1px] h-3.5 bg-[#333333] mx-0.5" />

          <button
            id="btn-open-projects"
            onClick={() => onOpenProjectManager('load')}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-gray-300 hover:text-white hover:bg-[#2e2e2e] rounded transition-colors"
            title="Open / Load Projects from Local Storage"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
            <span>Projects</span>
          </button>
        </div>
      </div>

      {/* Right Actions: Shortcuts, Export JSON & Export Video */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          id="btn-shortcuts"
          onClick={onOpenShortcuts}
          className="flex items-center gap-1.5 text-xs text-gray-300 hover:text-white hover:bg-[#282828] px-2.5 py-1.5 rounded-md border border-[#2a2a2a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Keyboard Shortcuts"
        >
          <Keyboard className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Shortcuts</span>
        </button>

        <button
          id="btn-save-to-gallery"
          onClick={onSaveToGallery}
          disabled={isSavingToGallery}
          className="flex items-center gap-1.5 bg-[#222222] hover:bg-[#2b2b2b] disabled:opacity-60 text-gray-100 hover:text-white text-xs font-semibold px-3 py-1.5 rounded-md border border-[#363636] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Save project JSON directly to the Server Gallery"
        >
          {isSavingToGallery ? (
            <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
          ) : (
            <LayoutGrid className="w-3.5 h-3.5 text-emerald-400" />
          )}
          <span>{isSavingToGallery ? 'Saving...' : 'Save to Gallery'}</span>
        </button>

        <button
          id="btn-export-json"
          onClick={onExportJson}
          className="flex items-center gap-1.5 bg-[#222222] hover:bg-[#2b2b2b] text-gray-100 hover:text-white text-xs font-semibold px-3 py-1.5 rounded-md border border-[#363636] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Export project edit decisions & source URLs as a JSON file (no embedded media)"
        >
          <FileCode2 className="w-3.5 h-3.5 text-blue-400" />
          <span>Export JSON</span>
        </button>

        <button
          id="btn-export-video"
          onClick={onOpenExport}
          className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold px-3.5 py-1.5 rounded-md shadow-md shadow-blue-950/40 hover:shadow-blue-900/50 transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Video</span>
        </button>

        {onLogout && (
          <button
            id="btn-editor-logout"
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1.5 text-xs text-gray-300 hover:text-white hover:bg-[#282828] px-2.5 py-1.5 rounded-md border border-[#2a2a2a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Log out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">Log Out</span>
          </button>
        )}
      </div>
    </header>
  );
};

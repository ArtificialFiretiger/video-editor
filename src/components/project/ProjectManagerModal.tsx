import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  FolderOpen,
  Save,
  Copy,
  Trash2,
  Download,
  Upload,
  Clock,
  Film,
  CheckCircle2,
  AlertCircle,
  FileText,
  Search,
  Check,
} from 'lucide-react';
import { ProjectSettings, TimelineClip, TimelineTrack, MediaItem, ProjectData } from '../../types';
import { SavedProjectMeta, exportProjectAsJSON, importProjectFromJSON } from '../../services/storage';
import { formatDuration } from '../../utils/timeFormat';

interface ProjectManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ProjectSettings;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  mediaLibrary: MediaItem[];
  onSaveCurrentProject: (customTitle?: string) => SavedProjectMeta;
  onLoadProject: (id: string) => Promise<boolean>;
  onLoadProjectData: (data: ProjectData) => Promise<void>;
  onDeleteProject: (id: string) => void;
  getSavedProjects: () => SavedProjectMeta[];
}

export const ProjectManagerModal: React.FC<ProjectManagerModalProps> = ({
  isOpen,
  onClose,
  settings,
  tracks,
  clips,
  mediaLibrary,
  onSaveCurrentProject,
  onLoadProject,
  onLoadProjectData,
  onDeleteProject,
  getSavedProjects,
}) => {
  const [activeTab, setActiveTab] = useState<'save' | 'load'>('load');
  const [projectTitleInput, setProjectTitleInput] = useState(settings.title || 'Untitled Video Project');
  const [searchQuery, setSearchQuery] = useState('');
  const [savedProjects, setSavedProjects] = useState<SavedProjectMeta[]>([]);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Refresh saved projects list whenever modal opens or tab changes
  useEffect(() => {
    if (isOpen) {
      setSavedProjects(getSavedProjects());
      setProjectTitleInput(settings.title || 'Untitled Video Project');
      setSaveSuccessMsg(null);
      setConfirmDeleteId(null);
      setImportError(null);
    }
  }, [isOpen, settings.title, getSavedProjects]);

  if (!isOpen) return null;

  const handleSave = (asNewCopy: boolean = false) => {
    const title = projectTitleInput.trim() || 'Untitled Video Project';
    const finalTitle = asNewCopy ? `${title} (Copy)` : title;
    
    // Save to local storage
    const meta = onSaveCurrentProject(finalTitle);
    setSavedProjects(getSavedProjects());
    setSaveSuccessMsg(asNewCopy ? `Saved as new copy: "${meta.title}"` : `Project "${meta.title}" saved to Local Storage!`);

    setTimeout(() => {
      setSaveSuccessMsg(null);
    }, 4000);
  };

  const handleLoad = async (id: string) => {
    const success = await onLoadProject(id);
    if (success) {
      onClose();
    }
  };

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirmDeleteId === id) {
      onDeleteProject(id);
      setSavedProjects(getSavedProjects());
      setConfirmDeleteId(null);
    } else {
      setConfirmDeleteId(id);
      setTimeout(() => {
        setConfirmDeleteId((curr) => (curr === id ? null : curr));
      }, 4000);
    }
  };

  const handleExportJSON = (e: React.MouseEvent) => {
    e.stopPropagation();
    const currentData: ProjectData = {
      settings: { ...settings, title: projectTitleInput.trim() || settings.title },
      tracks,
      clips,
      mediaLibrary,
    };
    exportProjectAsJSON(currentData);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        const projectData = importProjectFromJSON(text);
        
        // Save to local storage
        onSaveCurrentProject(projectData.settings.title);
        await onLoadProjectData(projectData);
        setSavedProjects(getSavedProjects());
        setImportError(null);
        onClose();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Invalid project file format';
        setImportError(msg);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filteredProjects = savedProjects.filter((p) =>
    p.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const formatTimestamp = (ms: number) => {
    try {
      const date = new Date(ms);
      return date.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return 'Unknown date';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div
        id="project-manager-modal"
        className="w-full max-w-2xl bg-[#1a1a1a] border border-[#2d2d2d] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#282828] bg-[#161616]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-950/60 border border-blue-800/60 flex items-center justify-center text-blue-400">
              <FolderOpen className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white tracking-wide">Project Manager</h2>
              <p className="text-[11px] text-gray-400">Store and load video projects from browser Local Storage</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-[#252525] rounded-lg transition-colors"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs Bar */}
        <div className="flex items-center justify-between px-5 py-2.5 bg-[#141414] border-b border-[#242424]">
          <div className="flex gap-1.5">
            <button
              onClick={() => setActiveTab('load')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'load'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-[#222222]'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Saved Projects ({savedProjects.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('save')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'save'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-[#222222]'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Current Project</span>
            </button>
          </div>

          {/* Import file CTA */}
          <div>
            <input
              type="file"
              ref={fileInputRef}
              accept=".veproj,.json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 text-xs text-gray-300 hover:text-white bg-[#222222] hover:bg-[#2a2a2a] px-2.5 py-1.5 rounded-lg border border-[#333333] transition-colors"
              title="Import .veproj file from computer into Local Storage"
            >
              <Upload className="w-3.5 h-3.5 text-blue-400" />
              <span>Import File</span>
            </button>
          </div>
        </div>

        {/* Tab 1: Saved Projects (Load) */}
        {activeTab === 'load' && (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Search Filter */}
            <div className="relative">
              <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saved projects by title..."
                className="w-full bg-[#121212] border border-[#2c2c2c] rounded-lg pl-9 pr-4 py-2 text-xs text-gray-200 placeholder-gray-500 focus:outline-none focus:border-blue-500 transition-colors"
              />
            </div>

            {importError && (
              <div className="p-3 bg-red-950/40 border border-red-800/60 rounded-lg flex items-center gap-2.5 text-xs text-red-300">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{importError}</span>
              </div>
            )}

            {/* List of Projects */}
            {filteredProjects.length === 0 ? (
              <div className="py-12 px-4 text-center rounded-xl border border-dashed border-[#2c2c2c] bg-[#141414]/50">
                <FileText className="w-8 h-8 text-gray-600 mx-auto mb-2" />
                <p className="text-sm font-medium text-gray-300">
                  {searchQuery ? 'No matching saved projects found' : 'No saved projects in Local Storage yet'}
                </p>
                <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                  {searchQuery
                    ? 'Try adjusting your search query or clear the filter.'
                    : 'Save your current video project to easily switch between different editing timelines.'}
                </p>
                {!searchQuery && (
                  <button
                    onClick={() => setActiveTab('save')}
                    className="mt-4 inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium px-3.5 py-2 rounded-lg transition-colors shadow-sm"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Current Project Now</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5">
                {filteredProjects.map((proj) => {
                  const isCurrentActive = proj.id === settings.id;
                  const isConfirmingDelete = confirmDeleteId === proj.id;

                  return (
                    <div
                      key={proj.id}
                      className={`p-3.5 rounded-xl border transition-all flex items-center justify-between group ${
                        isCurrentActive
                          ? 'bg-blue-950/20 border-blue-800/40'
                          : 'bg-[#141414] hover:bg-[#1a1a1a] border-[#262626] hover:border-[#333333]'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1 pr-3">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                            isCurrentActive
                              ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                              : 'bg-[#222222] text-gray-400 border border-[#2e2e2e]'
                          }`}
                        >
                          <Film className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <h3 className="text-xs font-semibold text-gray-200 truncate">{proj.title}</h3>
                            {isCurrentActive && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-900/50 text-blue-300 border border-blue-700/50">
                                Active
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3 mt-1.5 text-[11px] text-gray-400">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3 text-gray-500" />
                              {formatTimestamp(proj.lastModified)}
                            </span>
                            <span>•</span>
                            <span>{proj.width}×{proj.height}</span>
                            <span>•</span>
                            <span>{formatDuration(proj.duration)}</span>
                            <span>•</span>
                            <span>{proj.clipCount} {proj.clipCount === 1 ? 'clip' : 'clips'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => handleLoad(proj.id)}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-medium transition-colors shadow-sm"
                        >
                          Load
                        </button>

                        <button
                          onClick={(e) => handleDelete(proj.id, e)}
                          className={`p-1.5 rounded-lg text-xs transition-colors ${
                            isConfirmingDelete
                              ? 'bg-red-600 text-white hover:bg-red-500 px-2 flex items-center gap-1 font-medium'
                              : 'text-gray-400 hover:text-red-400 hover:bg-[#252525]'
                          }`}
                          title={isConfirmingDelete ? 'Click to permanently delete' : 'Delete from Local Storage'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {isConfirmingDelete && <span>Confirm</span>}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Save Current Project */}
        {activeTab === 'save' && (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {saveSuccessMsg && (
              <div className="p-3 bg-emerald-950/40 border border-emerald-800/60 rounded-lg flex items-center gap-2.5 text-xs text-emerald-300 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{saveSuccessMsg}</span>
              </div>
            )}

            {/* Current Project Snapshot Details */}
            <div className="p-4 bg-[#141414] border border-[#282828] rounded-xl space-y-3">
              <h3 className="text-xs font-semibold text-gray-300">Current Workspace Details</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-2.5 rounded-lg bg-[#1a1a1a] border border-[#2a2a2a]">
                  <p className="text-[10px] text-gray-500 uppercase tracking-wider">Duration</p>
                  <p className="font-semibold text-gray-200 mt-0.5">{formatDuration(settings.duration)}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-[#1a1a1a] border border-[#2a2a2a]">
                  <p className="text-[10px] text-gray-500 uppercase tracking-wider">Resolution</p>
                  <p className="font-semibold text-gray-200 mt-0.5">{settings.width}×{settings.height}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-[#1a1a1a] border border-[#2a2a2a]">
                  <p className="text-[10px] text-gray-500 uppercase tracking-wider">Clips</p>
                  <p className="font-semibold text-gray-200 mt-0.5">{clips.length} on timeline</p>
                </div>
                <div className="p-2.5 rounded-lg bg-[#1a1a1a] border border-[#2a2a2a]">
                  <p className="text-[10px] text-gray-500 uppercase tracking-wider">Media Assets</p>
                  <p className="font-semibold text-gray-200 mt-0.5">{mediaLibrary.length} imported</p>
                </div>
              </div>
            </div>

            {/* Title Input Form */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-gray-300">
                Project Name
              </label>
              <input
                type="text"
                value={projectTitleInput}
                onChange={(e) => setProjectTitleInput(e.target.value)}
                placeholder="Enter project name..."
                className="w-full bg-[#121212] border border-[#2d2d2d] rounded-lg px-3.5 py-2 text-xs text-gray-100 placeholder-gray-500 focus:outline-none focus:border-blue-500 transition-colors"
              />
              <p className="text-[11px] text-gray-500">
                This project will be stored locally inside this browser's Local Storage cache.
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-2">
              <button
                id="btn-save-confirm"
                onClick={() => handleSave(false)}
                className="w-full sm:flex-1 bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save to Local Storage</span>
              </button>

              <button
                id="btn-save-copy-confirm"
                onClick={() => handleSave(true)}
                className="w-full sm:w-auto bg-[#222222] hover:bg-[#2a2a2a] text-gray-200 font-medium text-xs py-2.5 px-3.5 rounded-lg border border-[#333333] transition-colors flex items-center justify-center gap-1.5"
                title="Save as a new separate project snapshot"
              >
                <Copy className="w-3.5 h-3.5 text-blue-400" />
                <span>Save as Copy</span>
              </button>

              <button
                onClick={handleExportJSON}
                className="w-full sm:w-auto bg-[#222222] hover:bg-[#2a2a2a] text-gray-200 font-medium text-xs py-2.5 px-3.5 rounded-lg border border-[#333333] transition-colors flex items-center justify-center gap-1.5"
                title="Download edit decisions & source URLs as JSON (no embedded media)"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                <span>Export JSON</span>
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-[#242424] bg-[#141414]">
          <span className="text-[11px] text-gray-500">
            Storage Engine: LocalStorage & IndexedDB
          </span>
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-gray-300 hover:text-white bg-[#222222] hover:bg-[#282828] rounded-lg border border-[#2e2e2e] transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { X, Keyboard, Command } from 'lucide-react';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { key: 'Space', desc: 'Play / Pause playback' },
  { key: 'S', desc: 'Split clip at playhead position' },
  { key: 'Ctrl + S / ⌘S', desc: 'Save project to Local Storage' },
  { key: 'Ctrl + O / ⌘O', desc: 'Open saved projects manager' },
  { key: 'Delete / Backspace', desc: 'Delete selected clip' },
  { key: 'Ctrl + D / ⌘D', desc: 'Duplicate selected clip' },
  { key: '← / →', desc: 'Step 1 frame backward / forward' },
  { key: 'Home / End', desc: 'Jump to timeline start / end' },
  { key: 'J / K / L', desc: 'Shuttle rewind / pause / fast-forward' },
  { key: 'Ctrl + Z / ⌘Z', desc: 'Undo last change' },
  { key: 'Ctrl + Y / ⌘⇧Z', desc: 'Redo change' },
  { key: 'M', desc: 'Toggle audio track mute' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      id="shortcuts-modal"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-none"
    >
      <div className="bg-[#181818] border border-[#2a2a2a] rounded-xl max-w-md w-full overflow-hidden shadow-2xl flex flex-col">
        {/* Header */}
        <div className="h-12 border-b border-[#2a2a2a] px-4 flex items-center justify-between bg-[#141414]">
          <div className="flex items-center gap-2 text-gray-100 font-bold text-xs">
            <Keyboard className="w-4 h-4 text-blue-400" />
            <span>Keyboard Shortcuts</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 hover:bg-[#252525] text-gray-400 hover:text-white rounded transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Shortcuts List */}
        <div className="p-4 space-y-2 max-h-96 overflow-y-auto">
          {SHORTCUTS.map((item, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between py-1.5 border-b border-[#2a2a2a]/60 last:border-0 text-xs"
            >
              <span className="text-gray-300">{item.desc}</span>
              <kbd className="font-mono bg-[#121212] border border-[#2a2a2a] px-2 py-0.5 rounded text-gray-200 text-[11px] shadow-sm">
                {item.key}
              </kbd>
            </div>
          ))}
        </div>

        <div className="p-3 bg-[#141414] border-t border-[#2a2a2a] text-center">
          <button
            onClick={onClose}
            className="w-full py-2 bg-[#252525] hover:bg-[#303030] text-gray-200 font-medium text-xs rounded-lg transition-colors border border-[#2a2a2a]"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};

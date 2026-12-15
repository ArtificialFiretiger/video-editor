import React from 'react';
import { Type, Plus, Sparkles } from 'lucide-react';

interface TextTemplatesProps {
  onAddTextClip: (text: string, position?: 'top' | 'center' | 'bottom') => void;
}

const TEMPLATES = [
  {
    id: 'cinema-title',
    name: 'Cinematic Title',
    desc: 'Bold centered title for opening intros',
    text: 'FUTURE OF VIDEO',
    position: 'center' as const,
    badge: 'Opening',
    color: 'from-amber-500 to-orange-500',
  },
  {
    id: 'lower-third',
    name: 'Modern Lower-Third',
    desc: 'Name & role badge for interviews/vlogs',
    text: 'ALEX RIVERA\nLead Creative Director',
    position: 'bottom' as const,
    badge: 'Subtitle',
    color: 'from-sky-500 to-indigo-500',
  },
  {
    id: 'captions',
    name: 'Viral TikTok Captions',
    desc: 'High contrast bottom subtitle block',
    text: 'SUBSCRIBE FOR MORE EPISODES',
    position: 'bottom' as const,
    badge: 'Social',
    color: 'from-pink-500 to-rose-500',
  },
  {
    id: 'header-banner',
    name: 'Top Header Banner',
    desc: 'Top-anchored alert / chapter title',
    text: 'CHAPTER 01: INTRODUCTION',
    position: 'top' as const,
    badge: 'Banner',
    color: 'from-emerald-500 to-teal-500',
  },
  {
    id: 'neon-glow',
    name: 'Neon Cyberpunk Text',
    desc: 'Futuristic glowing title',
    text: 'CYBER CITY 2099',
    position: 'center' as const,
    badge: 'Stylized',
    color: 'from-cyan-400 to-blue-600',
  },
];

export const TextTemplates: React.FC<TextTemplatesProps> = ({ onAddTextClip }) => {
  return (
    <div id="text-templates-panel" className="flex flex-col h-full bg-[#181818] border-r border-[#2a2a2a] select-none p-3 overflow-y-auto">
      <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#2a2a2a]">
        <div className="flex items-center gap-2">
          <Type className="w-4 h-4 text-amber-400" />
          <h3 className="text-xs font-bold text-gray-200 uppercase tracking-wider">Titles & Text</h3>
        </div>
        <button
          onClick={() => onAddTextClip('SAMPLE TEXT', 'center')}
          className="text-xs bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 px-2 py-1 rounded-md flex items-center gap-1 border border-amber-500/40 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Quick Text</span>
        </button>
      </div>

      <div className="flex flex-col gap-2.5">
        {TEMPLATES.map((tmpl) => (
          <div
            key={tmpl.id}
            className="group bg-[#1e1e1e] hover:bg-[#242424] border border-[#2a2a2a] hover:border-[#383838] rounded-lg p-3 transition-all flex flex-col justify-between"
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-semibold text-gray-200">{tmpl.name}</h4>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#141414] text-gray-400 border border-[#2a2a2a]">
                    {tmpl.badge}
                  </span>
                </div>
                <p className="text-[10px] text-gray-400 mt-0.5">{tmpl.desc}</p>
              </div>
            </div>

            {/* Visual Preview Pill */}
            <div className="my-2.5 p-2 bg-[#141414] rounded-md border border-[#2a2a2a] text-center font-bold text-xs text-white truncate tracking-wide">
              {tmpl.text.split('\n')[0]}
            </div>

            <button
              onClick={() => onAddTextClip(tmpl.text, tmpl.position)}
              className="w-full mt-1 py-1.5 bg-[#2a2a2a] hover:bg-blue-600 text-gray-200 hover:text-white rounded-md text-xs font-medium transition-colors flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add to Timeline</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

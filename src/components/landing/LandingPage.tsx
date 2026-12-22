import React, { useEffect, useState } from 'react';
import { ArrowRight, Film, Play, LayoutGrid, FileCode2 } from 'lucide-react';
import { SiteHeader } from '../layout/SiteHeader';
import { ServerProjectMeta } from '../../types';
import { apiListServerProjects } from '../../services/edlJson';
import { toAppHref } from '../../utils/routing';
import heroEditingSuiteImg from '../../../studio.jpg';
import cardPlayerCinemaImg from '../../../viewer.jpg';
import cardGalleryArchiveImg from '../../../editor.jpg';

interface LandingPageProps {
  onNavigate: (path: string) => void;
  isAuthenticated?: boolean;
  onOpenLogin?: () => void;
  onLogout?: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onNavigate,
  isAuthenticated = false,
  onOpenLogin,
  onLogout,
}) => {
  const [serverProjects, setServerProjects] = useState<ServerProjectMeta[]>([]);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [playerImgFailed, setPlayerImgFailed] = useState(false);
  const [galleryImgFailed, setGalleryImgFailed] = useState(false);

  useEffect(() => {
    apiListServerProjects()
      .then((list) => setServerProjects(list))
      .catch(() => {
        // Keep 0 count gracefully if server list unavailable
      });
  }, []);

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      <SiteHeader
        currentPath="/"
        onNavigate={onNavigate}
        primaryActionLabel="Open Video Editor"
        primaryActionPath="/editor"
        isAuthenticated={isAuthenticated}
        onOpenLogin={onOpenLogin}
        onLogout={onLogout}
      />

      <main className="flex-1">
        {/* Hero Split */}
        <section className="max-w-[1200px] mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            {/* Left Column: Proposition & Direct Editor / Player Links */}
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div>
                <p className="text-xs font-medium text-zinc-400 tracking-wide mb-4">
                  Browser Multi-Track Suite · Lightweight JSON Edit Decisions
                </p>
                <h1
                  className="font-['Outfit'] font-bold tracking-tight text-white leading-[1.08] mb-5"
                  style={{
                    fontSize: 'clamp(2.25rem, 4vw, 3.5rem)',
                    textWrap: 'balance',
                  }}
                >
                  Edit timelines, export clean JSON, and stream cuts anywhere.
                </h1>
                <p className="text-[15px] leading-relaxed text-zinc-400 max-w-xl mb-8">
                  Cut multi-track video, audio, transitions, and titles in the browser Video Editor. Export a compact JSON edit decision file with source URLs—zero embedded media—then upload and play it from the server-backed Video Player and Gallery.
                </p>

                {/* Primary & Secondary Workspace Links */}
                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={toAppHref('/editor')}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/editor');
                    }}
                    className="inline-flex items-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Film className="w-4 h-4" />
                    <span>Open Video Editor</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>

                  <a
                    href={toAppHref('/player')}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/player');
                    }}
                    className="inline-flex items-center gap-2 px-5 py-3 bg-[#141418] hover:bg-[#1c1c22] text-zinc-100 text-sm font-semibold rounded-lg border border-zinc-800 hover:border-zinc-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-4 h-4 text-blue-400" />
                    <span>Open Video Player</span>
                  </a>

                  <a
                    href={toAppHref('/gallery')}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/gallery');
                    }}
                    className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <LayoutGrid className="w-4 h-4 text-zinc-400" />
                    <span>Browse Gallery</span>
                  </a>
                </div>
              </div>

              <div className="mt-10 pt-6 border-t border-zinc-800/80 grid grid-cols-3 gap-6">
                <div>
                  <p className="font-mono tabular-nums text-lg font-semibold text-white">0 MB</p>
                  <p className="text-xs text-zinc-400 mt-1">Media stored in JSON exports</p>
                </div>
                <div>
                  <p className="font-mono tabular-nums text-lg font-semibold text-white">
                    {serverProjects.length}
                  </p>
                  <p className="text-xs text-zinc-400 mt-1">Projects in server gallery</p>
                </div>
                <div>
                  <p className="font-mono tabular-nums text-lg font-semibold text-white">60 FPS</p>
                  <p className="text-xs text-zinc-400 mt-1">Real-time canvas compositor</p>
                </div>
              </div>
            </div>

            {/* Right Column: Hero Visual */}
            <div className="lg:col-span-6">
              <div className="h-full min-h-[300px] lg:min-h-[420px] rounded-xl overflow-hidden border border-zinc-800 bg-[#121216] relative">
                {!heroImgFailed ? (
                  <img
                    src={heroEditingSuiteImg}
                    alt="Dark color grading and video editing workstation"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-zinc-900 to-zinc-950 text-zinc-400">
                    <Film className="w-10 h-10 mb-3 text-blue-500" />
                    <span className="text-sm font-medium text-zinc-200">Video Editor Suite</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 3-Step Workflow Section */}
        <section className="border-y border-zinc-800/80 bg-[#0d0d10]">
          <div className="max-w-[1200px] mx-auto px-6 py-12">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div>
                <h2 className="font-['Outfit'] text-base font-semibold text-white mb-2">
                  01. Edit & Export Project JSON
                </h2>
                <p className="text-sm leading-relaxed text-zinc-400">
                  Import clips via URL, trim and arrange cuts on multi-track layers, and export a clean JSON file holding only edit decisions and source URLs.
                </p>
              </div>
              <div>
                <h2 className="font-['Outfit'] text-base font-semibold text-white mb-2">
                  02. Upload JSON to the Player
                </h2>
                <p className="text-sm leading-relaxed text-zinc-400">
                  Drop any exported JSON file into the Video Player. The server stores the lightweight edit manifest permanently without duplicating heavy video files.
                </p>
              </div>
              <div>
                <h2 className="font-['Outfit'] text-base font-semibold text-white mb-2">
                  03. Stream from the Gallery
                </h2>
                <p className="text-sm leading-relaxed text-zinc-400">
                  Select any saved project in the Gallery to launch the Player, fetch the stored JSON, pull source media streams on demand, and play back in sync.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Destination Cards: Video Editor, Video Player, Gallery */}
        <section className="max-w-[1200px] mx-auto px-6 py-16">
          <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-['Outfit'] text-2xl font-bold tracking-tight text-white">
                Workspaces
              </h2>
              <p className="text-sm text-zinc-400 mt-1">
                Launch the timeline editor to author cuts, or open the player and gallery to review stored JSON projects.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Marquee Card: Video Player (with JSON upload & server storage) */}
            <div className="lg:col-span-7 bg-[#121216] border border-zinc-800 rounded-xl overflow-hidden flex flex-col">
              <div className="aspect-video w-full bg-zinc-950 overflow-hidden border-b border-zinc-800">
                {!playerImgFailed ? (
                  <img
                    src={cardPlayerCinemaImg}
                    alt="Screening room reference display playing edited footage"
                    referrerPolicy="no-referrer"
                    onError={() => setPlayerImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-zinc-900 text-zinc-400">
                    <Play className="w-9 h-9 mb-2 text-blue-400" />
                    <span className="text-sm font-medium text-zinc-200">JSON Video Player</span>
                  </div>
                )}
              </div>

              <div className="p-6 flex-1 flex flex-col justify-between gap-6">
                <div>
                  <div className="text-xs text-zinc-400 mb-2 flex items-center gap-2">
                    <span>Server-Backed Upload</span>
                    <span aria-hidden="true">·</span>
                    <span>Live URL Compositor</span>
                  </div>
                  <h3 className="font-['Outfit'] text-xl font-semibold text-white mb-2">
                    JSON Video Player
                  </h3>
                  <p className="text-sm text-zinc-400 leading-relaxed">
                    Upload a project JSON file to store it on the server, resolve remote video and audio source URLs automatically, and play back every cut, transition, and title overlay in real time.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('/player')}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Launch Video Player</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/editor')}
                    className="px-4 py-2 bg-[#1a1a20] hover:bg-[#23232b] text-zinc-200 text-xs font-medium rounded-lg border border-zinc-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Create & Export JSON in Editor</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Secondary Card: Server JSON Gallery */}
            <div className="lg:col-span-5 bg-[#121216] border border-zinc-800 rounded-xl overflow-hidden flex flex-col">
              <div className="aspect-video w-full bg-zinc-950 overflow-hidden border-b border-zinc-800">
                {!galleryImgFailed ? (
                  <img
                    src={cardGalleryArchiveImg}
                    alt="Director storyboard sheets and archive drives"
                    referrerPolicy="no-referrer"
                    onError={() => setGalleryImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-zinc-900 text-zinc-400">
                    <LayoutGrid className="w-9 h-9 mb-2 text-blue-400" />
                    <span className="text-sm font-medium text-zinc-200">Project Gallery</span>
                  </div>
                )}
              </div>

              <div className="p-6 flex-1 flex flex-col justify-between gap-6">
                <div>
                  <div className="text-xs text-zinc-400 mb-2 flex items-center gap-2">
                    <span className="font-mono tabular-nums">{serverProjects.length} stored files</span>
                    <span aria-hidden="true">·</span>
                    <span>Instant Stream Playback</span>
                  </div>
                  <h3 className="font-['Outfit'] text-xl font-semibold text-white mb-2">
                    Project Gallery
                  </h3>
                  <p className="text-sm text-zinc-400 leading-relaxed">
                    Browse every JSON edit list saved on the server. Click any project card to open the Player, pull its source media streams, and start playback immediately.
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('/gallery')}
                    className="px-4 py-2 bg-[#1a1a20] hover:bg-[#23232b] text-white text-xs font-semibold rounded-lg border border-zinc-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <LayoutGrid className="w-3.5 h-3.5 text-blue-400" />
                    <span>Open Gallery</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-800/80 py-8 px-6">
        <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <span>Video Editor Studio · Browser Timeline & JSON Playback</span>
          <div className="flex items-center gap-6">
            <a
              href={toAppHref('/editor')}
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/editor');
              }}
              className="hover:text-zinc-200 transition-colors"
            >
              Video Editor
            </a>
            <a
              href={toAppHref('/player')}
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/player');
              }}
              className="hover:text-zinc-200 transition-colors"
            >
              Video Player
            </a>
            <a
              href={toAppHref('/gallery')}
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/gallery');
              }}
              className="hover:text-zinc-200 transition-colors"
            >
              Gallery
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};

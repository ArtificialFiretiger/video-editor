import React from 'react';
import { LogIn, LogOut } from 'lucide-react';
import { toAppHref } from '../../utils/routing';

interface SiteHeaderProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  primaryActionLabel?: string;
  primaryActionPath?: string;
  isAuthenticated?: boolean;
  onOpenLogin?: () => void;
  onLogout?: () => void;
}

export const SiteHeader: React.FC<SiteHeaderProps> = ({
  currentPath,
  onNavigate,
  primaryActionLabel = 'Open Video Editor',
  primaryActionPath = '/editor',
  isAuthenticated = false,
  onOpenLogin,
  onLogout,
}) => {
  const isHome = currentPath === '/';
  const isEditor = currentPath.startsWith('/editor');
  const isPlayer = currentPath.startsWith('/player');
  const isGallery = currentPath.startsWith('/gallery');

  const navLinkClass = (active: boolean) =>
    `text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer pb-0.5 border-b ${
      active
        ? 'text-white border-blue-500'
        : 'text-zinc-400 border-transparent hover:text-zinc-100 hover:border-zinc-600'
    }`;

  const brandTarget = isAuthenticated ? '/' : '/gallery';

  return (
    <header className="sticky top-0 z-40 h-16 bg-[#09090b]/95 backdrop-blur border-b border-zinc-800/80">
      <div className="max-w-[1200px] mx-auto h-full px-6 flex items-center justify-between gap-8">
        {/* Zone 1: Single clean wordmark element */}
        <a
          href={toAppHref(brandTarget)}
          onClick={(e) => {
            e.preventDefault();
            onNavigate(brandTarget);
          }}
          className="font-['Outfit'] text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Video Editor Studio
        </a>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Main navigation">
          {isAuthenticated && (
            <>
              <a
                href={toAppHref('/')}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/');
                }}
                className={navLinkClass(isHome)}
              >
                Home
              </a>
              <a
                href={toAppHref('/editor')}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/editor');
                }}
                className={navLinkClass(isEditor)}
              >
                Video Editor
              </a>
              <a
                href={toAppHref('/player')}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/player');
                }}
                className={navLinkClass(isPlayer)}
              >
                Video Player
              </a>
            </>
          )}
          <a
            href={toAppHref('/gallery')}
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/gallery');
            }}
            className={navLinkClass(isGallery)}
          >
            Gallery
          </a>
        </nav>

        {/* Zone 3: Auth & primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {isAuthenticated ? (
            <>
              {onLogout && (
                <button
                  type="button"
                  id="btn-site-logout"
                  onClick={onLogout}
                  className="px-3 py-2 text-xs font-medium text-zinc-300 hover:text-white bg-[#141418] hover:bg-[#1e1e26] border border-zinc-800 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Log Out</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate(primaryActionPath)}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {primaryActionLabel}
              </button>
            </>
          ) : (
            <button
              type="button"
              id="btn-site-login"
              onClick={() => onOpenLogin?.()}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Log In</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        className="md:hidden flex items-center justify-center gap-5 px-4 py-2 bg-[#09090b] border-b border-zinc-800/80 text-xs"
        aria-label="Mobile navigation"
      >
        {isAuthenticated && (
          <>
            <a
              href={toAppHref('/')}
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/');
              }}
              className={navLinkClass(isHome)}
            >
              Home
            </a>
            <a
              href={toAppHref('/editor')}
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/editor');
              }}
              className={navLinkClass(isEditor)}
            >
              Video Editor
            </a>
            <a
              href={toAppHref('/player')}
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/player');
              }}
              className={navLinkClass(isPlayer)}
            >
              Player
            </a>
          </>
        )}
        <a
          href={toAppHref('/gallery')}
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/gallery');
          }}
          className={navLinkClass(isGallery)}
        >
          Gallery
        </a>
      </nav>
    </header>
  );
};

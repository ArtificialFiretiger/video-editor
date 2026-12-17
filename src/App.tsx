import React, { useState, useEffect, useCallback } from 'react';
import { LandingPage } from './components/landing/LandingPage';
import { EditorWorkspace } from './components/editor/EditorWorkspace';
import { EdlPlayerPage } from './components/player/EdlPlayerPage';
import { GalleryPage } from './components/gallery/GalleryPage';
import { ProjectData } from './types';
import { audioEngine } from './engine/AudioEngine';

function getCurrentLocation(): { pathname: string; search: string } {
  if (typeof window === 'undefined') {
    return { pathname: '/', search: '' };
  }
  return {
    pathname: window.location.pathname || '/',
    search: window.location.search || '',
  };
}

export default function App() {
  const [location, setLocation] = useState(getCurrentLocation);
  const [pendingEditorProject, setPendingEditorProject] = useState<ProjectData | null>(null);

  useEffect(() => {
    const handlePopState = () => {
      setLocation(getCurrentLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((target: string) => {
    if (target.startsWith('/player')) {
      try {
        audioEngine.getAudioContext().resume().catch(() => {});
      } catch {
        // Ignore AudioContext init error
      }
    }
    const url = new URL(target, window.location.origin);
    const fullPath = `${url.pathname}${url.search}`;
    if (`${window.location.pathname}${window.location.search}` !== fullPath) {
      window.history.pushState({}, '', fullPath);
    }
    setLocation({ pathname: url.pathname, search: url.search });
    window.scrollTo(0, 0);
  }, []);

  const handleOpenInEditor = useCallback(
    (projectData: ProjectData) => {
      setPendingEditorProject(projectData);
      navigate('/editor');
    },
    [navigate]
  );

  const normalizedPath =
    location.pathname.length > 1 && location.pathname.endsWith('/')
      ? location.pathname.slice(0, -1)
      : location.pathname;

  if (normalizedPath === '/editor') {
    return (
      <EditorWorkspace
        onNavigate={navigate}
        pendingProjectToLoad={pendingEditorProject}
        onClearPendingProject={() => setPendingEditorProject(null)}
      />
    );
  }

  if (normalizedPath === '/player' || normalizedPath.startsWith('/player/')) {
    const rawId = normalizedPath.startsWith('/player/')
      ? decodeURIComponent(normalizedPath.slice('/player/'.length))
      : undefined;
    const searchParams = new URLSearchParams(location.search);
    const autoPlayOnLoad = searchParams.get('autoplay') === '1';

    return (
      <EdlPlayerPage
        projectId={rawId || undefined}
        autoPlayOnLoad={autoPlayOnLoad}
        onNavigate={navigate}
        onOpenInEditor={handleOpenInEditor}
      />
    );
  }

  if (normalizedPath === '/gallery') {
    return <GalleryPage onNavigate={navigate} />;
  }

  return <LandingPage onNavigate={navigate} />;
}

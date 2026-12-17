import React, { useState, useEffect, useCallback } from 'react';
import { LandingPage } from './components/landing/LandingPage';
import { EditorWorkspace } from './components/editor/EditorWorkspace';
import { EdlPlayerPage } from './components/player/EdlPlayerPage';
import { GalleryPage } from './components/gallery/GalleryPage';
import { ProjectData } from './types';
import { audioEngine } from './engine/AudioEngine';
import {
  getRouteFromLocation,
  navigateToRoute,
  normalizeAppTarget,
} from './utils/routing';

export default function App() {
  const [location, setLocation] = useState(getRouteFromLocation);
  const [pendingEditorProject, setPendingEditorProject] = useState<ProjectData | null>(null);

  useEffect(() => {
    const handleRouteChange = () => {
      setLocation(getRouteFromLocation());
    };
    window.addEventListener('hashchange', handleRouteChange);
    window.addEventListener('popstate', handleRouteChange);
    return () => {
      window.removeEventListener('hashchange', handleRouteChange);
      window.removeEventListener('popstate', handleRouteChange);
    };
  }, []);

  const navigate = useCallback((target: string) => {
    const normalized = normalizeAppTarget(target);
    if (normalized.pathname.startsWith('/player')) {
      try {
        audioEngine.getAudioContext().resume().catch(() => {});
      } catch {
        // Ignore AudioContext init error
      }
    }
    const nextLoc = navigateToRoute(normalized.full);
    setLocation(nextLoc);
  }, []);

  const handleOpenInEditor = useCallback(
    (projectData: ProjectData) => {
      setPendingEditorProject(projectData);
      navigate('/editor');
    },
    [navigate]
  );

  const normalizedPath = location.pathname;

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
    return <GalleryPage onNavigate={navigate} onOpenInEditor={handleOpenInEditor} />;
  }

  return <LandingPage onNavigate={navigate} />;
}

import React, { useState, useEffect, useCallback } from 'react';
import { LandingPage } from './components/landing/LandingPage';
import { EditorWorkspace } from './components/editor/EditorWorkspace';
import { EdlPlayerPage } from './components/player/EdlPlayerPage';
import { GalleryPage } from './components/gallery/GalleryPage';
import { LoginModal } from './components/auth/LoginModal';
import { ProjectData } from './types';
import { audioEngine } from './engine/AudioEngine';
import { mediaPool } from './engine/mediaPool';
import { apiLogout } from './services/auth';
import {
  getRouteFromLocation,
  navigateToRoute,
  normalizeAppTarget,
} from './utils/routing';

export default function App() {
  const [location, setLocation] = useState(getRouteFromLocation);
  const [pendingEditorProject, setPendingEditorProject] = useState<ProjectData | null>(null);
  const [authUser, setAuthUser] = useState<string | null>(null);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [pendingRouteAfterLogin, setPendingRouteAfterLogin] = useState<string | null>(null);

  const isAuthenticated = Boolean(authUser);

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

  const handleOpenLogin = useCallback((redirectTo?: string) => {
    if (redirectTo) {
      setPendingRouteAfterLogin(redirectTo);
    }
    setIsLoginOpen(true);
  }, []);

  const handleLoginSuccess = useCallback(
    (username: string) => {
      setAuthUser(username);
      setIsLoginOpen(false);
      if (pendingRouteAfterLogin) {
        const dest = pendingRouteAfterLogin;
        setPendingRouteAfterLogin(null);
        navigate(dest);
      }
    },
    [pendingRouteAfterLogin, navigate]
  );

  const handleLogout = useCallback(() => {
    audioEngine.stopAll();
    mediaPool.pauseAll();
    void apiLogout();
    setAuthUser(null);
    setPendingEditorProject(null);
    setPendingRouteAfterLogin(null);
    navigate('/gallery');
  }, [navigate]);

  const handleOpenInEditor = useCallback(
    (projectData: ProjectData) => {
      if (!isAuthenticated) {
        setPendingEditorProject(projectData);
        handleOpenLogin('/editor');
        return;
      }
      setPendingEditorProject(projectData);
      navigate('/editor');
    },
    [isAuthenticated, handleOpenLogin, navigate]
  );

  const normalizedPath = location.pathname;

  // If an unauthenticated visitor hits /editor directly, open the login prompt and keep showing Gallery
  useEffect(() => {
    if (!isAuthenticated && normalizedPath === '/editor') {
      setPendingRouteAfterLogin('/editor');
      setIsLoginOpen(true);
    }
  }, [isAuthenticated, normalizedPath]);

  const renderContent = () => {
    if (normalizedPath === '/editor') {
      if (isAuthenticated) {
        return (
          <EditorWorkspace
            onNavigate={navigate}
            onLogout={handleLogout}
            pendingProjectToLoad={pendingEditorProject}
            onClearPendingProject={() => setPendingEditorProject(null)}
          />
        );
      }
      return (
        <GalleryPage
          onNavigate={navigate}
          onOpenInEditor={handleOpenInEditor}
          isAuthenticated={false}
          onOpenLogin={() => handleOpenLogin('/editor')}
          onLogout={handleLogout}
        />
      );
    }

    if (normalizedPath === '/player' || normalizedPath.startsWith('/player/')) {
      const rawId = normalizedPath.startsWith('/player/')
        ? decodeURIComponent(normalizedPath.slice('/player/'.length))
        : undefined;
      const searchParams = new URLSearchParams(location.search);
      const autoPlayOnLoad = searchParams.get('autoplay') === '1';

      if (!rawId && !isAuthenticated) {
        return (
          <GalleryPage
            onNavigate={navigate}
            onOpenInEditor={handleOpenInEditor}
            isAuthenticated={false}
            onOpenLogin={() => handleOpenLogin()}
            onLogout={handleLogout}
          />
        );
      }

      return (
        <EdlPlayerPage
          projectId={rawId || undefined}
          autoPlayOnLoad={autoPlayOnLoad}
          onNavigate={navigate}
          onOpenInEditor={handleOpenInEditor}
          isAuthenticated={isAuthenticated}
          onOpenLogin={() => handleOpenLogin()}
          onLogout={handleLogout}
        />
      );
    }

    if (normalizedPath === '/gallery' || !isAuthenticated) {
      return (
        <GalleryPage
          onNavigate={navigate}
          onOpenInEditor={handleOpenInEditor}
          isAuthenticated={isAuthenticated}
          onOpenLogin={() => handleOpenLogin()}
          onLogout={handleLogout}
        />
      );
    }

    return (
      <LandingPage
        onNavigate={navigate}
        isAuthenticated={isAuthenticated}
        onOpenLogin={() => handleOpenLogin()}
        onLogout={handleLogout}
      />
    );
  };

  return (
    <>
      {renderContent()}
      <LoginModal
        isOpen={isLoginOpen}
        onClose={() => {
          setIsLoginOpen(false);
          setPendingRouteAfterLogin(null);
        }}
        onSuccess={handleLoginSuccess}
      />
    </>
  );
}

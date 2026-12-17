import { useState, useEffect, useRef, useCallback } from 'react';
import {
  ProjectData,
  ProjectSettings,
  TimelineClip,
  TimelineTrack,
  MediaItem,
  ClipTransform,
  ClipAudio,
  ClipTextConfig,
  TransitionType,
  AddClipOptions,
} from '../types';
import {
  RESOLUTION_PRESETS,
  DEFAULT_TRACKS,
  DEFAULT_TRANSFORM,
  DEFAULT_AUDIO,
  DEFAULT_TEXT_CONFIG,
} from '../constants/presets';
import {
  saveProject,
  loadActiveProject,
  saveMediaBlob,
  getMediaBlob,
  restoreMediaLibraryBlobs,
  deleteMediaBlob,
  clearAllMediaBlobs,
  saveNamedProject,
  loadSavedProject,
  listSavedProjects,
  deleteSavedProject,
  SavedProjectMeta,
} from '../services/storage';
import { createSyntheticVideoBlob, createSyntheticAudioBlob } from '../services/sampleMedia';
import { audioEngine } from '../engine/AudioEngine';
import { mediaPool } from '../engine/mediaPool';

const INITIAL_PROJECT_SETTINGS: ProjectSettings = {
  id: 'proj_default',
  title: 'Untitled Video Project',
  width: 1920,
  height: 1080,
  fps: 30,
  backgroundColor: '#000000',
  duration: 30,
  presetId: '1080p',
  lastModified: Date.now(),
};

export function useTimelineState(skipInitialLoad: boolean = false) {
  const [settings, setSettings] = useState<ProjectSettings>(INITIAL_PROJECT_SETTINGS);
  const [tracks, setTracks] = useState<TimelineTrack[]>(DEFAULT_TRACKS);
  const [clips, setClips] = useState<TimelineClip[]>([]);
  const [mediaLibrary, setMediaLibrary] = useState<MediaItem[]>([]);
  
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(80); // Pixels per second
  const [isSnapping, setIsSnapping] = useState<boolean>(true);
  const [isLoadingSamples, setIsLoadingSamples] = useState<boolean>(false);

  // Synchronous ref of clips to prevent race conditions during rapid or sequential additions
  const clipsRef = useRef<TimelineClip[]>(clips);
  useEffect(() => {
    clipsRef.current = clips;
  }, [clips]);

  // Undo / Redo history stacks
  const historyRef = useRef<Array<{ clips: TimelineClip[]; tracks: TimelineTrack[]; settings: ProjectSettings }>>([]);
  const redoRef = useRef<Array<{ clips: TimelineClip[]; tracks: TimelineTrack[]; settings: ProjectSettings }>>([]);

  const pushHistory = useCallback(() => {
    historyRef.current.push({
      clips: JSON.parse(JSON.stringify(clips)),
      tracks: JSON.parse(JSON.stringify(tracks)),
      settings: JSON.parse(JSON.stringify(settings)),
    });
    if (historyRef.current.length > 30) {
      historyRef.current.shift();
    }
    redoRef.current = [];
  }, [clips, tracks, settings]);

  const undo = useCallback(() => {
    if (historyRef.current.length === 0) return;
    const previous = historyRef.current.pop()!;
    redoRef.current.push({
      clips: JSON.parse(JSON.stringify(clips)),
      tracks: JSON.parse(JSON.stringify(tracks)),
      settings: JSON.parse(JSON.stringify(settings)),
    });
    setClips(previous.clips);
    setTracks(previous.tracks);
    setSettings(previous.settings);
  }, [clips, tracks, settings]);

  const redo = useCallback(() => {
    if (redoRef.current.length === 0) return;
    const next = redoRef.current.pop()!;
    historyRef.current.push({
      clips: JSON.parse(JSON.stringify(clips)),
      tracks: JSON.parse(JSON.stringify(tracks)),
      settings: JSON.parse(JSON.stringify(settings)),
    });
    setClips(next.clips);
    setTracks(next.tracks);
    setSettings(next.settings);
  }, [clips, tracks, settings]);

  // Media map for fast lookup
  const mediaMap = useRef<Map<string, MediaItem>>(new Map());
  useEffect(() => {
    const map = new Map<string, MediaItem>();
    mediaLibrary.forEach((m) => map.set(m.id, m));
    mediaMap.current = map;
  }, [mediaLibrary]);

  // Initialize sample project with working rich demo clips
  const initializeDefaultProject = useCallback(async () => {
    setIsLoadingSamples(true);
    try {
      // Generate sample videos and audio tracks in parallel for fast initialization
      const [sampleVid1, sampleVid2, sampleVid3, sampleBgm, sampleSfx] = await Promise.all([
        createSyntheticVideoBlob('synthwave', 6),
        createSyntheticVideoBlob('sunset', 6),
        createSyntheticVideoBlob('countdown', 5),
        createSyntheticAudioBlob('synthwave', 15),
        createSyntheticAudioBlob('whoosh', 4),
      ]);

      const vidMedia1: MediaItem = {
        id: 'media_sample_vid_1',
        name: 'Cyberpunk Neon Drive.webm',
        type: 'video',
        url: sampleVid1.url,
        duration: sampleVid1.duration,
        width: sampleVid1.width,
        height: sampleVid1.height,
        source: 'sample',
        createdAt: Date.now(),
      };
      await saveMediaBlob(vidMedia1.id, sampleVid1.blob);

      const vidMedia2: MediaItem = {
        id: 'media_sample_vid_2',
        name: 'Sunset Gradient Motion.webm',
        type: 'video',
        url: sampleVid2.url,
        duration: sampleVid2.duration,
        width: sampleVid2.width,
        height: sampleVid2.height,
        source: 'sample',
        createdAt: Date.now(),
      };
      await saveMediaBlob(vidMedia2.id, sampleVid2.blob);

      const vidMedia3: MediaItem = {
        id: 'media_sample_vid_3',
        name: 'Countdown Leader.webm',
        type: 'video',
        url: sampleVid3.url,
        duration: sampleVid3.duration,
        width: sampleVid3.width,
        height: sampleVid3.height,
        source: 'sample',
        createdAt: Date.now(),
      };
      await saveMediaBlob(vidMedia3.id, sampleVid3.blob);

      const audioMedia1: MediaItem = {
        id: 'media_sample_bgm_1',
        name: '80s Synth Beat (BGM).wav',
        type: 'audio',
        url: sampleBgm.url,
        duration: sampleBgm.duration,
        source: 'sample',
        waveformData: sampleBgm.waveformData,
        createdAt: Date.now(),
      };
      await saveMediaBlob(audioMedia1.id, sampleBgm.blob);

      const sfxMedia1: MediaItem = {
        id: 'media_sample_sfx_1',
        name: 'Cinematic Whoosh SFX.wav',
        type: 'audio',
        url: sampleSfx.url,
        duration: sampleSfx.duration,
        source: 'sample',
        waveformData: sampleSfx.waveformData,
        createdAt: Date.now(),
      };
      await saveMediaBlob(sfxMedia1.id, sampleSfx.blob);

      const allMedia = [vidMedia1, vidMedia2, vidMedia3, audioMedia1, sfxMedia1];
      setMediaLibrary(allMedia);

      // Pre-cache rendered synthetic AudioBuffers immediately
      if (sampleBgm.audioBuffer) {
        audioEngine.setCachedBuffer(audioMedia1.id, sampleBgm.audioBuffer);
      }
      if (sampleSfx.audioBuffer) {
        audioEngine.setCachedBuffer(sfxMedia1.id, sampleSfx.audioBuffer);
      }

      // Pre-warm any additional media
      allMedia.forEach((m) => {
        if (m.type === 'audio' || m.type === 'video') {
          audioEngine.getAudioBuffer(m).catch(() => {});
        }
      });

      // Create initial timeline clips
      const initialClips: TimelineClip[] = [
        // Track 0 (order 0): Text Track
        {
          id: 'clip_text_1',
          trackId: 'track-text',
          name: 'Main Title',
          type: 'text',
          startTime: 0.5,
          duration: 4.5,
          sourceStart: 0,
          sourceDuration: 4.5,
          transform: { ...DEFAULT_TRANSFORM, y: 0, scale: 1 },
          audio: { ...DEFAULT_AUDIO },
          transitionIn: { type: 'fade', duration: 0.6 },
          transitionOut: { type: 'fade', duration: 0.6 },
          textConfig: {
            ...DEFAULT_TEXT_CONFIG,
            text: 'FUTURE HORIZON',
            fontFamily: 'Montserrat',
            fontSize: 72,
            fontWeight: '900',
            color: '#00f0ff',
            backgroundColor: 'rgba(10, 10, 31, 0.75)',
            position: 'center',
          },
        },
        {
          id: 'clip_text_2',
          trackId: 'track-text',
          name: 'Lower Third',
          type: 'text',
          startTime: 8.5,
          duration: 4,
          sourceStart: 0,
          sourceDuration: 4,
          transform: { ...DEFAULT_TRANSFORM, y: 0, scale: 1 },
          audio: { ...DEFAULT_AUDIO },
          transitionIn: { type: 'slide-left', duration: 0.5 },
          transitionOut: { type: 'fade', duration: 0.5 },
          textConfig: {
            ...DEFAULT_TEXT_CONFIG,
            text: 'DIRECTED BY STUDIO\n4K ULTRA HD',
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 36,
            fontWeight: '700',
            color: '#FFFFFF',
            backgroundColor: 'rgba(236, 72, 153, 0.85)',
            position: 'bottom',
          },
        },
        // Track 1 (order 1): Video Track
        {
          id: 'clip_vid_1',
          trackId: 'track-video',
          mediaId: vidMedia1.id,
          name: vidMedia1.name,
          type: 'video',
          startTime: 0,
          duration: 8,
          sourceStart: 0,
          sourceDuration: 8,
          transform: { ...DEFAULT_TRANSFORM },
          audio: { ...DEFAULT_AUDIO, volume: 0.7 },
          transitionIn: { type: 'fade-black', duration: 1.0 },
          transitionOut: { type: 'fade-black', duration: 0.8 },
        },
        {
          id: 'clip_vid_2',
          trackId: 'track-video',
          mediaId: vidMedia2.id,
          name: vidMedia2.name,
          type: 'video',
          startTime: 8,
          duration: 7,
          sourceStart: 0,
          sourceDuration: 7,
          transform: { ...DEFAULT_TRANSFORM },
          audio: { ...DEFAULT_AUDIO, volume: 0.7 },
          transitionIn: { type: 'fade-black', duration: 0.8 },
          transitionOut: { type: 'fade-black', duration: 1.0 },
        },
        // Track 2 (order 2): Linked / Sync Voice
        {
          id: 'clip_sfx_1',
          trackId: 'track-audio-linked',
          mediaId: sfxMedia1.id,
          name: sfxMedia1.name,
          type: 'audio',
          startTime: 7.5,
          duration: 4,
          sourceStart: 0,
          sourceDuration: 4,
          transform: { ...DEFAULT_TRANSFORM },
          audio: { ...DEFAULT_AUDIO, volume: 1 },
        },
        // Track 3 (order 3): Music / BGM
        {
          id: 'clip_bgm_1',
          trackId: 'track-audio-bgm',
          mediaId: audioMedia1.id,
          name: audioMedia1.name,
          type: 'audio',
          startTime: 0,
          duration: 15,
          sourceStart: 0,
          sourceDuration: 15,
          transform: { ...DEFAULT_TRANSFORM },
          audio: { ...DEFAULT_AUDIO, volume: 0.8, fadeIn: 1, fadeOut: 1.5 },
        },
      ];

      setClips(initialClips);
      setSelectedClipId(initialClips[0].id);
    } catch (err) {
      console.error('Failed to initialize demo samples:', err);
    } finally {
      setIsLoadingSamples(false);
    }
  }, []);

  // Initialize Blank Project with clean tracks and empty timeline
  const initializeBlankProject = useCallback((clearMedia: boolean = false) => {
    pushHistory();
    setIsPlaying(false);
    audioEngine.stopAll();
    mediaPool.pauseAll();
    setCurrentTime(0);
    setSelectedClipId(null);

    const blankSettings: ProjectSettings = {
      ...INITIAL_PROJECT_SETTINGS,
      id: `proj_${Date.now()}`,
      title: 'Untitled Video Project',
      duration: 30,
      lastModified: Date.now(),
    };

    setSettings(blankSettings);
    setTracks(DEFAULT_TRACKS);
    setClips([]);

    if (clearMedia) {
      mediaLibrary.forEach((m) => {
        if (m.url && m.url.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(m.url);
          } catch {
            // Ignore
          }
        }
      });
      setMediaLibrary([]);
      audioEngine.clearBufferCache();
      mediaPool.clear();
      clearAllMediaBlobs().catch(() => {});
    }

    // Persist immediately
    saveProject({
      settings: blankSettings,
      tracks: DEFAULT_TRACKS,
      clips: [],
      mediaLibrary: clearMedia ? [] : mediaLibrary,
    });
  }, [pushHistory, mediaLibrary]);

  const isInitializedRef = useRef(false);
  const skipInitialLoadRef = useRef(skipInitialLoad);

  // On initial mount, load saved project or initialize default
  useEffect(() => {
    async function initProject() {
      if (skipInitialLoadRef.current) {
        isInitializedRef.current = true;
        return;
      }

      try {
        const saved = loadActiveProject();
        if (saved && saved.settings && saved.tracks) {
          let restoredMedia: MediaItem[] = [];
          if (saved.mediaLibrary && saved.mediaLibrary.length > 0) {
            restoredMedia = await restoreMediaLibraryBlobs(saved.mediaLibrary);
          }

          setSettings(saved.settings);
          setTracks(saved.tracks);
          setClips(saved.clips || []);
          setMediaLibrary(restoredMedia);

          // Pre-warm audio buffers
          restoredMedia.forEach((m) => {
            if (m.type === 'audio' || m.type === 'video') {
              audioEngine.getAudioBuffer(m).catch(() => {});
            }
          });
          isInitializedRef.current = true;
          return;
        }
      } catch (err) {
        console.warn('Failed to restore saved project:', err);
      }

      await initializeDefaultProject();
      isInitializedRef.current = true;
    }
    initProject();
  }, [initializeDefaultProject]);

  // Keep live audio volume in sync with timeline edits during playback
  useEffect(() => {
    audioEngine.updateLiveVolume(tracks, clips);
  }, [tracks, clips]);

  // Auto-save project whenever clips, tracks, settings, or media change
  useEffect(() => {
    if (!isInitializedRef.current) return;
    saveProject({
      settings,
      tracks,
      clips,
      mediaLibrary,
    });
  }, [settings, tracks, clips, mediaLibrary]);

  // Load a full ProjectData structure into timeline state
  const loadProjectData = useCallback(async (projectData: ProjectData) => {
    pushHistory();
    setIsPlaying(false);
    audioEngine.stopAll();
    mediaPool.pauseAll();
    setCurrentTime(0);
    setSelectedClipId(null);

    let restoredMedia: MediaItem[] = [];
    if (projectData.mediaLibrary && projectData.mediaLibrary.length > 0) {
      try {
        restoredMedia = await restoreMediaLibraryBlobs(projectData.mediaLibrary);
      } catch (err) {
        console.warn('Failed restoring media blobs:', err);
        restoredMedia = projectData.mediaLibrary;
      }
    }

    setSettings(projectData.settings);
    setTracks(projectData.tracks || DEFAULT_TRACKS);
    setClips(projectData.clips || []);
    setMediaLibrary(restoredMedia);
    isInitializedRef.current = true;

    // Pre-warm audio buffers
    restoredMedia.forEach((m) => {
      if (m.type === 'audio' || m.type === 'video') {
        audioEngine.getAudioBuffer(m).catch(() => {});
      }
    });

    saveProject({
      settings: projectData.settings,
      tracks: projectData.tracks || DEFAULT_TRACKS,
      clips: projectData.clips || [],
      mediaLibrary: restoredMedia,
    });
  }, [pushHistory]);

  // Save current project explicitly to localStorage with cataloging
  const saveCurrentProjectToStorage = useCallback((customTitle?: string): SavedProjectMeta => {
    const currentProject: ProjectData = {
      settings,
      tracks,
      clips,
      mediaLibrary,
    };
    const meta = saveNamedProject(currentProject, customTitle);
    setSettings((prev) => ({
      ...prev,
      id: meta.id,
      title: meta.title,
      lastModified: meta.lastModified,
    }));
    return meta;
  }, [settings, tracks, clips, mediaLibrary]);

  // Load a named project from localStorage by its ID
  const loadProjectFromStorage = useCallback(async (id: string): Promise<boolean> => {
    const project = loadSavedProject(id);
    if (!project) return false;
    await loadProjectData(project);
    return true;
  }, [loadProjectData]);

  // Delete a saved project from localStorage
  const deleteProjectFromStorage = useCallback((id: string) => {
    deleteSavedProject(id);
  }, []);

  // Get catalog of all saved projects in localStorage
  const getSavedProjects = useCallback((): SavedProjectMeta[] => {
    return listSavedProjects();
  }, []);


  // Zoom to Fit full timeline duration
  const fitTimeline = useCallback(
    (customDuration?: number) => {
      const el = document.getElementById('timeline-scroll-area');
      const containerWidth = el?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth - 300 : 900);

      let dur = customDuration;
      if (dur === undefined || dur <= 0) {
        const lastClipEnd = clipsRef.current.reduce(
          (max, c) => Math.max(max, c.startTime + c.duration),
          0
        );
        dur = lastClipEnd > 0 ? lastClipEnd : (settings.duration || 10);
      }

      const optimalZoom = Math.max(2, Math.min(250, (containerWidth - 60) / Math.max(1, dur)));
      const roundedZoom = Math.round(optimalZoom * 10) / 10;
      setZoom(roundedZoom);
      if (el) {
        el.scrollLeft = 0;
        requestAnimationFrame(() => {
          if (el) el.scrollLeft = 0;
        });
      }
    },
    [settings.duration]
  );

  // Add imported Media item
  const addMediaItem = useCallback(async (media: MediaItem, blob?: Blob) => {
    mediaMap.current.set(media.id, media);
    if (blob) {
      await saveMediaBlob(media.id, blob);
    }
    if (media.type === 'audio' || media.type === 'video') {
      audioEngine.getAudioBuffer(media).catch(() => {});
    }
    setMediaLibrary((prev) => [media, ...prev]);
  }, []);

  // Remove single media item
  const removeMediaItem = useCallback(async (mediaId: string) => {
    const item = mediaLibrary.find((m) => m.id === mediaId);
    if (item && item.url && item.url.startsWith('blob:')) {
      const isUsedByClips = clips.some((c) => c.mediaId === mediaId);
      if (!isUsedByClips) {
        try {
          URL.revokeObjectURL(item.url);
        } catch {
          // Ignore
        }
      }
    }
    setMediaLibrary((prev) => prev.filter((m) => m.id !== mediaId));
    mediaPool.remove(mediaId);
    await deleteMediaBlob(mediaId);
  }, [mediaLibrary, clips]);

  // Clear entire media library
  const clearMediaLibrary = useCallback(async () => {
    mediaLibrary.forEach((m) => {
      if (m.url && m.url.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(m.url);
        } catch {
          // Ignore
        }
      }
    });
    setMediaLibrary([]);
    audioEngine.clearBufferCache();
    mediaPool.clear();
    await clearAllMediaBlobs();
  }, [mediaLibrary]);

  // Add Clip to timeline from media item
  const addClipToTimeline = useCallback(
    (
      media: MediaItem,
      trackId?: string,
      targetStartTime?: number,
      options?: AddClipOptions
    ) => {
      pushHistory();

      // Find appropriate track
      let targetTrack = tracks.find((t) => t.id === trackId);
      if (!targetTrack) {
        if (media.type === 'video') targetTrack = tracks.find((t) => t.type === 'video');
        else if (media.type === 'audio') {
          // Default standalone audio imports to 'Music & BGM' track
          targetTrack = tracks.find((t) => t.id === 'track-audio-bgm') || tracks.find((t) => t.type === 'audio');
        } else {
          targetTrack = tracks[0];
        }
      }

      if (!targetTrack) targetTrack = tracks[0];

      // If target track is locked, pick another unlocked track of same type if available
      if (targetTrack.locked) {
        const unlocked = tracks.find((t) => t.type === targetTrack!.type && !t.locked);
        if (unlocked) targetTrack = unlocked;
      }

      const currentClips = clipsRef.current;
      let startTime = 0;

      if (options?.appendToEnd) {
        // Calculate furthest end time on target track
        const trackClips = currentClips.filter((c) => c.trackId === targetTrack!.id);
        const trackEndTime = trackClips.reduce(
          (max, c) => Math.max(max, c.startTime + c.duration),
          0
        );
        // Calculate furthest end time across all clips of same media type (e.g. video)
        const sameTypeClips = currentClips.filter((c) => c.type === media.type);
        const sameTypeEndTime = sameTypeClips.reduce(
          (max, c) => Math.max(max, c.startTime + c.duration),
          0
        );
        startTime = Math.max(trackEndTime, sameTypeEndTime);
      } else if (targetStartTime !== undefined) {
        startTime = targetStartTime;
      } else {
        startTime = currentTime;
      }

      // Add full length of the media file (no 10-second capping!)
      const duration = media.duration && media.duration > 0 ? media.duration : 10;
      const endTime = startTime + duration;

      // Automatically expand project duration if clip extends beyond current timeline length
      const neededProjectDuration = Math.ceil(endTime + 2);
      if (neededProjectDuration > settings.duration) {
        setSettings((prev) => ({
          ...prev,
          duration: Math.max(prev.duration, neededProjectDuration),
          lastModified: Date.now(),
        }));
      }

      let createdClipId = '';

      if (media.type === 'video') {
        // Create both Video clip AND Separate Synced Audio track clip
        const videoClipId = `clip_vid_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
        const audioClipId = `clip_aud_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
        const audioTrack = tracks.find((t) => t.type === 'audio') || tracks[2] || tracks[0];

        const videoClip: TimelineClip = {
          id: videoClipId,
          trackId: targetTrack.id,
          mediaId: media.id,
          name: media.name,
          type: 'video',
          startTime,
          duration,
          sourceStart: 0,
          sourceDuration: media.duration,
          transform: { ...DEFAULT_TRANSFORM },
          audio: { ...DEFAULT_AUDIO, muted: true }, // Muted so separate audio track handles sound
          linkedClipId: audioClipId,
        };

        const audioClip: TimelineClip = {
          id: audioClipId,
          trackId: audioTrack.id,
          mediaId: media.id,
          name: `${media.name} (Audio)`,
          type: 'audio',
          startTime,
          duration,
          sourceStart: 0,
          sourceDuration: media.duration,
          transform: { ...DEFAULT_TRANSFORM },
          audio: { ...DEFAULT_AUDIO, volume: 1, muted: false },
          linkedClipId: videoClipId,
          isSeparatedAudio: true,
        };

        const nextClips = [...currentClips, videoClip, audioClip];
        clipsRef.current = nextClips;
        setClips(nextClips);
        setSelectedClipId(videoClipId);
        createdClipId = videoClipId;
      } else {
        const newClip: TimelineClip = {
          id: `clip_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          trackId: targetTrack.id,
          mediaId: media.id,
          name: media.name,
          type: media.type,
          startTime,
          duration,
          sourceStart: 0,
          sourceDuration: media.duration,
          transform: { ...DEFAULT_TRANSFORM },
          audio: { ...DEFAULT_AUDIO },
        };

        const nextClips = [...currentClips, newClip];
        clipsRef.current = nextClips;
        setClips(nextClips);
        setSelectedClipId(newClip.id);
        createdClipId = newClip.id;
      }

      // If appended to end, set playhead to startTime of new clip (so user immediately sees it in canvas player)
      if (options?.appendToEnd) {
        setCurrentTime(startTime);
      } else {
        setCurrentTime(endTime);
      }

      // Fit timeline view to the new duration if requested or appended
      if (options?.fitTimeline ?? options?.appendToEnd) {
        const newOverallDuration = Math.max(
          endTime,
          clipsRef.current.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0)
        );
        fitTimeline(newOverallDuration);
      }

      return createdClipId;
    },
    [tracks, currentTime, settings.duration, pushHistory, setCurrentTime, fitTimeline]
  );

  // Detach / Extract separate audio track from existing video clip
  const separateAudioTrack = useCallback(
    (videoClipId?: string) => {
      const targetId = videoClipId || selectedClipId;
      if (!targetId) return;

      const videoClip = clips.find((c) => c.id === targetId && c.type === 'video');
      if (!videoClip || !videoClip.mediaId) return;

      pushHistory();

      const audioTrack = tracks.find((t) => t.type === 'audio') || tracks[2] || tracks[0];
      const audioClipId = `clip_aud_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;

      const audioClip: TimelineClip = {
        id: audioClipId,
        trackId: audioTrack.id,
        mediaId: videoClip.mediaId,
        name: `${videoClip.name} (Audio)`,
        type: 'audio',
        startTime: videoClip.startTime,
        duration: videoClip.duration,
        sourceStart: videoClip.sourceStart,
        sourceDuration: videoClip.sourceDuration,
        transform: { ...DEFAULT_TRANSFORM },
        audio: {
          ...videoClip.audio,
          volume: videoClip.audio.volume > 0 ? videoClip.audio.volume : 1,
          muted: false,
        },
        linkedClipId: videoClip.id,
        isSeparatedAudio: true,
      };

      setClips((prev) =>
        prev
          .map((c) =>
            c.id === videoClip.id
              ? {
                  ...c,
                  audio: { ...c.audio, muted: true },
                  linkedClipId: audioClipId,
                }
              : c
          )
          .concat(audioClip)
      );

      setSelectedClipId(audioClipId);
    },
    [clips, tracks, selectedClipId, pushHistory]
  );

  // Add new Text Overlay Clip
  const addTextClip = useCallback(
    (text: string, presetPosition: 'top' | 'center' | 'bottom' = 'center') => {
      pushHistory();

      const textTrack = tracks.find((t) => t.type === 'text') || tracks[0];
      const newClip: TimelineClip = {
        id: `clip_text_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        trackId: textTrack.id,
        name: text.length > 20 ? text.substring(0, 20) + '...' : text,
        type: 'text',
        startTime: currentTime,
        duration: 4,
        sourceStart: 0,
        sourceDuration: 4,
        transform: { ...DEFAULT_TRANSFORM },
        audio: { ...DEFAULT_AUDIO },
        transitionIn: { type: 'fade', duration: 0.5 },
        transitionOut: { type: 'fade', duration: 0.5 },
        textConfig: {
          ...DEFAULT_TEXT_CONFIG,
          text,
          position: presetPosition,
        },
      };

      setClips((prev) => [...prev, newClip]);
      setSelectedClipId(newClip.id);
      setCurrentTime(currentTime + 4);
    },
    [tracks, currentTime, pushHistory, setCurrentTime]
  );

  // Split Clip at Playhead
  const splitClipAtPlayhead = useCallback(
    (clipIdToSplit?: string) => {
      const targetId = clipIdToSplit || selectedClipId;
      const targetClip = clips.find((c) => c.id === targetId);

      if (!targetClip) {
        // If no clip selected, find any clip intersecting currentTime
        const activeClip = clips.find(
          (c) => currentTime > c.startTime && currentTime < c.startTime + c.duration
        );
        if (activeClip) {
          splitSpecificClip(activeClip.id, currentTime);
        }
        return;
      }

      if (currentTime <= targetClip.startTime || currentTime >= targetClip.startTime + targetClip.duration) {
        return; // Playhead not within clip boundaries
      }

      splitSpecificClip(targetClip.id, currentTime);
    },
    [clips, selectedClipId, currentTime]
  );

  const splitSpecificClip = useCallback(
    (clipId: string, splitTime: number) => {
      pushHistory();
      setClips((prev) => {
        const index = prev.findIndex((c) => c.id === clipId);
        if (index === -1) return prev;

        const original = prev[index];
        const firstHalfDuration = splitTime - original.startTime;
        const secondHalfDuration = original.duration - firstHalfDuration;

        if (firstHalfDuration <= 0.1 || secondHalfDuration <= 0.1) return prev;

        const firstClip: TimelineClip = {
          ...original,
          duration: firstHalfDuration,
        };

        const secondClip: TimelineClip = {
          ...original,
          id: `clip_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          startTime: splitTime,
          duration: secondHalfDuration,
          sourceStart: original.sourceStart + firstHalfDuration,
          name: `${original.name} (Part 2)`,
        };

        const updated = [...prev];
        updated.splice(index, 1, firstClip, secondClip);
        setSelectedClipId(secondClip.id);
        return updated;
      });
    },
    [pushHistory]
  );

  // Non-destructive Edge Trimming (In & Out points)
  const trimClip = useCallback(
    (
      clipId: string,
      newStartTime: number,
      newDuration: number,
      newSourceStart: number
    ) => {
      setClips((prev) =>
        prev.map((clip) => {
          if (clip.id !== clipId) return clip;
          return {
            ...clip,
            startTime: Math.max(0, newStartTime),
            duration: Math.max(0.1, newDuration),
            sourceStart: Math.max(0, newSourceStart),
          };
        })
      );
    },
    []
  );

  // Move Clip along timeline and tracks
  const moveClip = useCallback(
    (clipId: string, newStartTime: number, newTrackId?: string) => {
      setClips((prev) => {
        const target = prev.find((c) => c.id === clipId);
        if (!target) return prev;
        const clampedStartTime = Math.max(0, newStartTime);
        const timeDelta = clampedStartTime - target.startTime;

        return prev.map((clip) => {
          if (clip.id === clipId) {
            return {
              ...clip,
              startTime: clampedStartTime,
              trackId: newTrackId || clip.trackId,
            };
          }
          // If linked clip (e.g. synced audio with video), move in sync horizontally
          if (target.linkedClipId && clip.id === target.linkedClipId) {
            return {
              ...clip,
              startTime: Math.max(0, clip.startTime + timeDelta),
            };
          }
          return clip;
        });
      });
    },
    []
  );

  // Delete selected clip
  const deleteClip = useCallback(
    (clipIdToDelete?: string) => {
      const id = clipIdToDelete || selectedClipId;
      if (!id) return;
      pushHistory();
      setClips((prev) => prev.filter((c) => c.id !== id));
      if (selectedClipId === id) {
        setSelectedClipId(null);
      }
    },
    [selectedClipId, pushHistory]
  );

  // Duplicate clip
  const duplicateClip = useCallback(
    (clipIdToDuplicate?: string) => {
      const id = clipIdToDuplicate || selectedClipId;
      if (!id) return;
      const target = clips.find((c) => c.id === id);
      if (!target) return;

      pushHistory();
      const duplicated: TimelineClip = {
        ...JSON.parse(JSON.stringify(target)),
        id: `clip_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        startTime: target.startTime + target.duration + 0.1,
        name: `${target.name} (Copy)`,
      };

      setClips((prev) => [...prev, duplicated]);
      setSelectedClipId(duplicated.id);
    },
    [clips, selectedClipId, pushHistory]
  );

  // Update Clip Visual Transforms (Scale, X, Y, Rotation, Opacity)
  const updateClipTransform = useCallback((clipId: string, partial: Partial<ClipTransform>) => {
    setClips((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        return {
          ...c,
          transform: { ...c.transform, ...partial },
        };
      })
    );
  }, []);

  // Update Clip Audio Controls (Volume, Fades, Pan, Mute)
  const updateClipAudio = useCallback((clipId: string, partial: Partial<ClipAudio>) => {
    setClips((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        return {
          ...c,
          audio: { ...c.audio, ...partial },
        };
      })
    );
  }, []);

  // Update Clip Text Config
  const updateClipText = useCallback((clipId: string, partial: Partial<ClipTextConfig>) => {
    setClips((prev) =>
      prev.map((c) => {
        if (c.id !== clipId || !c.textConfig) return c;
        return {
          ...c,
          textConfig: { ...c.textConfig, ...partial },
        };
      })
    );
  }, []);

  // Update Clip Transitions
  const updateClipTransition = useCallback(
    (clipId: string, position: 'in' | 'out', type: TransitionType, duration = 0.8) => {
      pushHistory();
      setClips((prev) =>
        prev.map((c) => {
          if (c.id !== clipId) return c;
          if (position === 'in') {
            return {
              ...c,
              transitionIn: { type, duration },
            };
          } else {
            return {
              ...c,
              transitionOut: { type, duration },
            };
          }
        })
      );
    },
    [pushHistory]
  );

  // Track operations
  const toggleTrackMute = useCallback((trackId: string) => {
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== trackId) return t;
        return { ...t, muted: !t.muted };
      })
    );
  }, []);

  const toggleTrackLock = useCallback((trackId: string) => {
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== trackId) return t;
        return { ...t, locked: !t.locked };
      })
    );
  }, []);

  const setTrackVolume = useCallback((trackId: string, volume: number) => {
    setTracks((prev) =>
      prev.map((t) => {
        if (t.id !== trackId) return t;
        return { ...t, volume };
      })
    );
  }, []);

  // Add additional tracks (e.g. video layers or audio channels)
  const addTrack = useCallback(
    (type: 'video' | 'audio', customName?: string) => {
      pushHistory();
      setTracks((prev) => {
        if (type === 'video') {
          const videoTracks = prev.filter((t) => t.type === 'video');
          const nextIndex = videoTracks.length + 1;
          const trackName = customName || `Video ${nextIndex}`;
          const newTrackId = `track-video-${Date.now()}`;

          const newVideoTrack: TimelineTrack = {
            id: newTrackId,
            name: trackName,
            type: 'video',
            order: 1,
            muted: false,
            locked: false,
            volume: 1,
            height: 72,
          };

          // Text stays at top (order 0); new video track sits above existing video tracks
          const textTracks = prev.filter((t) => t.type === 'text');
          const existingVideoTracks = prev.filter((t) => t.type === 'video');
          const audioTracks = prev.filter((t) => t.type === 'audio');

          const reordered = [...textTracks, newVideoTrack, ...existingVideoTracks, ...audioTracks];
          return reordered.map((t, idx) => ({ ...t, order: idx }));
        } else {
          const audioTracks = prev.filter((t) => t.type === 'audio');
          const nextIndex = audioTracks.length + 1;
          const trackName = customName || `Audio ${nextIndex}`;
          const newTrackId = `track-audio-${Date.now()}`;

          const newAudioTrack: TimelineTrack = {
            id: newTrackId,
            name: trackName,
            type: 'audio',
            order: prev.length,
            muted: false,
            locked: false,
            volume: 1,
            height: 56,
          };

          const reordered = [...prev, newAudioTrack];
          return reordered.map((t, idx) => ({ ...t, order: idx }));
        }
      });
    },
    [pushHistory]
  );

  // Delete a track (with safeguard to retain at least 1 track of each type)
  const deleteTrack = useCallback(
    (trackId: string) => {
      pushHistory();
      setTracks((prev) => {
        const target = prev.find((t) => t.id === trackId);
        if (!target) return prev;
        const sameTypeTracks = prev.filter((t) => t.type === target.type);
        if (sameTypeTracks.length <= 1) return prev; // Keep at least one track of each type

        // Reassign any clips on this deleted track to the first surviving track of same type
        const fallbackTrack = sameTypeTracks.find((t) => t.id !== trackId);
        if (fallbackTrack) {
          setClips((prevClips) =>
            prevClips.map((c) => (c.trackId === trackId ? { ...c, trackId: fallbackTrack.id } : c))
          );
        }

        const remaining = prev.filter((t) => t.id !== trackId);
        return remaining.map((t, idx) => ({ ...t, order: idx }));
      });
    },
    [pushHistory]
  );

  // Project Settings Update
  const updateProjectSettings = useCallback((partial: Partial<ProjectSettings>) => {
    setSettings((prev) => {
      let updated = { ...prev, ...partial, lastModified: Date.now() };
      // Check if preset changed or presetId specified
      const targetPresetId = partial.presetId || prev.presetId;
      if (partial.presetId || !updated.width || !updated.height) {
        const preset = RESOLUTION_PRESETS.find((p) => p.id === targetPresetId);
        if (preset) {
          updated.presetId = preset.id;
          updated.width = preset.width;
          updated.height = preset.height;
        }
      }
      return updated;
    });
  }, []);

  // The timeline length is determined by the last clip ending point
  const lastClipEndTime = clips.reduce(
    (max, c) => Math.max(max, c.startTime + c.duration),
    0
  );
  const totalTimelineDuration = lastClipEndTime > 0 ? lastClipEndTime : (settings.duration || 10);

  // Clamp playhead if last clip is shortened or removed
  useEffect(() => {
    if (currentTime > totalTimelineDuration) {
      setCurrentTime(totalTimelineDuration);
    }
  }, [totalTimelineDuration, currentTime]);

  return {
    settings,
    tracks,
    clips,
    mediaLibrary,
    currentTime,
    isPlaying,
    selectedClipId,
    selectedClip: clips.find((c) => c.id === selectedClipId) || null,
    zoom,
    isSnapping,
    isLoadingSamples,
    mediaMap: mediaMap.current,
    totalTimelineDuration,

    // Controls
    setCurrentTime,
    setIsPlaying,
    setSelectedClipId,
    setZoom,
    setIsSnapping,

    // Actions
    fitTimeline,
    addMediaItem,
    removeMediaItem,
    clearMediaLibrary,
    addClipToTimeline,
    addTextClip,
    splitClipAtPlayhead,
    trimClip,
    moveClip,
    deleteClip,
    duplicateClip,
    updateClipTransform,
    updateClipAudio,
    updateClipText,
    updateClipTransition,
    separateAudioTrack,
    toggleTrackMute,
    toggleTrackLock,
    setTrackVolume,
    addTrack,
    deleteTrack,
    updateProjectSettings,
    undo,
    redo,
    initializeDefaultProject,
    initializeBlankProject,
    saveCurrentProjectToStorage,
    loadProjectFromStorage,
    loadProjectData,
    deleteProjectFromStorage,
    getSavedProjects,
    pushHistory,
  };
}

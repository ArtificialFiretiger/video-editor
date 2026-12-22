export type MediaType = 'video' | 'audio' | 'image' | 'text';

export interface MediaItem {
  id: string;
  name: string;
  type: MediaType;
  url: string; // Object URL or direct URL
  duration: number; // in seconds
  width?: number;
  height?: number;
  fileSize?: number;
  source: 'upload' | 'sample' | 'url';
  proceduralType?: 'synthwave' | 'sunset' | 'countdown' | string;
  waveformData?: number[]; // Normalized peaks 0..1 for audio rendering
  thumbnailUrl?: string;
  originalUrl?: string;
  createdAt: number;
}

export type TransitionType = 
  | 'none'
  | 'fade'
  | 'fade-black'
  | 'wipe-left'
  | 'wipe-right'
  | 'slide-left'
  | 'slide-right'
  | 'circle-wipe'
  | 'zoom-cross';

export interface ClipTransform {
  x: number; // offset in px relative to canvas center
  y: number; // offset in px relative to canvas center
  scale: number; // 1 = 100%
  rotation: number; // in degrees
  opacity: number; // 0..1
}

export interface ClipAudio {
  volume: number; // 0..2 (1 = 100%)
  muted: boolean;
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  pan: number; // -1 (left) to +1 (right)
}

export interface ClipTextConfig {
  text: string;
  fontFamily: string;
  fontSize: number; // in px
  color: string;
  backgroundColor: string;
  backgroundPadding: number;
  backgroundRadius: number;
  fontWeight: '400' | '600' | '700' | '900';
  textAlign: 'left' | 'center' | 'right';
  shadow: boolean;
  shadowColor: string;
  shadowBlur: number;
  stroke: boolean;
  strokeColor: string;
  strokeWidth: number;
  position: 'top' | 'center' | 'bottom' | 'custom';
}

export interface TimelineClip {
  id: string;
  trackId: string;
  mediaId?: string; // Reference to MediaItem if video/audio
  name: string;
  type: MediaType;
  startTime: number; // Timeline start time in seconds
  duration: number; // Timeline duration in seconds
  sourceStart: number; // Start offset within original media (seconds)
  sourceDuration: number; // Total length of original media (seconds)
  
  transform: ClipTransform;
  audio: ClipAudio;
  
  linkedClipId?: string; // ID of linked video/audio clip
  isSeparatedAudio?: boolean; // True if this audio track was detached/separated from video
  
  transitionIn?: {
    type: TransitionType;
    duration: number; // seconds
  };
  transitionOut?: {
    type: TransitionType;
    duration: number; // seconds
  };
  
  textConfig?: ClipTextConfig;
}

export interface TimelineTrack {
  id: string;
  name: string;
  type: 'video' | 'audio' | 'text';
  order: number;
  muted: boolean;
  locked: boolean;
  solo?: boolean;
  volume: number; // 0..1
  height?: number; // px
}

export interface ResolutionPreset {
  id: string;
  name: string;
  width: number;
  height: number;
  aspectRatio: string;
  category: 'Landscape' | 'Vertical' | 'Square' | 'Cinema';
}

export interface ProjectSettings {
  id: string;
  title: string;
  width: number;
  height: number;
  fps: number;
  backgroundColor: string;
  duration: number; // Total timeline view/project duration in seconds
  presetId: string;
  lastModified: number;
}

export interface ProjectData {
  settings: ProjectSettings;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  mediaLibrary: MediaItem[];
}

export interface ExportProgress {
  status: 'idle' | 'buffering' | 'rendering' | 'completed' | 'error';
  progress: number; // 0..100
  currentFrame: number;
  totalFrames: number;
  currentTime: number;
  totalTime: number;
  estimatedSecondsRemaining?: number;
  exportedBlobUrl?: string;
  exportedBlob?: Blob;
  exportedSize?: number;
  error?: string;
}

export interface AddClipOptions {
  appendToEnd?: boolean;
  fitTimeline?: boolean;
}

export interface EdlSourceItem {
  id: string;
  name: string;
  type: MediaType;
  sourceUrl: string | null;
  duration: number;
  width?: number;
  height?: number;
  proceduralType?: string;
}

export interface EdlDecision {
  id: string;
  trackId: string;
  sourceId?: string;
  name: string;
  type: MediaType;
  timelineStart: number;
  duration: number;
  sourceStart: number;
  sourceDuration: number;
  transform: ClipTransform;
  audio: ClipAudio;
  linkedClipId?: string;
  isSeparatedAudio?: boolean;
  transitionIn?: {
    type: TransitionType;
    duration: number;
  };
  transitionOut?: {
    type: TransitionType;
    duration: number;
  };
  textConfig?: ClipTextConfig;
}

export interface ProjectEdlJson {
  format: 'video-studio-edl';
  version: '1.0';
  exportedAt: string;
  project: {
    id: string;
    title: string;
    width: number;
    height: number;
    fps: number;
    backgroundColor: string;
    duration: number;
    presetId: string;
  };
  tracks: TimelineTrack[];
  sources: EdlSourceItem[];
  editDecisions: EdlDecision[];
}

export interface ServerProjectMeta {
  id: string;
  title: string;
  filename: string;
  uploadedAt: number;
  duration: number;
  width: number;
  height: number;
  fps: number;
  clipCount: number;
  sourceCount: number;
  sourceUrls: string[];
  textOverlayCount: number;
  thumbnail?: string;
  thumbnailTime?: number;
}


import { ResolutionPreset, TimelineTrack, ClipTransform, ClipAudio, ClipTextConfig } from '../types';

export const RESOLUTION_PRESETS: ResolutionPreset[] = [
  {
    id: '1080p',
    name: 'Full HD 1080p (16:9)',
    width: 1920,
    height: 1080,
    aspectRatio: '16:9',
    category: 'Landscape',
  },
  {
    id: '720p',
    name: 'HD 720p (16:9)',
    width: 1280,
    height: 720,
    aspectRatio: '16:9',
    category: 'Landscape',
  },
  {
    id: '4k',
    name: '4K Ultra HD (16:9)',
    width: 3840,
    height: 2160,
    aspectRatio: '16:9',
    category: 'Landscape',
  },
  {
    id: 'tiktok',
    name: 'Vertical 1080×1920 (9:16 - TikTok / Shorts / Reels)',
    width: 1080,
    height: 1920,
    aspectRatio: '9:16',
    category: 'Vertical',
  },
  {
    id: '720p-vertical',
    name: 'HD Vertical 720×1280 (9:16)',
    width: 720,
    height: 1280,
    aspectRatio: '9:16',
    category: 'Vertical',
  },
  {
    id: 'square',
    name: 'Square 1080×1080 (1:1 - Instagram / Post)',
    width: 1080,
    height: 1080,
    aspectRatio: '1:1',
    category: 'Square',
  },
  {
    id: 'cinema',
    name: 'Cinematic 2560×1080 (21:9 Ultrawide)',
    width: 2560,
    height: 1080,
    aspectRatio: '21:9',
    category: 'Cinema',
  },
];

export const DEFAULT_TRACKS: TimelineTrack[] = [
  {
    id: 'track-text',
    name: 'Text & Titles',
    type: 'text',
    order: 0,
    muted: false,
    locked: false,
    volume: 1,
    height: 52,
  },
  {
    id: 'track-video',
    name: 'Video',
    type: 'video',
    order: 1,
    muted: false,
    locked: false,
    volume: 1,
    height: 72,
  },
  {
    id: 'track-audio-linked',
    name: 'Voice / Sync Audio',
    type: 'audio',
    order: 2,
    muted: false,
    locked: false,
    volume: 1,
    height: 56,
  },
  {
    id: 'track-audio-bgm',
    name: 'Music & BGM',
    type: 'audio',
    order: 3,
    muted: false,
    locked: false,
    volume: 0.8,
    height: 56,
  },
];

export const DEFAULT_TRANSFORM: ClipTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  opacity: 1,
};

export const DEFAULT_AUDIO: ClipAudio = {
  volume: 1,
  muted: false,
  fadeIn: 0,
  fadeOut: 0,
  pan: 0,
};

export const DEFAULT_TEXT_CONFIG: ClipTextConfig = {
  text: 'YOUR TITLE HERE',
  fontFamily: 'Montserrat',
  fontSize: 64,
  color: '#FFFFFF',
  backgroundColor: 'rgba(0, 0, 0, 0.65)',
  backgroundPadding: 16,
  backgroundRadius: 8,
  fontWeight: '700',
  textAlign: 'center',
  shadow: true,
  shadowColor: 'rgba(0, 0, 0, 0.85)',
  shadowBlur: 12,
  stroke: true,
  strokeColor: '#000000',
  strokeWidth: 2,
  position: 'center',
};

export const AVAILABLE_FONTS = [
  { name: 'Montserrat (Bold Clean)', value: 'Montserrat' },
  { name: 'Plus Jakarta Sans (Modern UI)', value: 'Plus Jakarta Sans' },
  { name: 'Bebas Neue (Cinematic Display)', value: 'Bebas Neue' },
  { name: 'Playfair Display (Serif Elegance)', value: 'Playfair Display' },
  { name: 'JetBrains Mono (Code / Tech)', value: 'JetBrains Mono' },
  { name: 'Impact (Meme / High Impact)', value: 'Impact' },
  { name: 'Arial (Standard Sans)', value: 'Arial' },
];

export const TRANSITION_TYPES_IN = [
  { id: 'none', label: 'None' },
  { id: 'fade-black', label: 'Fade in from Black' },
  { id: 'fade', label: 'Cross Dissolve / Opacity Fade' },
  { id: 'wipe-left', label: 'Wipe Left' },
  { id: 'wipe-right', label: 'Wipe Right' },
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'slide-right', label: 'Slide Right' },
  { id: 'circle-wipe', label: 'Circle Wipe (Iris In)' },
  { id: 'zoom-cross', label: 'Zoom Pulse' },
];

export const TRANSITION_TYPES_OUT = [
  { id: 'none', label: 'None' },
  { id: 'fade-black', label: 'Fade out to Black' },
  { id: 'fade', label: 'Cross Dissolve / Opacity Fade' },
  { id: 'wipe-left', label: 'Wipe Left' },
  { id: 'wipe-right', label: 'Wipe Right' },
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'slide-right', label: 'Slide Right' },
  { id: 'circle-wipe', label: 'Circle Wipe (Iris Out)' },
  { id: 'zoom-cross', label: 'Zoom Pulse' },
];

export const TRANSITION_TYPES = TRANSITION_TYPES_IN;

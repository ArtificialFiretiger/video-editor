import { MediaItem } from '../types';

class MediaPool {
  private videoElements: Map<string, HTMLVideoElement> = new Map();
  private audioElements: Map<string, HTMLAudioElement> = new Map();
  private imageElements: Map<string, HTMLImageElement> = new Map();
  private frameListeners: Set<() => void> = new Set();
  private pendingPlayPromises: Map<string, Promise<void>> = new Map();
  private frameCache: Map<string, HTMLCanvasElement> = new Map();
  private isExporting = false;

  public setExporting(exporting: boolean): void {
    this.isExporting = exporting;
  }

  public getIsExporting(): boolean {
    return this.isExporting;
  }

  public subscribeFrame(listener: () => void): () => void {
    this.frameListeners.add(listener);
    return () => {
      this.frameListeners.delete(listener);
    };
  }

  public notifyFrameReady() {
    if (this.isExporting) return;
    this.frameListeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // Ignore listener errors
      }
    });
  }

  public cacheFrame(mediaId: string, source: HTMLVideoElement | HTMLCanvasElement): void {
    if ('readyState' in source && (source.readyState < 2 || source.seeking)) {
      return;
    }
    const width = 'videoWidth' in source ? source.videoWidth : source.width;
    const height = 'videoHeight' in source ? source.videoHeight : source.height;
    if (!width || !height) return;

    let canvas = this.frameCache.get(mediaId);
    if (!canvas) {
      canvas = document.createElement('canvas');
      this.frameCache.set(mediaId, canvas);
    }
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (ctx) {
      try {
        ctx.drawImage(source, 0, 0, width, height);
      } catch {
        // Ignore draw errors
      }
    }
  }

  public getCachedFrame(mediaId: string): HTMLCanvasElement | null {
    return this.frameCache.get(mediaId) || null;
  }

  public waitForVideoFrame(video: HTMLVideoElement, timeoutMs = 120): Promise<void> {
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      const timer = setTimeout(done, timeoutMs);

      const rvfc = (
        video as HTMLVideoElement & {
          requestVideoFrameCallback?: (cb: () => void) => number;
        }
      ).requestVideoFrameCallback;

      if (typeof rvfc === 'function') {
        try {
          rvfc.call(video, () => {
            clearTimeout(timer);
            done();
          });
          return;
        } catch {
          // Fallback to rAF
        }
      }

      requestAnimationFrame(() => {
        clearTimeout(timer);
        done();
      });
    });
  }

  public getVideoElement(media: MediaItem): HTMLVideoElement {
    let video = this.videoElements.get(media.id);
    if (!video || video.src !== media.url) {
      if (video) {
        if (!video.paused) video.pause();
        video.src = '';
      }

      video = document.createElement('video');
      // Only set crossOrigin for remote URLs to prevent blob/data URL CORS restrictions
      if (media.url && !media.url.startsWith('blob:') && !media.url.startsWith('data:')) {
        video.crossOrigin = 'anonymous';
      }
      video.preload = 'auto';
      video.muted = true; // Video canvas frame grab is muted; WebAudio handles synced audio
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.src = media.url;

      const onReady = () => {
        if (video.videoWidth > 0 && video.readyState >= 2 && !video.seeking) {
          this.cacheFrame(media.id, video);
        }
        this.notifyFrameReady();
      };

      video.addEventListener('loadeddata', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('seeked', onReady);
      video.addEventListener('playing', onReady);
      video.addEventListener('timeupdate', onReady);
      video.addEventListener('error', (e) => {
        console.warn(`[mediaPool] Video load error for ${media.url}:`, e);
      });

      try {
        video.load();
      } catch {
        // Ignore load error
      }

      this.videoElements.set(media.id, video);
    }
    return video;
  }

  public getAudioElement(media: MediaItem): HTMLAudioElement {
    let audio = this.audioElements.get(media.id);
    if (!audio || audio.src !== media.url) {
      if (audio) {
        if (!audio.paused) audio.pause();
        audio.src = '';
      }
      audio = new Audio();
      if (media.url && !media.url.startsWith('blob:') && !media.url.startsWith('data:')) {
        audio.crossOrigin = 'anonymous';
      }
      audio.preload = 'auto';
      audio.src = media.url;
      audio.addEventListener('error', (e) => {
        console.warn(`[mediaPool] Audio load error for ${media.url}:`, e);
      });
      try {
        audio.load();
      } catch {
        // Ignore
      }
      this.audioElements.set(media.id, audio);
    }
    return audio;
  }

  public getImageElement(media: MediaItem): HTMLImageElement {
    let img = this.imageElements.get(media.id);
    if (!img || img.src !== media.url) {
      img = new Image();
      if (media.url && !media.url.startsWith('blob:') && !media.url.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => this.notifyFrameReady();
      img.onerror = (e) => {
        console.warn(`[mediaPool] Image load error for ${media.url}:`, e);
      };
      img.src = media.url;
      this.imageElements.set(media.id, img);
    }
    return img;
  }

  public syncVideoPlayback(media: MediaItem, targetTime: number, isPlaying: boolean) {
    // If media is procedural motion graphic, no HTML5 video element sync is required
    if (media.proceduralType || (media.source === 'sample' && !media.url.startsWith('data:video/mp4'))) {
      return;
    }

    const video = this.getVideoElement(media);
    const clampedTime = Math.max(0, Math.min(media.duration || 9999, targetTime));

    if (!isPlaying) {
      if (!video.paused) {
        video.pause();
      }
      video.playbackRate = 1.0;
      // When scrubbing, update currentTime smoothly
      if (Math.abs(video.currentTime - clampedTime) > 0.02) {
        try {
          video.currentTime = clampedTime;
        } catch {
          // Ignore seek errors
        }
      }
      return;
    }

    // When isPlaying is true
    if (video.paused && !this.pendingPlayPromises.has(media.id)) {
      try {
        video.playbackRate = 1.0;
        if (Math.abs(video.currentTime - clampedTime) > 0.08 && !video.seeking) {
          video.currentTime = clampedTime;
        }
        const p = video.play();
        if (p !== undefined) {
          this.pendingPlayPromises.set(media.id, p);
          p.then(() => {
            this.pendingPlayPromises.delete(media.id);
            if (video.videoWidth > 0 && video.readyState >= 2 && !video.seeking) {
              this.cacheFrame(media.id, video);
            }
            this.notifyFrameReady();
          }).catch(() => {
            this.pendingPlayPromises.delete(media.id);
          });
        }
      } catch {
        // Ignore
      }
    } else if (!video.paused) {
      const drift = clampedTime - video.currentTime;
      const absDrift = Math.abs(drift);

      // Avoid abrupt hard seek while actively playing unless drift is severe (> 2.5s)
      if (absDrift > 2.5 && !video.seeking) {
        try {
          video.currentTime = clampedTime;
        } catch {
          // Ignore
        }
      } else if (absDrift > 0.15) {
        // Gentle deadband (> 150ms) prevents frame cadence judder caused by rapid playbackRate switching
        if (drift > 0) {
          if (absDrift > 0.6) video.playbackRate = 1.18;
          else video.playbackRate = 1.05;
        } else {
          if (absDrift > 0.6) video.playbackRate = 0.85;
          else video.playbackRate = 0.95;
        }
      } else if (video.playbackRate !== 1.0) {
        video.playbackRate = 1.0;
      }
    }
  }

  public async startExportPlayback(media: MediaItem, targetTime: number): Promise<number> {
    if (media.proceduralType || (media.source === 'sample' && !media.url.startsWith('data:video/mp4'))) {
      return targetTime;
    }

    const video = this.getVideoElement(media);
    const clampedTime = Math.max(0, Math.min(media.duration || 9999, targetTime));
    video.playbackRate = 1.0;

    if (Math.abs(video.currentTime - clampedTime) > 0.02) {
      await this.syncMediaSeek(media, clampedTime, 0.01);
    }

    try {
      const p = video.play();
      if (p !== undefined) {
        this.pendingPlayPromises.set(media.id, p);
        await p.finally(() => {
          this.pendingPlayPromises.delete(media.id);
        });
      }
      // Wait for the decoder pipeline to present its first active rolling frame
      await this.waitForVideoFrame(video, 140);
    } catch {
      this.pendingPlayPromises.delete(media.id);
    }

    return video.currentTime;
  }

  public syncMediaSeek(media: MediaItem, mediaTime: number, tolerance = 0.03): Promise<void> {
    if (media.proceduralType || (media.source === 'sample' && !media.url.startsWith('data:video/mp4'))) {
      return Promise.resolve();
    }
    const video = this.getVideoElement(media);
    const clampedTime = Math.max(0, Math.min(media.duration || 9999, mediaTime));

    return new Promise((resolve) => {
      if (Math.abs(video.currentTime - clampedTime) <= tolerance && !video.seeking && video.readyState >= 2) {
        if (video.videoWidth > 0) {
          this.cacheFrame(media.id, video);
        }
        resolve();
        return;
      }

      let finished = false;
      const finish = async () => {
        if (finished) return;
        finished = true;
        video.removeEventListener('seeked', handleSeeked);
        await this.waitForVideoFrame(video, 80);
        if (video.videoWidth > 0 && video.readyState >= 2) {
          this.cacheFrame(media.id, video);
        }
        resolve();
      };

      const handleSeeked = () => {
        void finish();
      };

      video.addEventListener('seeked', handleSeeked, { once: true });
      setTimeout(() => {
        void finish();
      }, 600);

      try {
        video.currentTime = clampedTime;
      } catch {
        void finish();
      }
    });
  }

  public async preCueMedia(media: MediaItem, targetTime: number, tolerance = 0.04): Promise<void> {
    if (media.proceduralType || (media.source === 'sample' && !media.url.startsWith('data:video/mp4'))) {
      return;
    }
    const video = this.getVideoElement(media);
    const clampedTime = Math.max(0, Math.min(media.duration || 9999, targetTime));

    if (
      Math.abs(video.currentTime - clampedTime) <= tolerance &&
      !video.seeking &&
      video.readyState >= 2 &&
      video.videoWidth > 0 &&
      this.frameCache.has(media.id)
    ) {
      return;
    }

    await this.syncMediaSeek(media, clampedTime, tolerance);
  }

  public pauseAll() {
    this.videoElements.forEach((video) => {
      if (!video.paused) video.pause();
      video.playbackRate = 1.0;
    });
    this.audioElements.forEach((audio) => {
      if (!audio.paused) audio.pause();
    });
  }

  public remove(mediaId: string) {
    const video = this.videoElements.get(mediaId);
    if (video) {
      if (!video.paused) video.pause();
      video.src = '';
      this.videoElements.delete(mediaId);
    }
    const audio = this.audioElements.get(mediaId);
    if (audio) {
      if (!audio.paused) audio.pause();
      audio.src = '';
      this.audioElements.delete(mediaId);
    }
    this.imageElements.delete(mediaId);
    this.pendingPlayPromises.delete(mediaId);
    this.frameCache.delete(mediaId);
  }

  public clear() {
    this.pauseAll();
    this.videoElements.forEach((v) => {
      v.src = '';
    });
    this.audioElements.forEach((a) => {
      a.src = '';
    });
    this.videoElements.clear();
    this.audioElements.clear();
    this.imageElements.clear();
    this.pendingPlayPromises.clear();
    this.frameCache.clear();
  }
}

export const mediaPool = new MediaPool();


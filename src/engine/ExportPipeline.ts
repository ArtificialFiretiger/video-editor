import fixWebmDuration from 'fix-webm-duration';
import {
  ProjectSettings,
  TimelineClip,
  TimelineTrack,
  MediaItem,
  ExportProgress,
} from '../types';
import { compositor } from './Compositor';
import { mediaPool } from './mediaPool';
import { audioEngine } from './AudioEngine';

export class ExportPipeline {
  private isCancelled = false;
  private currentRecorder: MediaRecorder | null = null;
  private currentAnimId: number | null = null;

  public cancel() {
    this.isCancelled = true;
    if (this.currentAnimId !== null) {
      cancelAnimationFrame(this.currentAnimId);
      this.currentAnimId = null;
    }
    if (this.currentRecorder && this.currentRecorder.state === 'recording') {
      try {
        this.currentRecorder.stop();
      } catch {
        // Ignore stop error on cancellation
      }
    }
    audioEngine.setMonitorMuted(false);
    audioEngine.stopAll();
    mediaPool.pauseAll();
  }

  public async exportVideo(
    settings: ProjectSettings,
    tracks: TimelineTrack[],
    clips: TimelineClip[],
    mediaMap: Map<string, MediaItem>,
    onProgress: (progress: ExportProgress) => void,
    canvasElement?: HTMLCanvasElement | null,
    format: 'webm' | 'mp4' = 'webm',
    options?: { addBlackFrame?: boolean }
  ): Promise<{ blob: Blob; url: string }> {
    this.isCancelled = false;
    mediaPool.setExporting(true);
    const addBlackFrame = options?.addBlackFrame ?? true;

    const releaseExportLock = () => {
      mediaPool.setExporting(false);
      mediaPool.notifyFrameReady();
    };

    try {
      // Calculate accurate project total duration based on all timeline clips
      const lastClipEnd = clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);
      const totalDuration = lastClipEnd > 0 ? lastClipEnd : (settings.duration || 10);
      const fps = settings.fps || 30;
      const totalFrames = Math.max(1, Math.ceil(totalDuration * fps));

      // Phase 1: Buffering & Asset Preloading
      onProgress({
        status: 'buffering',
        progress: 0,
        currentFrame: 0,
        totalFrames,
        currentTime: 0,
        totalTime: totalDuration,
        estimatedSecondsRemaining: Math.ceil(totalDuration),
      });

      // 1. Preload and decode all audio buffers to RAM for instantaneous start
      await audioEngine.preloadProjectAudio(clips, mediaMap);
      const audioCtx = audioEngine.getAudioContext();
      if (audioCtx.state === 'suspended') {
        try {
          await audioCtx.resume();
        } catch {
          // Ignore resume error
        }
      }
      if (this.isCancelled) {
        throw new Error('Export cancelled by user');
      }

    // 2. Pre-warm unique video elements once, pre-roll decoders, and park each at its earliest clip's sourceStart
    const sortedVideoClips = clips
      .filter((c) => c.type === 'video' && c.mediaId)
      .sort((a, b) => a.startTime - b.startTime);

    const earliestClipByMediaId = new Map<string, TimelineClip>();
    for (const clip of sortedVideoClips) {
      if (clip.mediaId && !earliestClipByMediaId.has(clip.mediaId)) {
        earliestClipByMediaId.set(clip.mediaId, clip);
      }
    }

    mediaPool.pauseAll();

    for (const [mediaId, earliestClip] of earliestClipByMediaId.entries()) {
      if (this.isCancelled) {
        throw new Error('Export cancelled by user');
      }
      const media = mediaMap.get(mediaId);
      if (media && !media.proceduralType && media.source !== 'sample') {
        const video = mediaPool.getVideoElement(media);
        if (video.readyState < 3) {
          await new Promise<void>((resolve) => {
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              video.removeEventListener('canplaythrough', finish);
              video.removeEventListener('canplay', onCanPlay);
              resolve();
            };
            const onCanPlay = () => {
              // Give a brief window for canplaythrough buffer, then proceed
              setTimeout(finish, 180);
            };
            video.addEventListener('canplaythrough', finish, { once: true });
            if (video.readyState >= 2) {
              onCanPlay();
            } else {
              video.addEventListener('canplay', onCanPlay, { once: true });
            }
            setTimeout(finish, 1500);
          });
        }

        // Pre-roll decoder once so hardware decode pipeline is warm, then park strictly at earliestClip.sourceStart
        try {
          video.playbackRate = 1.0;
          await mediaPool.syncMediaSeek(media, earliestClip.sourceStart, 0.005);
          const p = video.play();
          if (p) await p;
          await mediaPool.waitForVideoFrame(video, 80);
          video.pause();
        } catch {
          // Ignore autoplay or pre-roll restriction
        }
        await mediaPool.syncMediaSeek(media, earliestClip.sourceStart, 0.005);
      }
    }

    if (this.isCancelled) {
      throw new Error('Export cancelled by user');
    }

    // Phase 2: Setup Dedicated Canvas and Paced Capture Stream
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = settings.width;
    exportCanvas.height = settings.height;
    // Use opaque 2D context to prevent transparent texture alpha glitches / white flash
    const exportCtx = exportCanvas.getContext('2d', { alpha: false });
    if (exportCtx) {
      exportCtx.fillStyle = '#000000';
      exportCtx.fillRect(0, 0, settings.width, settings.height);
    }

    let previewCtx: CanvasRenderingContext2D | null = null;
    if (canvasElement) {
      canvasElement.width = settings.width;
      canvasElement.height = settings.height;
      previewCtx = canvasElement.getContext('2d');
      if (previewCtx) {
        previewCtx.fillStyle = '#000000';
        previewCtx.fillRect(0, 0, settings.width, settings.height);
      }
    }

    // Prefer manual captureStream(0) + requestFrame() to eliminate out-of-phase 3:2 pulldown / timer judder
    let videoStream = exportCanvas.captureStream(0);
    const rawVideoTrack = videoStream.getVideoTracks()[0] as
      | (MediaStreamTrack & { requestFrame?: () => void })
      | undefined;
    const supportsManualFrame = Boolean(rawVideoTrack && typeof rawVideoTrack.requestFrame === 'function');

    if (!supportsManualFrame) {
      videoStream = exportCanvas.captureStream(fps);
    }

    const emitVideoFrame = () => {
      if (supportsManualFrame && rawVideoTrack?.requestFrame) {
        try {
          rawVideoTrack.requestFrame();
        } catch {
          // Ignore requestFrame error if track ended
        }
      }
    };

    // Ensure audio stream is ready from WebAudio destination
    const audioStream = audioEngine.getOutputStream();
    const tracksToCombine: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    if (audioStream && audioStream.getAudioTracks().length > 0) {
      tracksToCombine.push(...audioStream.getAudioTracks());
    }

    const combinedStream = new MediaStream(tracksToCombine);

    // Determine container format and codec
    let chosenMimeType = '';
    const isMp4Requested = format === 'mp4';

    if (isMp4Requested) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4;codecs=avc1,mp4a.40.2')) {
        chosenMimeType = 'video/mp4;codecs=avc1,mp4a.40.2';
      } else if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4')) {
        chosenMimeType = 'video/mp4';
      }
    }

    if (!chosenMimeType) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')) {
        chosenMimeType = 'video/webm;codecs=vp9,opus';
      } else if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')) {
        chosenMimeType = 'video/webm;codecs=vp8,opus';
      } else {
        chosenMimeType = 'video/webm';
      }
    }

    const recorder = new MediaRecorder(combinedStream, {
      mimeType: chosenMimeType,
      videoBitsPerSecond: 10_000_000, // 10 Mbps crisp quality
      audioBitsPerSecond: 192_000,
    });
    this.currentRecorder = recorder;

    const recordedChunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        recordedChunks.push(e.data);
      }
    };

    return await new Promise((resolve, reject) => {
      let isFinalizing = false;
      let recordingStartedPerf = performance.now();
      let recordingStoppedPerf = 0;

      const cleanUp = () => {
        if (this.currentAnimId !== null) {
          cancelAnimationFrame(this.currentAnimId);
          this.currentAnimId = null;
        }
        audioEngine.setMonitorMuted(false);
        audioEngine.stopAll();
        mediaPool.pauseAll();
      };

      recorder.onstop = async () => {
        cleanUp();
        this.currentRecorder = null;

        if (this.isCancelled) {
          reject(new Error('Export cancelled by user'));
          return;
        }

        try {
          const rawBlob = new Blob(recordedChunks, { type: chosenMimeType });
          let finalBlob = rawBlob;
          const actualRecordedMs =
            recordingStoppedPerf > recordingStartedPerf
              ? recordingStoppedPerf - recordingStartedPerf
              : totalDuration * 1000;

          // Fix duration metadata in WebM files so players and progress bars work accurately
          if (chosenMimeType.includes('webm')) {
            try {
              finalBlob = await fixWebmDuration(rawBlob, actualRecordedMs);
            } catch (err) {
              console.warn('fixWebmDuration notice:', err);
              finalBlob = rawBlob;
            }
          }

          const url = URL.createObjectURL(finalBlob);

          onProgress({
            status: 'completed',
            progress: 100,
            currentFrame: totalFrames,
            totalFrames,
            currentTime: totalDuration,
            totalTime: totalDuration,
            exportedBlob: finalBlob,
            exportedBlobUrl: url,
            exportedSize: finalBlob.size,
          });

          resolve({ blob: finalBlob, url });
        } catch (err) {
          reject(err);
        }
      };

      recorder.onerror = (e) => {
        cleanUp();
        this.currentRecorder = null;
        reject(new Error(`Recorder error: ${e}`));
      };

      // Mute local speakers during export (so user isn't blasted), but route full audio to stream
      audioEngine.setMonitorMuted(true);

      const frameDurationMs = 1000 / fps;
      const preCuedClipIds = new Set<string>();
      let startPerfTime = 0;
      let lastEmittedFrameIndex = -1;
      let lastProgressEmitPerf = 0;

      const renderAndEmitFrame = (renderTime: number, clockTime: number, frameIdx: number) => {
        // 1. Sync active video clips in continuous playback mode
        const activeVideoClips = clips.filter(
          (c) => c.type === 'video' && clockTime >= c.startTime && clockTime < c.startTime + c.duration
        );
        const activeMediaIds = new Set(activeVideoClips.map((c) => c.mediaId).filter(Boolean));

        // 2. Look-ahead pre-cueing for upcoming clips whose media is NOT currently active
        const upcomingClips = clips.filter(
          (c) =>
            c.type === 'video' &&
            c.mediaId &&
            !preCuedClipIds.has(c.id) &&
            !activeMediaIds.has(c.mediaId) &&
            c.startTime > clockTime &&
            c.startTime <= clockTime + 1.0
        );
        upcomingClips.forEach((clip) => {
          preCuedClipIds.add(clip.id);
          const media = mediaMap.get(clip.mediaId!);
          if (media) {
            void mediaPool.preCueMedia(media, clip.sourceStart, 0.01);
          }
        });

        activeVideoClips.forEach((clip) => {
          if (clip.mediaId) {
            const media = mediaMap.get(clip.mediaId);
            if (media) {
              const mediaTime = Math.max(0, clip.sourceStart + (clockTime - clip.startTime));
              mediaPool.syncVideoPlayback(media, mediaTime, true);
            }
          }
        });

        // 3. Pause video media elements that have no active clip at clockTime
        const inactiveMediaIds = new Set<string>();
        clips.forEach((c) => {
          if (c.type === 'video' && c.mediaId && !activeMediaIds.has(c.mediaId)) {
            inactiveMediaIds.add(c.mediaId);
          }
        });
        inactiveMediaIds.forEach((mediaId) => {
          const media = mediaMap.get(mediaId);
          if (media && !media.proceduralType && media.source !== 'sample') {
            const video = mediaPool.getVideoElement(media);
            if (!video.paused) {
              video.pause();
              video.playbackRate = 1.0;
            }
          }
        });

        // 4. Composite frame to export canvas and push to captureStream
        compositor.render({
          canvas: exportCanvas,
          settings,
          tracks,
          clips,
          mediaMap,
          currentTime: renderTime,
          drawGizmo: false,
          showSafeAreas: false,
          isExporting: true,
        });

        emitVideoFrame();
        lastEmittedFrameIndex = frameIdx;

        if (previewCtx) {
          previewCtx.drawImage(exportCanvas, 0, 0);
        }
      };

      const renderLoop = (now: number) => {
        if (this.isCancelled) {
          cleanUp();
          if (recorder.state === 'recording') {
            recordingStoppedPerf = performance.now();
            recorder.stop();
          }
          return;
        }

        const elapsedSec = Math.max(0, (now - startPerfTime) / 1000);
        const clampedTime = Math.min(totalDuration, elapsedSec);
        const targetFrameIdx = Math.min(totalFrames, Math.floor(elapsedSec * fps));

        // Pace rendering to target FPS slots so captureStream receives uniform frames without 60Hz/120Hz aliasing
        if (targetFrameIdx > lastEmittedFrameIndex || clampedTime >= totalDuration) {
          const deterministicTime =
            clampedTime >= totalDuration ? totalDuration : Math.min(totalDuration, targetFrameIdx / fps);
          renderAndEmitFrame(deterministicTime, clampedTime, targetFrameIdx);
        }

        // Throttle React state updates (~10Hz) to prevent main-thread re-render jank during encoding
        if (now - lastProgressEmitPerf >= 100 || clampedTime >= totalDuration) {
          lastProgressEmitPerf = now;
          const progressPercent = Math.min(99, Math.round((clampedTime / totalDuration) * 100));
          const remainingSec = Math.max(0, Math.round(totalDuration - clampedTime));

          onProgress({
            status: 'rendering',
            progress: progressPercent,
            currentFrame: Math.min(totalFrames, targetFrameIdx),
            totalFrames,
            currentTime: clampedTime,
            totalTime: totalDuration,
            estimatedSecondsRemaining: remainingSec,
          });
        }

        if (clampedTime < totalDuration) {
          this.currentAnimId = requestAnimationFrame(renderLoop);
        } else if (!isFinalizing) {
          isFinalizing = true;
          cleanUp();

          // Wait 250ms for final audio packets and trailing video frames to flush through MediaRecorder
          setTimeout(() => {
            if (recorder.state === 'recording') {
              recordingStoppedPerf = performance.now();
              recorder.stop();
            }
          }, 250);
        }
      };

      const startInitialDecoders = async (): Promise<number> => {
        const initialVideoClips = sortedVideoClips.filter((c) => c.startTime <= 0.05 && c.mediaId);
        let initialTimelineOffset = 0;

        const playPromises = initialVideoClips.map(async (clip) => {
          const media = mediaMap.get(clip.mediaId!);
          if (!media || media.proceduralType || media.source === 'sample') return 0;
          const actualMediaTime = await mediaPool.startExportPlayback(media, clip.sourceStart);
          return Math.max(0, actualMediaTime - clip.sourceStart);
        });

        if (playPromises.length > 0) {
          const offsets = await Promise.all(playPromises);
          const validOffset = offsets.find((o) => Number.isFinite(o) && o >= 0) ?? 0;
          initialTimelineOffset = Math.min(0.12, validOffset);
        }

        return initialTimelineOffset;
      };

      const startRecordingProcess = async () => {
        if (addBlackFrame) {
          // Keep all clips paused at sourceStart while emitting a single crisp black initialization keyframe
          if (exportCtx) {
            exportCtx.fillStyle = '#000000';
            exportCtx.fillRect(0, 0, settings.width, settings.height);
          }
          if (previewCtx) {
            previewCtx.fillStyle = '#000000';
            previewCtx.fillRect(0, 0, settings.width, settings.height);
          }

          recordingStartedPerf = performance.now();
          recorder.start(250);
          emitVideoFrame();

          // Wait 1 frame interval for black keyframe + wake initial decoders cleanly during lead-in
          const [, initialOffset] = await Promise.all([
            new Promise<void>((r) => setTimeout(r, Math.max(20, Math.round(frameDurationMs)))),
            startInitialDecoders(),
          ]);

          if (this.isCancelled) {
            cleanUp();
            if (recorder.state === 'recording') recorder.stop();
            return;
          }

          // Align audio and master clock to the exact rolling position of the initial decoder
          await audioEngine.startPlayback(initialOffset, clips, tracks, mediaMap);
          startPerfTime = performance.now() - initialOffset * 1000;
          lastEmittedFrameIndex = -1;
          renderAndEmitFrame(initialOffset, initialOffset, Math.floor(initialOffset * fps));
        } else {
          // Pre-render Frame 0 before starting MediaRecorder, wake decoders first so Frame 0..N roll with zero lag
          compositor.render({
            canvas: exportCanvas,
            settings,
            tracks,
            clips,
            mediaMap,
            currentTime: 0,
            drawGizmo: false,
            showSafeAreas: false,
            isExporting: true,
          });
          if (previewCtx) {
            previewCtx.drawImage(exportCanvas, 0, 0);
          }

          const initialOffset = await startInitialDecoders();

          if (this.isCancelled) {
            cleanUp();
            throw new Error('Export cancelled by user');
          }

          compositor.render({
            canvas: exportCanvas,
            settings,
            tracks,
            clips,
            mediaMap,
            currentTime: initialOffset,
            drawGizmo: false,
            showSafeAreas: false,
            isExporting: true,
          });
          if (previewCtx) {
            previewCtx.drawImage(exportCanvas, 0, 0);
          }

          await audioEngine.startPlayback(initialOffset, clips, tracks, mediaMap);
          recordingStartedPerf = performance.now();
          recorder.start(250);
          emitVideoFrame();

          startPerfTime = performance.now() - initialOffset * 1000;
          lastEmittedFrameIndex = Math.floor(initialOffset * fps);
        }

        if (this.isCancelled) {
          cleanUp();
          if (recorder.state === 'recording') {
            recorder.stop();
          } else {
            throw new Error('Export cancelled by user');
          }
          return;
        }

        this.currentAnimId = requestAnimationFrame(renderLoop);
      };

      startRecordingProcess().catch((err) => {
        cleanUp();
        this.currentRecorder = null;
        reject(err);
      });
    });
    } finally {
      releaseExportLock();
    }
  }
}

export const exportPipeline = new ExportPipeline();

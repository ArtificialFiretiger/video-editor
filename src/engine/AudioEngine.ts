import { MediaItem, TimelineClip, TimelineTrack } from '../types';

interface ScheduledSource {
  sourceNode: AudioBufferSourceNode;
  gainNode: GainNode;
  pannerNode?: StereoPannerNode;
  clipId: string;
  trackId: string;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private destinationNode: MediaStreamAudioDestinationNode | null = null;

  private bufferCache: Map<string, AudioBuffer> = new Map();
  private noAudioMediaIds: Set<string> = new Set();
  private decodingPromises: Map<string, Promise<AudioBuffer | null>> = new Map();
  private scheduledSources: ScheduledSource[] = [];

  private isPlaying = false;
  private currentPlayheadTime = 0;

  private monitorGain: GainNode | null = null;
  private isMonitorMuted = false;

  public getAudioContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-1.5, 0);
      this.compressor.knee.setValueAtTime(6, 0);
      this.compressor.ratio.setValueAtTime(6, 0);
      this.compressor.attack.setValueAtTime(0.003, 0);
      this.compressor.release.setValueAtTime(0.1, 0);

      this.monitorGain = this.ctx.createGain();
      this.monitorGain.gain.setValueAtTime(this.isMonitorMuted ? 0 : 1, 0);

      this.destinationNode = this.ctx.createMediaStreamDestination();

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.monitorGain);
      this.monitorGain.connect(this.ctx.destination);
      this.compressor.connect(this.destinationNode);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMonitorMuted(muted: boolean) {
    this.isMonitorMuted = muted;
    if (this.monitorGain && this.ctx) {
      try {
        this.monitorGain.gain.setValueAtTime(muted ? 0 : 1, this.ctx.currentTime);
      } catch {
        this.monitorGain.gain.value = muted ? 0 : 1;
      }
    }
  }

  public getOutputStream(): MediaStream | null {
    if (!this.destinationNode) {
      this.getAudioContext();
    }
    return this.destinationNode ? this.destinationNode.stream : null;
  }

  public setMasterVolume(volume: number) {
    if (this.masterGain && this.ctx) {
      const target = Math.max(0, Math.min(2, volume));
      try {
        this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
      } catch {
        this.masterGain.gain.value = target;
      }
    }
  }

  public async preloadProjectAudio(clips: TimelineClip[], mediaMap: Map<string, MediaItem>): Promise<void> {
    const audioClips = clips.filter((c) => (c.type === 'audio' || c.type === 'video') && c.mediaId);
    await Promise.all(
      audioClips.map(async (clip) => {
        const media = mediaMap.get(clip.mediaId!);
        if (media) {
          await this.getAudioBuffer(media);
        }
      })
    );
  }

  /**
   * Directly cache an in-memory AudioBuffer (e.g. from synthesis or pre-decoding)
   */
  public setCachedBuffer(id: string, buffer: AudioBuffer) {
    this.bufferCache.set(id, buffer);
  }

  // Pre-decode and cache audio buffers for instant, zero-latency playback
  public async getAudioBuffer(media: MediaItem): Promise<AudioBuffer | null> {
    if (!media.url) return null;
    if (this.noAudioMediaIds.has(media.id)) return null;

    if (this.bufferCache.has(media.id)) {
      return this.bufferCache.get(media.id)!;
    }

    if (this.decodingPromises.has(media.id)) {
      return this.decodingPromises.get(media.id)!;
    }

    const decodePromise = (async () => {
      try {
        const ctx = this.getAudioContext();
        const response = await fetch(media.url);
        if (!response.ok) {
          throw new Error(`Failed to load audio: ${response.statusText}`);
        }
        const arrayBuffer = await response.arrayBuffer();
        const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
        this.bufferCache.set(media.id, audioBuffer);
        this.decodingPromises.delete(media.id);
        return audioBuffer;
      } catch {
        // If file doesn't have an audio track (e.g. synthetic WebM video), remember and ignore quietly
        this.noAudioMediaIds.add(media.id);
        this.decodingPromises.delete(media.id);
        return null;
      }
    })();

    this.decodingPromises.set(media.id, decodePromise);
    return decodePromise;
  }

  /**
   * Start sample-accurate scheduled playback for all timeline audio clips
   */
  public async startPlayback(
    timelineTime: number,
    clips: TimelineClip[],
    tracks: TimelineTrack[],
    mediaMap: Map<string, MediaItem>
  ) {
    const ctx = this.getAudioContext();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore
      }
    }

    this.stopAll(false);
    this.isPlaying = true;
    this.currentPlayheadTime = timelineTime;

    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const audioClips = clips.filter((c) => c.type === 'audio' || c.type === 'video');
    const playStartTime = ctx.currentTime;

    for (const clip of audioClips) {
      if (!clip.mediaId) continue;
      const track = trackMap.get(clip.trackId);
      const isTrackMuted = track ? track.muted : false;
      const trackVolume = track ? track.volume : 1;

      if (isTrackMuted || clip.audio.muted || clip.audio.volume <= 0) continue;

      const clipEnd = clip.startTime + clip.duration;
      if (clipEnd <= timelineTime) continue; // Clip already finished before current playhead

      const media = mediaMap.get(clip.mediaId);
      if (!media) continue;

      // Calculate scheduling timing relative to playhead
      let initialStartAtCtxTime: number;
      let initialSourceOffset: number;
      let initialDurationToPlay: number;
      let offsetInClip = 0;

      if (timelineTime >= clip.startTime) {
        // Playhead is currently inside this clip
        offsetInClip = timelineTime - clip.startTime;
        initialSourceOffset = clip.sourceStart + offsetInClip;
        initialDurationToPlay = Math.max(0, clip.duration - offsetInClip);
        initialStartAtCtxTime = playStartTime;
      } else {
        // Clip will start in the future
        offsetInClip = 0;
        initialSourceOffset = clip.sourceStart;
        initialDurationToPlay = clip.duration;
        initialStartAtCtxTime = playStartTime + (clip.startTime - timelineTime);
      }

      if (initialDurationToPlay <= 0.02) continue;

      const scheduleNode = (buffer: AudioBuffer) => {
        if (!this.isPlaying) return;

        const currentCtxTime = ctx.currentTime;
        const nowDelta = Math.max(0, currentCtxTime - playStartTime);

        let effectiveStartAt = initialStartAtCtxTime;
        let effectiveOffset = initialSourceOffset;
        let effectiveDuration = initialDurationToPlay;

        if (timelineTime >= clip.startTime) {
          // Playhead was already inside clip when playback started
          effectiveOffset = initialSourceOffset + nowDelta;
          effectiveDuration = initialDurationToPlay - nowDelta;
          effectiveStartAt = currentCtxTime;
        } else {
          // Future clip
          if (effectiveStartAt < currentCtxTime) {
            const lateDelta = currentCtxTime - effectiveStartAt;
            effectiveOffset = initialSourceOffset + lateDelta;
            effectiveDuration = initialDurationToPlay - lateDelta;
            effectiveStartAt = currentCtxTime;
          }
        }

        const maxSourceOffset = Math.max(0, Math.min(buffer.duration - 0.01, effectiveOffset));
        const maxDuration = Math.max(0, Math.min(effectiveDuration, buffer.duration - maxSourceOffset));
        if (maxDuration <= 0.02) return;

        try {
          const sourceNode = ctx.createBufferSource();
          sourceNode.buffer = buffer;

          const gainNode = ctx.createGain();
          const targetVol = Math.max(0, Math.min(2, clip.audio.volume * trackVolume));

          const rampStart = Math.max(ctx.currentTime, effectiveStartAt);
          const currentOffsetInClip = Math.max(0, effectiveOffset - clip.sourceStart);
          const fadeInSec = Math.max(0, clip.audio.fadeIn || 0);
          const fadeOutSec = Math.max(0, clip.audio.fadeOut || 0);
          const clipDuration = clip.duration;
          const segmentEndCtxTime = rampStart + maxDuration;

          // If target volume is effectively 0, mute immediately
          if (targetVol <= 0.0001) {
            gainNode.gain.setValueAtTime(0, rampStart);
          } else {
            let isInFadeIn = false;
            let fadeInEndCtxTime = rampStart;

            // Handle Fade-In
            if (fadeInSec > 0 && currentOffsetInClip < fadeInSec) {
              isInFadeIn = true;
              const ratio = Math.max(0, currentOffsetInClip / fadeInSec);
              const startGain = Math.max(0.0001, targetVol * ratio);
              const remainingFadeIn = fadeInSec - currentOffsetInClip;
              fadeInEndCtxTime = rampStart + remainingFadeIn;

              gainNode.gain.setValueAtTime(startGain, rampStart);
              gainNode.gain.linearRampToValueAtTime(targetVol, fadeInEndCtxTime);
            } else {
              // 5ms micro-ramp to eliminate start DC pops
              gainNode.gain.setValueAtTime(0.0001, rampStart);
              gainNode.gain.linearRampToValueAtTime(targetVol, rampStart + 0.005);
            }

            // Handle Fade-Out
            if (fadeOutSec > 0) {
              const fadeOutStartOffset = Math.max(0, clipDuration - fadeOutSec);
              const timeUntilFadeOut = fadeOutStartOffset - currentOffsetInClip;

              if (timeUntilFadeOut > 0) {
                // Fade out begins in the future
                const fadeOutStartCtxTime = rampStart + timeUntilFadeOut;
                const minNextEvent = isInFadeIn ? fadeInEndCtxTime : rampStart + 0.005;

                if (fadeOutStartCtxTime >= minNextEvent && fadeOutStartCtxTime < segmentEndCtxTime) {
                  gainNode.gain.setValueAtTime(targetVol, fadeOutStartCtxTime);
                  gainNode.gain.linearRampToValueAtTime(0.0001, segmentEndCtxTime);
                } else if (fadeOutStartCtxTime < minNextEvent && minNextEvent < segmentEndCtxTime) {
                  // If fade-in and fade-out overlap
                  gainNode.gain.linearRampToValueAtTime(0.0001, segmentEndCtxTime);
                }
              } else {
                // Playback started within the fade-out window
                const remainingTime = Math.max(0, clipDuration - currentOffsetInClip);
                const outRatio = Math.max(0, Math.min(1, remainingTime / fadeOutSec));
                const currentOutVol = Math.max(0.0001, targetVol * outRatio);

                gainNode.gain.cancelScheduledValues(rampStart);
                gainNode.gain.setValueAtTime(currentOutVol, rampStart);
                gainNode.gain.linearRampToValueAtTime(0.0001, segmentEndCtxTime);
              }
            }
          }

          let pannerNode: StereoPannerNode | undefined;
          try {
            pannerNode = ctx.createStereoPanner();
            pannerNode.pan.setValueAtTime(clip.audio.pan || 0, rampStart);
          } catch {
            // Panner fallback
          }

          sourceNode.connect(gainNode);
          if (pannerNode && this.masterGain) {
            gainNode.connect(pannerNode);
            pannerNode.connect(this.masterGain);
          } else if (this.masterGain) {
            gainNode.connect(this.masterGain);
          }

          sourceNode.start(rampStart, maxSourceOffset, maxDuration);

          const scheduledItem: ScheduledSource = {
            sourceNode,
            gainNode,
            pannerNode,
            clipId: clip.id,
            trackId: clip.trackId,
          };

          this.scheduledSources.push(scheduledItem);

          sourceNode.onended = () => {
            const idx = this.scheduledSources.indexOf(scheduledItem);
            if (idx !== -1) {
              this.scheduledSources.splice(idx, 1);
            }
          };
        } catch (err) {
          console.warn('AudioEngine: Error scheduling audio source:', err);
        }
      };

      const cachedBuffer = this.bufferCache.get(media.id);
      if (cachedBuffer) {
        scheduleNode(cachedBuffer);
      } else {
        this.getAudioBuffer(media).then((buf) => {
          if (buf && this.isPlaying) {
            scheduleNode(buf);
          }
        });
      }
    }
  }

  /**
   * Dynamically update volume/pan of currently playing sources without stopping playback
   */
  public updateLiveVolume(tracks: TimelineTrack[], clips: TimelineClip[]) {
    if (!this.ctx || this.scheduledSources.length === 0) return;
    const trackMap = new Map(tracks.map((t) => [t.id, t]));
    const clipMap = new Map(clips.map((c) => [c.id, c]));
    const now = this.ctx.currentTime;

    this.scheduledSources.forEach(({ gainNode, pannerNode, clipId, trackId }) => {
      const track = trackMap.get(trackId);
      const clip = clipMap.get(clipId);
      if (!track || !clip) return;

      const isMuted = track.muted || clip.audio.muted;
      const targetVol = isMuted ? 0 : Math.max(0, Math.min(2, clip.audio.volume * track.volume));

      try {
        gainNode.gain.setTargetAtTime(targetVol, now, 0.015);
        if (pannerNode && pannerNode.pan) {
          pannerNode.pan.setTargetAtTime(clip.audio.pan || 0, now, 0.02);
        }
      } catch {
        // Ignore
      }
    });
  }

  /**
   * Sync audio playback state with timeline
   */
  public syncAudioPlayback(
    currentTime: number,
    isPlaying: boolean,
    clips: TimelineClip[],
    tracks: TimelineTrack[],
    mediaMap: Map<string, MediaItem>,
    forceSeek = false
  ) {
    if (!isPlaying) {
      if (this.isPlaying) {
        this.stopAll(true);
      }
      return;
    }

    if (!this.isPlaying || forceSeek) {
      this.startPlayback(currentTime, clips, tracks, mediaMap);
    }
    this.currentPlayheadTime = currentTime;
  }

  /**
   * Stop all active audio nodes smoothly with a gentle 5ms ramp-down to eliminate pops
   */
  public stopAll(clearPlayingState = true) {
    if (clearPlayingState) {
      this.isPlaying = false;
    }
    if (!this.ctx) return;

    const stopTime = this.ctx.currentTime;
    const sourcesToStop = [...this.scheduledSources];
    this.scheduledSources = [];

    sourcesToStop.forEach(({ sourceNode, gainNode, pannerNode }) => {
      try {
        gainNode.gain.cancelScheduledValues(stopTime);
        gainNode.gain.setValueAtTime(gainNode.gain.value, stopTime);
        gainNode.gain.linearRampToValueAtTime(0.0001, stopTime + 0.005);
        sourceNode.stop(stopTime + 0.008);
        setTimeout(() => {
          try {
            sourceNode.disconnect();
            gainNode.disconnect();
            if (pannerNode) pannerNode.disconnect();
          } catch {
            // Ignore
          }
        }, 30);
      } catch {
        try {
          sourceNode.stop();
          sourceNode.disconnect();
          gainNode.disconnect();
        } catch {
          // Ignore stop errors on already completed nodes
        }
      }
    });
  }

  public clearBufferCache() {
    this.stopAll(true);
    this.bufferCache.clear();
    this.noAudioMediaIds.clear();
    this.decodingPromises.clear();
  }

  public destroy() {
    this.stopAll(true);
    this.clearBufferCache();
    if (this.ctx && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }
}

export const audioEngine = new AudioEngine();


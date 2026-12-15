import {
  ProjectSettings,
  TimelineClip,
  TimelineTrack,
  MediaItem,
  ClipTextConfig,
} from '../types';
import { mediaPool } from './mediaPool';
import { renderProceduralVideoFrame } from '../services/sampleMedia';

export interface RenderOptions {
  canvas: HTMLCanvasElement;
  settings: ProjectSettings;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  mediaMap: Map<string, MediaItem>;
  currentTime: number;
  selectedClipId?: string | null;
  drawGizmo?: boolean;
  showSafeAreas?: boolean;
  isExporting?: boolean;
}

export class Compositor {
  /**
   * Main rendering pass onto the target canvas
   */
  public render(options: RenderOptions) {
    const {
      canvas,
      settings,
      tracks,
      clips,
      mediaMap,
      currentTime,
      selectedClipId,
      drawGizmo = false,
      showSafeAreas = false,
      isExporting = false,
    } = options;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Ensure canvas dimensions match project settings
    if (canvas.width !== settings.width || canvas.height !== settings.height) {
      canvas.width = settings.width;
      canvas.height = settings.height;
    }

    const { width, height } = settings;

    // 1. Clear background
    ctx.save();
    ctx.fillStyle = settings.backgroundColor || '#000000';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // 2. Sort tracks from bottom to top (highest order rendered first, or lower tracks first)
    // Audio tracks don't render to canvas; Video tracks render first, Text tracks render on top
    const renderableTracks = tracks
      .filter((t) => !t.muted && (t.type === 'video' || t.type === 'text'))
      .sort((a, b) => b.order - a.order); // Reversed so lower order (e.g. order 0: Text) renders on top

    let selectedClipBounds: { x: number; y: number; width: number; height: number; rotation: number } | null = null;

    // 3. Render clips track by track
    renderableTracks.forEach((track) => {
      const trackClips = clips.filter((c) => c.trackId === track.id);

      trackClips.forEach((clip) => {
        const clipStart = clip.startTime;
        const clipEnd = clip.startTime + clip.duration;

        if (currentTime >= clipStart && currentTime < clipEnd) {
          const offsetInClip = currentTime - clipStart;
          const timeRemaining = clip.duration - offsetInClip;

          ctx.save();

          // Calculate transition & fade alphas
          let clipAlpha = clip.transform.opacity ?? 1;
          let blackOverlayAlpha = 0;

          // In-transition
          if (clip.transitionIn && clip.transitionIn.type !== 'none' && clip.transitionIn.duration > 0) {
            if (offsetInClip < clip.transitionIn.duration) {
              const inProgress = Math.max(0, Math.min(1, offsetInClip / clip.transitionIn.duration));
              const res = this.applyTransition(ctx, clip.transitionIn.type, inProgress, 'in', width, height);
              clipAlpha *= res.alphaMultiplier;
              if (res.blackOverlayAlpha > 0) {
                blackOverlayAlpha = Math.max(blackOverlayAlpha, res.blackOverlayAlpha);
              }
            }
          }

          // Out-transition
          if (clip.transitionOut && clip.transitionOut.type !== 'none' && clip.transitionOut.duration > 0) {
            if (timeRemaining <= clip.transitionOut.duration) {
              const outProgress = Math.max(0, Math.min(1, (clip.transitionOut.duration - timeRemaining) / clip.transitionOut.duration));
              const res = this.applyTransition(ctx, clip.transitionOut.type, outProgress, 'out', width, height);
              clipAlpha *= res.alphaMultiplier;
              if (res.blackOverlayAlpha > 0) {
                blackOverlayAlpha = Math.max(blackOverlayAlpha, res.blackOverlayAlpha);
              }
            }
          }

          // Apply calculated alpha
          ctx.globalAlpha = Math.max(0, Math.min(1, clipAlpha));

          if (clip.type === 'video' || clip.type === 'image') {
            const bounds = this.renderMediaClip(ctx, clip, mediaMap, offsetInClip, width, height, isExporting, drawGizmo);
            if (clip.id === selectedClipId && bounds) {
              selectedClipBounds = bounds;
            }
          } else if (clip.type === 'text' && clip.textConfig) {
            const bounds = this.renderTextClip(ctx, clip, clip.textConfig, width, height);
            if (clip.id === selectedClipId && bounds) {
              selectedClipBounds = bounds;
            }
          }

          // Render Fade from / to Black overlay if active
          if (blackOverlayAlpha > 0.001) {
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = '#000000';
            ctx.globalAlpha = Math.min(1, Math.max(0, blackOverlayAlpha));
            ctx.fillRect(0, 0, width, height);
            ctx.restore();
          }

          ctx.restore();
        }
      });
    });

    // 4. Safe Margins overlay (optional)
    if (showSafeAreas) {
      this.drawSafeMarginGuides(ctx, width, height, settings.presetId);
    }

    // 5. Transform Gizmo for selected clip
    if (drawGizmo && selectedClipBounds) {
      this.drawTransformGizmo(ctx, selectedClipBounds);
    }
  }

  /**
   * Apply visual transitions like Fade to/from Black, Cross Dissolve, Wipe, Slide, Circle, Zoom
   */
  private applyTransition(
    ctx: CanvasRenderingContext2D,
    type: string,
    progress: number,
    direction: 'in' | 'out',
    width: number,
    height: number
  ): { alphaMultiplier: number; blackOverlayAlpha: number } {
    const raw = Math.max(0, Math.min(1, progress));
    // Smooth cubic ease for fluid cinematic transitions
    const eased = raw * raw * (3 - 2 * raw);

    let alphaMultiplier = 1;
    let blackOverlayAlpha = 0;

    switch (type) {
      case 'fade-black': {
        // In: starts at solid black (1.0), clears to 0
        // Out: starts at 0, ramps to solid black (1.0)
        blackOverlayAlpha = direction === 'in' ? 1 - eased : eased;
        break;
      }

      case 'fade': {
        // Cross dissolve / Opacity fade:
        // In: starts at 0, ramps to 1
        // Out: starts at 1, ramps to 0
        alphaMultiplier = direction === 'in' ? eased : 1 - eased;
        break;
      }

      case 'wipe-left': {
        // Movement travels from right towards left
        ctx.beginPath();
        if (direction === 'in') {
          // Reveal new clip from right side moving leftward
          const wipeW = width * eased;
          ctx.rect(width - wipeW, 0, wipeW, height);
        } else {
          // Outgoing clip wiped away towards left (left section remains shrinking to 0)
          const wipeW = width * (1 - eased);
          ctx.rect(0, 0, wipeW, height);
        }
        ctx.clip();
        break;
      }

      case 'wipe-right': {
        // Movement travels from left towards right
        ctx.beginPath();
        if (direction === 'in') {
          // Reveal new clip from left side moving rightward
          const wipeW = width * eased;
          ctx.rect(0, 0, wipeW, height);
        } else {
          // Outgoing clip wiped away towards right (right section remains shrinking to 0)
          const wipeW = width * (1 - eased);
          ctx.rect(width - wipeW, 0, wipeW, height);
        }
        ctx.clip();
        break;
      }

      case 'slide-left': {
        // Clip travels towards the left
        if (direction === 'in') {
          // Enters from right (+width) moving to center (0)
          const shiftX = (1 - eased) * width;
          ctx.translate(shiftX, 0);
        } else {
          // Exits from center (0) moving towards left (-width)
          const shiftX = eased * width;
          ctx.translate(-shiftX, 0);
        }
        break;
      }

      case 'slide-right': {
        // Clip travels towards the right
        if (direction === 'in') {
          // Enters from left (-width) moving to center (0)
          const shiftX = (1 - eased) * width;
          ctx.translate(-shiftX, 0);
        } else {
          // Exits from center (0) moving towards right (+width)
          const shiftX = eased * width;
          ctx.translate(shiftX, 0);
        }
        break;
      }

      case 'circle-wipe': {
        const maxRadius = Math.hypot(width, height) / 2;
        ctx.beginPath();
        if (direction === 'in') {
          // Iris opens from center
          const currentRadius = Math.max(0.1, maxRadius * eased);
          ctx.arc(width / 2, height / 2, currentRadius, 0, Math.PI * 2);
        } else {
          // Iris closes down to center
          const currentRadius = Math.max(0.1, maxRadius * (1 - eased));
          ctx.arc(width / 2, height / 2, currentRadius, 0, Math.PI * 2);
        }
        ctx.clip();
        break;
      }

      case 'zoom-cross': {
        ctx.translate(width / 2, height / 2);
        if (direction === 'in') {
          // Starts scaled up (1.25x) and faded out (0), scales down to 1.0x at full opacity
          const scale = 1 + (1 - eased) * 0.25;
          ctx.scale(scale, scale);
          alphaMultiplier = eased;
        } else {
          // Scales up from 1.0x to 1.25x while fading out to 0
          const scale = 1 + eased * 0.25;
          ctx.scale(scale, scale);
          alphaMultiplier = 1 - eased;
        }
        ctx.translate(-width / 2, -height / 2);
        break;
      }
    }

    return { alphaMultiplier, blackOverlayAlpha };
  }

  /**
   * Render Video or Image frame
   */
  private renderMediaClip(
    ctx: CanvasRenderingContext2D,
    clip: TimelineClip,
    mediaMap: Map<string, MediaItem>,
    offsetInClip: number,
    canvasW: number,
    canvasH: number,
    isExporting: boolean = false,
    drawGizmo: boolean = false
  ): { x: number; y: number; width: number; height: number; rotation: number } | null {
    if (!clip.mediaId) return null;
    const media = mediaMap.get(clip.mediaId);
    if (!media) return null;

    const targetMediaTime = clip.sourceStart + offsetInClip;

    let sourceW = media.width || 1280;
    let sourceH = media.height || 720;

    // Apply Transformations: Center origin + clip X/Y + rotation + scale
    const centerX = canvasW / 2 + (clip.transform.x || 0);
    const centerY = canvasH / 2 + (clip.transform.y || 0);
    const scale = clip.transform.scale || 1;
    const rotationRad = ((clip.transform.rotation || 0) * Math.PI) / 180;

    // Calculate aspect fit size
    const mediaRatio = sourceW / sourceH;
    const canvasRatio = canvasW / canvasH;

    let drawW: number;
    let drawH: number;

    if (mediaRatio > canvasRatio) {
      drawW = canvasW * scale;
      drawH = (canvasW / mediaRatio) * scale;
    } else {
      drawH = canvasH * scale;
      drawW = (canvasH * mediaRatio) * scale;
    }

    ctx.save();
    ctx.translate(centerX, centerY);
    if (rotationRad !== 0) ctx.rotate(rotationRad);

    if (clip.type === 'video') {
      let drewFrame = false;

      // Check if this is a high-performance procedural motion graphic
      const proceduralType =
        media.proceduralType ||
        (media.source === 'sample'
          ? media.name.toLowerCase().includes('sunset')
            ? 'sunset'
            : media.name.toLowerCase().includes('countdown')
            ? 'countdown'
            : 'synthwave'
          : null);

      if (proceduralType) {
        ctx.save();
        ctx.translate(-drawW / 2, -drawH / 2);
        renderProceduralVideoFrame(ctx, proceduralType, drawW, drawH, targetMediaTime, media.duration || 8);
        ctx.restore();
        drewFrame = true;
      } else {
        const video = mediaPool.getVideoElement(media);
        const cached = mediaPool.getCachedFrame(media.id);
        const preferCacheDuringSeek = isExporting && video.seeking && cached && cached.width > 0;

        if (video.videoWidth > 0 && !preferCacheDuringSeek) {
          try {
            ctx.drawImage(video, -drawW / 2, -drawH / 2, drawW, drawH);
            drewFrame = true;
            if (!isExporting && video.readyState >= 2 && !video.seeking) {
              mediaPool.cacheFrame(media.id, video);
            }
          } catch {
            drewFrame = false;
          }
        }

        // Seamless fallback to cached frame if video element was not drawable (e.g. seeking / decoding)
        if (!drewFrame && cached && cached.width > 0) {
          try {
            ctx.drawImage(cached, -drawW / 2, -drawH / 2, drawW, drawH);
            drewFrame = true;
          } catch {
            drewFrame = false;
          }
        }
      }

      // Only draw placeholder in interactive edit mode when gizmo is active, NEVER during export or playback
      if (!drewFrame && !isExporting && drawGizmo) {
        const video = mediaPool.getVideoElement(media);
        if (!video || video.videoWidth === 0) {
          ctx.fillStyle = '#141414';
          ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
          ctx.strokeStyle = '#2a2a2a';
          ctx.lineWidth = 2;
          ctx.strokeRect(-drawW / 2, -drawH / 2, drawW, drawH);

          ctx.fillStyle = '#9ca3af';
          ctx.font = '600 20px Montserrat, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(media.name || 'Video Clip', 0, 0);
        }
      }
    } else if (clip.type === 'image') {
      const img = mediaPool.getImageElement(media);
      if (img.complete && img.naturalWidth > 0) {
        try {
          ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        } catch {
          // Ignore
        }
      }
    }

    ctx.restore();

    return {
      x: centerX - drawW / 2,
      y: centerY - drawH / 2,
      width: drawW,
      height: drawH,
      rotation: clip.transform.rotation || 0,
    };
  }

  /**
   * Render Text / Title overlay with typography, background pill, shadow, border
   */
  private renderTextClip(
    ctx: CanvasRenderingContext2D,
    clip: TimelineClip,
    cfg: ClipTextConfig,
    canvasW: number,
    canvasH: number
  ): { x: number; y: number; width: number; height: number; rotation: number } {
    const lines = cfg.text.split('\n');
    const fontSize = cfg.fontSize || 56;
    const lineHeight = fontSize * 1.25;

    ctx.font = `${cfg.fontWeight || '700'} ${fontSize}px "${cfg.fontFamily || 'Montserrat'}", sans-serif`;

    // Compute text block dimensions
    let maxLineWidth = 0;
    lines.forEach((line) => {
      const metrics = ctx.measureText(line);
      if (metrics.width > maxLineWidth) maxLineWidth = metrics.width;
    });

    const totalTextHeight = lines.length * lineHeight;
    const padding = cfg.backgroundPadding ?? 16;
    const boxW = maxLineWidth + padding * 2;
    const boxH = totalTextHeight + padding * 2;

    // Calculate position
    let posX = canvasW / 2 + (clip.transform.x || 0);
    let posY = canvasH / 2 + (clip.transform.y || 0);

    if (cfg.position === 'top') {
      posY = canvasH * 0.15 + (clip.transform.y || 0);
    } else if (cfg.position === 'bottom') {
      posY = canvasH * 0.85 + (clip.transform.y || 0);
    }

    const scale = clip.transform.scale || 1;
    const rotationRad = ((clip.transform.rotation || 0) * Math.PI) / 180;

    ctx.save();
    ctx.translate(posX, posY);
    if (rotationRad !== 0) ctx.rotate(rotationRad);
    if (scale !== 1) ctx.scale(scale, scale);

    // 1. Draw background pill/box if enabled
    if (cfg.backgroundColor && cfg.backgroundColor !== 'transparent') {
      ctx.fillStyle = cfg.backgroundColor;
      const rx = -boxW / 2;
      const ry = -boxH / 2;
      const radius = cfg.backgroundRadius ?? 8;

      ctx.beginPath();
      ctx.roundRect(rx, ry, boxW, boxH, radius);
      ctx.fill();
    }

    // 2. Text styling
    ctx.textAlign = cfg.textAlign || 'center';
    ctx.textBaseline = 'middle';

    lines.forEach((line, index) => {
      const lineY = -totalTextHeight / 2 + index * lineHeight + lineHeight / 2;
      let textX = 0;
      if (cfg.textAlign === 'left') textX = -boxW / 2 + padding;
      if (cfg.textAlign === 'right') textX = boxW / 2 - padding;

      // Stroke outline
      if (cfg.stroke) {
        ctx.strokeStyle = cfg.strokeColor || '#000000';
        ctx.lineWidth = cfg.strokeWidth || 3;
        ctx.lineJoin = 'round';
        ctx.strokeText(line, textX, lineY);
      }

      // Shadow
      if (cfg.shadow) {
        ctx.shadowColor = cfg.shadowColor || 'rgba(0,0,0,0.8)';
        ctx.shadowBlur = cfg.shadowBlur || 8;
        ctx.shadowOffsetX = 2;
        ctx.shadowOffsetY = 2;
      } else {
        ctx.shadowColor = 'transparent';
      }

      // Fill text
      ctx.fillStyle = cfg.color || '#FFFFFF';
      ctx.fillText(line, textX, lineY);
    });

    ctx.restore();

    return {
      x: posX - (boxW * scale) / 2,
      y: posY - (boxH * scale) / 2,
      width: boxW * scale,
      height: boxH * scale,
      rotation: clip.transform.rotation || 0,
    };
  }

  /**
   * Draw visual safe area guides for social media (TikTok 9:16, YouTube 16:9 safe zone)
   */
  private drawSafeMarginGuides(ctx: CanvasRenderingContext2D, width: number, height: number, presetId: string) {
    ctx.save();
    ctx.strokeStyle = 'rgba(234, 179, 8, 0.4)'; // Amber dashed lines
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);

    if (presetId === 'tiktok') {
      // 9:16 TikTok Safe Areas (top 15% header, bottom 20% caption/actions, right 12% buttons)
      const topSafe = height * 0.12;
      const bottomSafe = height * 0.82;
      const rightSafe = width * 0.86;

      ctx.strokeRect(width * 0.05, topSafe, rightSafe - width * 0.05, bottomSafe - topSafe);

      ctx.fillStyle = 'rgba(234, 179, 8, 0.6)';
      ctx.font = '14px monospace';
      ctx.fillText('TikTok / Reels UI Safe Zone', width * 0.08, topSafe + 24);
    } else {
      // Action Safe (90%) and Title Safe (80%) for 16:9
      ctx.strokeRect(width * 0.05, height * 0.05, width * 0.9, height * 0.9);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
      ctx.strokeRect(width * 0.1, height * 0.1, width * 0.8, height * 0.8);
    }

    ctx.restore();
  }

  /**
   * Draw interactive selection bounding box & handles
   */
  private drawTransformGizmo(
    ctx: CanvasRenderingContext2D,
    bounds: { x: number; y: number; width: number; height: number; rotation: number }
  ) {
    ctx.save();
    ctx.strokeStyle = '#0284c7'; // Sky-600
    ctx.lineWidth = 2;
    ctx.setLineDash([]);

    // Bounding box
    ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);

    // Corner handles
    const handleSize = 10;
    const corners = [
      { x: bounds.x, y: bounds.y },
      { x: bounds.x + bounds.width, y: bounds.y },
      { x: bounds.x, y: bounds.y + bounds.height },
      { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
    ];

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 2;

    corners.forEach((c) => {
      ctx.fillRect(c.x - handleSize / 2, c.y - handleSize / 2, handleSize, handleSize);
      ctx.strokeRect(c.x - handleSize / 2, c.y - handleSize / 2, handleSize, handleSize);
    });

    // Center pivot point
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;
    ctx.beginPath();
    ctx.arc(centerX, centerY, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#0284c7';
    ctx.fill();

    ctx.restore();
  }
}

export const compositor = new Compositor();

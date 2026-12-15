import { MediaItem } from '../types';
import { generateWaveformData } from './waveform';

/**
 * High-performance 60 FPS procedural frame generator.
 * Directly renders cinematic motion graphic scenes to canvas context at exact time 't'.
 */
export function renderProceduralVideoFrame(
  ctx: CanvasRenderingContext2D,
  type: 'synthwave' | 'sunset' | 'countdown' | string,
  width: number,
  height: number,
  t: number,
  durationSec = 8
) {
  // Draw background
  if (type === 'synthwave') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#0a0a1f');
    grad.addColorStop(0.6, '#240046');
    grad.addColorStop(1, '#ff007f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Cyberpunk Synthwave Ground Plane
    const horizon = height * 0.58;
    const groundH = height - horizon;

    // Ground base gradient
    const groundGrad = ctx.createLinearGradient(0, horizon, 0, height);
    groundGrad.addColorStop(0, '#10002b');
    groundGrad.addColorStop(1, '#040010');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, horizon, width, groundH);

    // Twinkling stars in sky
    for (let i = 0; i < 30; i++) {
      const sx = ((i * 157.3) % width);
      const sy = ((i * 79.1) % (horizon - 25));
      const starAlpha = 0.25 + 0.45 * Math.sin(t * 1.5 + i);
      ctx.fillStyle = `rgba(255, 255, 255, ${starAlpha})`;
      ctx.fillRect(sx, sy, 2, 2);
    }

    // Glowing sun
    const sunRadius = Math.min(width, height) * 0.16;
    const sunY = horizon - 20;
    ctx.beginPath();
    ctx.arc(width / 2, sunY, sunRadius, 0, Math.PI * 2);
    const sunGrad = ctx.createRadialGradient(width / 2, sunY, 10, width / 2, sunY, sunRadius);
    sunGrad.addColorStop(0, '#ffff00');
    sunGrad.addColorStop(0.65, '#ff0055');
    sunGrad.addColorStop(1, '#9d00ff');
    ctx.fillStyle = sunGrad;
    ctx.fill();

    // Retro sun horizontal cutouts (clean, static horizontal bands)
    ctx.fillStyle = '#0a0a1f';
    for (let b = 1; b <= 5; b++) {
      const barY = sunY + (b * (sunRadius / 6));
      const barH = 3 + b * 1.5;
      if (barY < horizon) {
        ctx.fillRect((width / 2) - sunRadius, barY, sunRadius * 2, barH);
      }
    }

    // Horizon glowing beam
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(width, horizon);
    ctx.stroke();

    // Stable perspective vertical rays converging at horizon center
    const numRays = 24;
    const raySpread = width * 1.8;
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.4)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= numRays; i++) {
      const bottomX = (width / 2) + ((i / numRays) - 0.5) * raySpread;
      ctx.beginPath();
      ctx.moveTo(width / 2, horizon);
      ctx.lineTo(bottomX, height);
      ctx.stroke();
    }

    // Continuous perspective horizontal lines moving forward with zero judder/jumping
    const numH = 16;
    const scrollSpeed = 0.45; // Smooth cycles per second
    for (let i = 0; i < numH; i++) {
      const prog = ((i / numH) + (t * scrollSpeed)) % 1.0;
      // Exponential power curve creates realistic 3D perspective spacing: dense near horizon, wide near camera
      const lineY = horizon + Math.pow(prog, 2.5) * groundH;
      const alpha = 0.12 + Math.pow(prog, 1.8) * 0.78;
      ctx.strokeStyle = `rgba(0, 240, 255, ${alpha})`;
      ctx.lineWidth = 1 + prog * 2.5;
      ctx.beginPath();
      ctx.moveTo(0, lineY);
      ctx.lineTo(width, lineY);
      ctx.stroke();
    }

    // Label
    ctx.fillStyle = '#00f0ff';
    ctx.font = 'bold 36px Montserrat, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CYBERPUNK NEON DRIVE', width / 2, 80);
  } else if (type === 'sunset') {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#f97316');
    grad.addColorStop(0.5, '#ec4899');
    grad.addColorStop(1, '#3b82f6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Animated particles / waves
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    for (let i = 0; i < 20; i++) {
      const px = (Math.sin(t * 0.8 + i) * 0.5 + 0.5) * width;
      const py = (Math.cos(t * 0.5 + i * 2) * 0.5 + 0.5) * height;
      ctx.beginPath();
      ctx.arc(px, py, 25 + Math.sin(t + i) * 10, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px Montserrat, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SUNSET GRADIENT VIBES', width / 2, height / 2 - 20);
  } else {
    // Countdown / Tech
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, width, height);

    // Radar circle
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 160, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 160, 0, (t % 2) * Math.PI);
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 10;
    ctx.stroke();

    const count = Math.max(1, Math.ceil(durationSec - (t % durationSec)));
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 96px Montserrat, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${count}`, width / 2, height / 2);

    ctx.font = '600 24px monospace';
    ctx.fillText(`FRAME TIMECODE: ${(t).toFixed(2)}s`, width / 2, height / 2 + 100);
  }

  // Timecode overlay in bottom right
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fillRect(width - 160, height - 50, 140, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = '16px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${t.toFixed(2)}s / ${durationSec}s`, width - 90, height - 32);
}

/**
 * Creates sample video media item instantly without slow real-time media recorder stalls.
 */
export async function createSyntheticVideoBlob(
  type: 'synthwave' | 'sunset' | 'countdown',
  durationSec = 8
): Promise<{ blob: Blob; url: string; width: number; height: number; duration: number; proceduralType: string }> {
  const width = 1280;
  const height = 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Render high-definition poster snapshot at t = 1.0s
  renderProceduralVideoFrame(ctx, type, width, height, 1.0, durationSec);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      const finalBlob = blob || new Blob([], { type: 'image/png' });
      const url = URL.createObjectURL(finalBlob);
      resolve({
        blob: finalBlob,
        url,
        width,
        height,
        duration: durationSec,
        proceduralType: type,
      });
    }, 'image/png');
  });
}

/**
 * Creates synthetic musical audio files in the browser using OfflineAudioContext
 */
export async function createSyntheticAudioBlob(
  type: 'synthwave' | 'acoustic' | 'whoosh',
  durationSec = 8
): Promise<{ blob: Blob; url: string; duration: number; waveformData: number[]; audioBuffer: AudioBuffer }> {
  const sampleRate = 44100;
  const totalSamples = Math.ceil(sampleRate * durationSec);
  const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);

  // Master compressor / limiter for zero distortion
  const masterLimiter = offlineCtx.createDynamicsCompressor();
  masterLimiter.threshold.setValueAtTime(-1.5, 0);
  masterLimiter.knee.setValueAtTime(6, 0);
  masterLimiter.ratio.setValueAtTime(12, 0);
  masterLimiter.attack.setValueAtTime(0.003, 0);
  masterLimiter.release.setValueAtTime(0.1, 0);
  masterLimiter.connect(offlineCtx.destination);

  if (type === 'synthwave') {
    // Warm 80s Synth Pad & Bassline
    const chords = [
      [220, 261.63, 329.63], // Am (A3, C4, E4)
      [174.61, 220, 261.63], // F (F3, A3, C4)
      [261.63, 329.63, 392], // C (C4, E4, G4)
      [196, 246.94, 293.66], // G (G3, B3, D4)
    ];

    const chordLen = durationSec / chords.length;

    // Warm Lowpass Filter
    const filter = offlineCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, 0);
    filter.Q.setValueAtTime(1.5, 0);
    filter.connect(masterLimiter);

    chords.forEach((chord, chordIdx) => {
      const startTime = chordIdx * chordLen;
      const endTime = Math.min(durationSec, startTime + chordLen);

      // Bass note
      const bassOsc = offlineCtx.createOscillator();
      const bassGain = offlineCtx.createGain();
      bassOsc.type = 'triangle';
      bassOsc.frequency.setValueAtTime(chord[0] / 2, startTime);

      bassGain.gain.setValueAtTime(0, startTime);
      bassGain.gain.linearRampToValueAtTime(0.2, startTime + 0.05);
      bassGain.gain.linearRampToValueAtTime(0.15, endTime - 0.05);
      bassGain.gain.linearRampToValueAtTime(0, endTime);

      bassOsc.connect(bassGain);
      bassGain.connect(masterLimiter);
      bassOsc.start(startTime);
      bassOsc.stop(endTime);

      // Chord voices
      chord.forEach((freq) => {
        const osc = offlineCtx.createOscillator();
        const gain = offlineCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, startTime);

        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(0.04, startTime + 0.08);
        gain.gain.linearRampToValueAtTime(0.03, endTime - 0.08);
        gain.gain.linearRampToValueAtTime(0, endTime);

        osc.connect(gain);
        gain.connect(filter);
        osc.start(startTime);
        osc.stop(endTime);
      });
    });
  } else if (type === 'acoustic') {
    // Soft Acoustic Chime Arpeggio
    const notes = [261.63, 329.63, 392, 523.25, 392, 329.63];
    const noteLen = 0.35;
    const totalNotes = Math.floor(durationSec / noteLen);

    for (let i = 0; i < totalNotes; i++) {
      const startTime = i * noteLen;
      const endTime = Math.min(durationSec, startTime + noteLen);
      const freq = notes[i % notes.length];

      const osc = offlineCtx.createOscillator();
      const gain = offlineCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(0.18, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, endTime - 0.01);
      gain.gain.linearRampToValueAtTime(0, endTime);

      osc.connect(gain);
      gain.connect(masterLimiter);
      osc.start(startTime);
      osc.stop(endTime);
    }
  } else {
    // Smooth Whoosh SFX Sweep
    const osc = offlineCtx.createOscillator();
    const filter = offlineCtx.createBiquadFilter();
    const gain = offlineCtx.createGain();

    osc.type = 'triangle';
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2, 0);

    filter.frequency.setValueAtTime(150, 0);
    filter.frequency.exponentialRampToValueAtTime(2800, durationSec * 0.45);
    filter.frequency.exponentialRampToValueAtTime(120, durationSec);

    gain.gain.setValueAtTime(0, 0);
    gain.gain.linearRampToValueAtTime(0.25, durationSec * 0.4);
    gain.gain.linearRampToValueAtTime(0, durationSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterLimiter);

    osc.start(0);
    osc.stop(durationSec);
  }

  const renderedBuffer = await offlineCtx.startRendering();

  // Convert AudioBuffer to WAV Blob
  const wavBlob = audioBufferToWavBlob(renderedBuffer);
  const url = URL.createObjectURL(wavBlob);
  const waveformData = await generateWaveformData(wavBlob, 100);

  return { blob: wavBlob, url, duration: durationSec, waveformData, audioBuffer: renderedBuffer };
}

// Convert AudioBuffer to standard WAV Blob
function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;

  const length = buffer.length * blockAlign;
  const bufferArray = new ArrayBuffer(44 + length);
  const view = new DataView(bufferArray);

  /* RIFF identifier */
  writeString(view, 0, 'RIFF');
  /* RIFF chunk length */
  view.setUint32(4, 36 + length, true);
  /* RIFF type */
  writeString(view, 8, 'WAVE');
  /* format chunk identifier */
  writeString(view, 12, 'fmt ');
  /* format chunk length */
  view.setUint32(16, 16, true);
  /* sample format (raw) */
  view.setUint16(20, format, true);
  /* channel count */
  view.setUint16(22, numChannels, true);
  /* sample rate */
  view.setUint32(24, sampleRate, true);
  /* byte rate (sample rate * block align) */
  view.setUint32(28, sampleRate * blockAlign, true);
  /* block align (channel count * bytes per sample) */
  view.setUint16(32, blockAlign, true);
  /* bits per sample */
  view.setUint16(34, bitDepth, true);
  /* data chunk identifier */
  writeString(view, 36, 'data');
  /* data chunk length */
  view.setUint32(40, length, true);

  // Write PCM audio data
  const channels = [];
  for (let i = 0; i < numChannels; i++) {
    channels.push(buffer.getChannelData(i));
  }

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let channel = 0; channel < numChannels; channel++) {
      const sample = Math.max(-1, Math.min(1, channels[channel][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
      offset += 2;
    }
  }

  return new Blob([bufferArray], { type: 'audio/wav' });
}

function writeString(view: DataView, offset: number, string: string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

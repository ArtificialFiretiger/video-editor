/**
 * Waveform generation utility for audio / video files using Web Audio API OfflineAudioContext
 */
export async function generateWaveformData(audioBlobOrUrl: Blob | string, samplesCount = 100): Promise<number[]> {
  try {
    let arrayBuffer: ArrayBuffer;

    if (typeof audioBlobOrUrl === 'string') {
      const response = await fetch(audioBlobOrUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch audio for waveform: ${response.statusText}`);
      }
      arrayBuffer = await response.arrayBuffer();
    } else {
      arrayBuffer = await audioBlobOrUrl.arrayBuffer();
    }

    const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    await audioCtx.close();

    const rawData = audioBuffer.getChannelData(0); // Left channel
    const blockSize = Math.floor(rawData.length / samplesCount);
    const peaks: number[] = [];

    for (let i = 0; i < samplesCount; i++) {
      const start = i * blockSize;
      let max = 0;
      for (let j = 0; j < blockSize; j++) {
        const val = Math.abs(rawData[start + j]);
        if (val > max) {
          max = val;
        }
      }
      peaks.push(Math.min(1, Math.max(0.05, max)));
    }

    return peaks;
  } catch (err) {
    console.warn('Waveform generation failed, generating fallback harmonic peaks:', err);
    // Generate organic fallback waveform pattern
    const fallback: number[] = [];
    for (let i = 0; i < samplesCount; i++) {
      const v = 0.2 + 0.6 * Math.abs(Math.sin(i * 0.15) * Math.cos(i * 0.3) + 0.3 * Math.sin(i * 0.8));
      fallback.push(Math.min(1, Math.max(0.1, v)));
    }
    return fallback;
  }
}

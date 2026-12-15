/**
 * iOS Safari silent-switch & AudioContext unlock helper.
 * 1. Sets navigator.audioSession.type = 'playback' (iOS 17+ Safari).
 * 2. Plays a tiny embedded silent WAV via HTMLAudioElement on user gesture
 *    to switch iOS audio routing into Media Playback category so Web Audio
 *    (Drone, Metronome, SoundTouch) plays even when the hardware mute switch is ON.
 */

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: {
    type: 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record';
  };
}

// Valid 44-byte RIFF/WAVE header + 160 bytes of 8kHz 8-bit unsigned silence (0x80) = 20ms silent WAV
function createSilentWavDataUri(): string {
  const numSamples = 160;
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, 8000, true); // Sample rate
  view.setUint32(28, 8000, true); // Byte rate
  view.setUint16(32, 1, true); // Block align
  view.setUint16(34, 8, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, numSamples, true);

  for (let i = 0; i < numSamples; i++) {
    view.setUint8(44 + i, 128); // 8-bit unsigned PCM silence
  }

  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

let unlocked = false;
let silentAudioEl: HTMLAudioElement | null = null;

export function configureAudioSession(): void {
  try {
    const nav = navigator as NavigatorWithAudioSession;
    if (nav.audioSession && nav.audioSession.type !== 'playback') {
      nav.audioSession.type = 'playback';
    }
  } catch {
    // Ignore on unsupported browsers
  }
}

export async function unlockIosAudio(ctx?: AudioContext | null): Promise<void> {
  configureAudioSession();

  if (ctx && ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // Ignore
    }
  }

  if (unlocked || typeof document === 'undefined') return;

  try {
    if (!silentAudioEl) {
      silentAudioEl = document.createElement('audio');
      silentAudioEl.setAttribute('playsinline', 'true');
      silentAudioEl.setAttribute('webkit-playsinline', 'true');
      silentAudioEl.preload = 'auto';
      silentAudioEl.src = createSilentWavDataUri();
    }
    const playPromise = silentAudioEl.play();
    if (playPromise) {
      await playPromise;
    }
    silentAudioEl.pause();
    silentAudioEl.currentTime = 0;
    unlocked = true;
  } catch {
    // Will retry on next user gesture
  }
}

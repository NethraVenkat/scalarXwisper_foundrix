// Round 2 · Hands-free listening: no button. The microphone stays open; a sentence starts when
// the voice rises above the room's own noise level and ends after a short pause. Kural's own
// replies are never heard back: listening pauses while Kural is working or speaking.
import { createMicCapture } from './streamCapture';
import { pcmWav } from './wakeWord';

const RATE = 16000;
export const HANDS_FREE_DEFAULTS = {
  startMs: 200,      // this much voice in a row starts a sentence
  endSilenceMs: 800, // this much quiet ends it
  preRollMs: 300,    // audio kept from just before the start, so the first word is not clipped
  minMs: 500,        // shorter bursts (a cough, a clank) are ignored
  maxMs: 15000,      // a sentence is cut here
  minRms: 0.012,     // never more sensitive than this
  noiseFactor: 3,    // voice = louder than 3 × the room's noise
};

const rmsOf = pcm => Math.sqrt(pcm.reduce((n, x) => n + (x / 32768) ** 2, 0) / Math.max(1, pcm.length));

// Pure detector: push 16 kHz PCM16 buffers in, get whole sentences (Int16Array) out.
export function createUtteranceDetector(onUtterance, options = {}) {
  const o = { ...HANDS_FREE_DEFAULTS, ...options };
  let noise = o.minRms / o.noiseFactor; // learnt room noise (RMS)
  let speaking = false, loudMs = 0, quietMs = 0, spokenMs = 0;
  let pre = []; let preLen = 0; let parts = []; let len = 0;
  const reset = () => { speaking = false; loudMs = 0; quietMs = 0; spokenMs = 0; parts = []; len = 0; };
  const finish = () => {
    const ms = (len / RATE) * 1000;
    const out = new Int16Array(len); let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    const enough = spokenMs >= o.minMs;
    reset(); pre = []; preLen = 0;
    if (enough) onUtterance(out, ms);
  };
  return {
    threshold: () => Math.max(o.minRms, noise * o.noiseFactor),
    get speaking() { return speaking; },
    reset() { reset(); pre = []; preLen = 0; },
    push(buffer) {
      const pcm = new Int16Array(buffer.slice ? buffer.slice(0) : buffer);
      const ms = (pcm.length / RATE) * 1000;
      const rms = rmsOf(pcm);
      const loud = rms >= Math.max(o.minRms, noise * o.noiseFactor);
      // Room noise: falls fast in quiet moments, rises slowly (~15 s), so a steady furnace hum is
      // learnt within a few seconds while a 2-second sentence hardly moves it.
      noise = rms < noise ? noise * 0.7 + rms * 0.3 : noise + (rms - noise) * 0.002;
      if (!speaking) {
        pre.push(pcm); preLen += pcm.length;
        while (preLen - pre[0].length >= (o.preRollMs / 1000) * RATE) preLen -= pre.shift().length;
        loudMs = loud ? loudMs + ms : 0;
        if (loudMs >= o.startMs) { speaking = true; parts = pre; len = preLen; pre = []; preLen = 0; spokenMs = loudMs; quietMs = 0; }
        return rms;
      }
      parts.push(pcm); len += pcm.length;
      if (loud) { quietMs = 0; spokenMs += ms; } else quietMs += ms;
      if (quietMs >= o.endSilenceMs || (len / RATE) * 1000 >= o.maxMs) finish();
      return rms;
    },
  };
}

// Open the microphone and hand each sentence over as a 16 kHz WAV file.
// isPaused() is checked for every frame: while it is true nothing is heard or kept.
export async function startHandsFree({ onUtterance, onLevel = () => {}, onSpeechStart = () => {}, isPaused = () => false, capture = createMicCapture, options } = {}) {
  const controller = new AbortController();
  let wasSpeaking = false;
  const detector = createUtteranceDetector(pcm => onUtterance(pcmWav(pcm.buffer)), options);
  const mic = await capture({
    signal: controller.signal,
    shouldSend: () => {
      if (isPaused()) { detector.reset(); wasSpeaking = false; onLevel(0); return false; }
      return true;
    },
    onFrame: buffer => {
      const rms = detector.push(buffer);
      onLevel(Math.min(1, rms * 8));
      if (detector.speaking && !wasSpeaking) onSpeechStart();
      wasSpeaking = detector.speaking;
    },
  });
  return { stop() { controller.abort(); try { mic?.stop?.(); } catch { /* stopped */ } onLevel(0); } };
}

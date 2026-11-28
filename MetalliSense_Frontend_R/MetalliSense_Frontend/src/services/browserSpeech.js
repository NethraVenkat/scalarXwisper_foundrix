// Round 2 speech: Wispr Flow is the only outside API.
//  - Listening: record 16 kHz mono WAV in the browser (Web Audio, no network),
//    then the Agent sends it to Wispr. The Wispr key never reaches the browser.
//  - Speaking: the computer's own built-in voices (speechSynthesis), preferring
//    voices that run on the device (localService) so no cloud voice is used.
import { createMicCapture } from './streamCapture';
import { pcmWav } from './wakeWord';
import { transcribeAudio, getVoiceStatus } from './copilotService';

const LOCALES = { ta: 'ta-IN', hi: 'hi-IN', en: 'en-IN' };
export const speechLocale = lang => LOCALES[String(lang || '').slice(0, 2)] || 'en-IN';

export const microphoneSupported = () => !!globalThis.navigator?.mediaDevices?.getUserMedia && !!(globalThis.AudioContext || globalThis.webkitAudioContext);
export const synthesisSupported = () => !!globalThis.speechSynthesis && typeof globalThis.SpeechSynthesisUtterance === 'function';

// Start recording. Returns { stop(): Promise<File>, cancel() }. onLevel gets 0..1.
export async function startWavRecording({ onLevel = () => {}, maxMs = 30000, capture = createMicCapture } = {}) {
  const chunks = [];
  let total = 0, mic = null, timer = null, done = false;
  const controller = new AbortController();
  mic = await capture({
    signal: controller.signal,
    onFrame: buffer => {
      if (done || !buffer?.byteLength) return;
      const pcm = new Int16Array(buffer);
      chunks.push(pcm.slice()); total += pcm.length;
      const rms = Math.sqrt(pcm.reduce((n, x) => n + (x / 32768) ** 2, 0) / pcm.length);
      onLevel(Math.min(1, rms * 8));
    },
  });
  const finish = () => { if (done) return; done = true; clearTimeout(timer); try { mic?.stop?.(); } catch { /* stopped */ } controller.abort(); onLevel(0); };
  let resolveLimit;
  const limit = new Promise(resolve => { resolveLimit = resolve; });
  timer = setTimeout(() => resolveLimit(), maxMs);
  return {
    limit,
    async stop() {
      finish();
      const samples = new Int16Array(total); let offset = 0;
      for (const chunk of chunks) { samples.set(chunk, offset); offset += chunk.length; }
      return pcmWav(samples.buffer);
    },
    cancel: finish,
  };
}

// Send a recorded WAV to Wispr through the Agent. Returns { text, success, error }.
// `purpose` ("heat:chemistry" …) tells the Agent what the operator is expected to say.
export async function transcribeWithWispr(file, language, purpose) {
  try {
    const response = await transcribeAudio(file, language, purpose ? { purpose } : {});
    return response.data;
  } catch (error) {
    return { text: '', success: false, error: error?.response ? `agent_http_${error.response.status}` : 'agent_unreachable' };
  }
}

// { ready: boolean, message } from the Agent's voice status (no secrets).
export async function wisprStatus() {
  try {
    const { data } = await getVoiceStatus();
    // provider: 'wispr' (key set), or 'local' (no key: open Whisper model inside the Agent).
    return { ready: !!data?.stt_available, message: data?.message || null, provider: data?.stt_provider || 'wispr', local: data?.local_stt || null };
  } catch {
    return { ready: false, message: 'Voice service not reachable. Is docker compose running?' };
  }
}

// On-device voice for the language, or null. An English voice is never used for Tamil
// or Hindi text: it reads the script as silence or noise, so the reply is shown instead.
function pickVoice(locale) {
  const voices = globalThis.speechSynthesis?.getVoices?.() || [];
  const match = v => v.lang === locale || v.lang?.replace('_', '-').startsWith(locale.slice(0, 2));
  const own = voices.find(v => match(v) && v.localService);
  if (own || !locale.startsWith('en')) return own || null;
  return voices.find(v => v.localService && v.lang?.startsWith('en')) || null;
}

// { known, available } for the reply language. Browsers load voices late, so `known`
// stays false until the list arrives; call again on 'voiceschanged'.
export function replyVoiceStatus(lang) {
  if (!synthesisSupported()) return { known: true, available: false };
  const voices = globalThis.speechSynthesis.getVoices?.() || [];
  if (!voices.length) return { known: false, available: true };
  return { known: true, available: !!pickVoice(speechLocale(lang)) };
}
export function onVoicesChanged(callback) {
  const synth = globalThis.speechSynthesis;
  if (!synth?.addEventListener) return () => {};
  synth.addEventListener('voiceschanged', callback);
  return () => synth.removeEventListener('voiceschanged', callback);
}

export function speakBrowser(text, lang = 'ta', { signal, onStart, rate = 1 } = {}) {
  if (!synthesisSupported() || !text) return Promise.resolve({ failed: !!text });
  return new Promise(resolve => {
    const synth = globalThis.speechSynthesis;
    const utter = new globalThis.SpeechSynthesisUtterance(text);
    utter.lang = speechLocale(lang);
    const voice = pickVoice(utter.lang);
    if (!voice && (synth.getVoices?.() || []).length && !utter.lang.startsWith('en')) { resolve({ failed: true, noVoice: true }); return; }
    if (voice) utter.voice = voice;
    utter.rate = rate;
    let done = false;
    const finish = (failed = false) => {
      if (done) return; done = true;
      signal?.removeEventListener('abort', abort);
      resolve({ failed });
    };
    const abort = () => { synth.cancel(); finish(); };
    utter.onstart = () => onStart?.();
    utter.onend = () => finish();
    utter.onerror = () => finish(true);
    if (signal?.aborted) return finish();
    signal?.addEventListener('abort', abort, { once: true });
    synth.speak(utter);
  });
}

export const stopSpeaking = () => { try { globalThis.speechSynthesis?.cancel(); } catch { /* ignore */ } };

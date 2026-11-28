// Round 2 · Speech-to-text inside the browser, when no Wispr key is set.
// Whisper (open model) runs on this computer's GPU through WebGPU, or on its CPU through
// WebAssembly. Transformers.js and its runtime are served by this app (public/vendor/transformers);
// only the model weights are downloaded once from Hugging Face and then cached by the browser.
// No API, no key, and nothing leaves the computer after the first download.

const LIB_URL = '/vendor/transformers/transformers.min.js';
const MODEL = 'onnx-community/whisper-small';
// Whisper takes one language; Tanglish and Hinglish are heard as their base language.
const WHISPER_LANG = { ta: 'tamil', tanglish: 'tamil', hi: 'hindi', hinglish: 'hindi', en: 'english' };

let pipePromise = null;
const state = { status: 'idle', progress: 0, device: null, error: null };
const listeners = new Set();
const emit = () => listeners.forEach(fn => fn({ ...state }));

export const browserWhisperState = () => ({ ...state });
export function onBrowserWhisper(fn) { listeners.add(fn); fn({ ...state }); return () => listeners.delete(fn); }
export const browserWhisperSupported = () => typeof window !== 'undefined' && typeof WebAssembly === 'object' && typeof fetch === 'function';

async function pickDevice(nav = globalThis.navigator) {
  try {
    const adapter = await nav?.gpu?.requestAdapter?.();
    if (adapter) return { device: 'webgpu', dtype: { encoder_model: adapter.features?.has?.('shader-f16') ? 'fp16' : 'fp32', decoder_model_merged: 'q4' } };
  } catch { /* no WebGPU */ }
  return { device: 'wasm', dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' } };
}

// Several files download at once; progress is their bytes loaded over bytes total.
function progressTracker() {
  const files = {};
  return e => {
    if (e?.status !== 'progress' || !e.file) return;
    files[e.file] = { loaded: e.loaded || 0, total: e.total || 0 };
    const all = Object.values(files); const total = all.reduce((s, f) => s + f.total, 0);
    state.progress = total ? Math.round((all.reduce((s, f) => s + f.loaded, 0) / total) * 100) : 0;
    emit();
  };
}

// A plain runtime import of a static file: the bundler must not rewrite it (Vite does not allow
// importing /public files from source), so the URL is imported through a tiny runtime function.
const runtimeImport = url => new Function('u', 'return import(u)')(url);

export function loadBrowserWhisper({ importLib = runtimeImport, nav = globalThis.navigator } = {}) {
  if (pipePromise) return pipePromise;
  state.status = 'loading'; state.progress = 0; state.error = null; emit();
  pipePromise = (async () => {
    const { pipeline, env } = await importLib(LIB_URL);
    env.allowLocalModels = false;
    if (env.backends?.onnx?.wasm) env.backends.onnx.wasm.wasmPaths = '/vendor/transformers/';
    let { device, dtype } = await pickDevice(nav);
    const onProgress = progressTracker();
    let pipe;
    try {
      pipe = await pipeline('automatic-speech-recognition', MODEL, { device, dtype, progress_callback: onProgress });
    } catch (err) {
      if (device !== 'webgpu') throw err;
      ({ device, dtype } = { device: 'wasm', dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' } });
      pipe = await pipeline('automatic-speech-recognition', MODEL, { device, dtype, progress_callback: onProgress });
    }
    // Warm-up on half a second of silence, so the first real turn is as fast as the rest.
    try { await pipe(new Float32Array(8000), { language: 'english', task: 'transcribe' }); } catch { /* optional */ }
    Object.assign(state, { status: 'ready', progress: 100, device }); emit();
    return pipe;
  })().catch(err => {
    pipePromise = null;
    Object.assign(state, { status: 'error', error: String(err?.message || err).slice(0, 200) }); emit();
    throw err;
  });
  return pipePromise;
}

// 16 kHz mono 16-bit WAV (what the recorder makes) → Float32 samples in [-1, 1].
export async function wavToFloat32(wav) {
  const buf = wav instanceof ArrayBuffer ? wav : await wav.arrayBuffer();
  const view = new DataView(buf);
  let offset = 12; let dataStart = 44; let dataLen = buf.byteLength - 44;
  while (offset + 8 <= buf.byteLength) {
    const id = String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
    const size = view.getUint32(offset + 4, true);
    if (id === 'data') { dataStart = offset + 8; dataLen = Math.min(size, buf.byteLength - dataStart); break; }
    offset += 8 + size + (size % 2);
  }
  const out = new Float32Array(Math.floor(dataLen / 2));
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(dataStart + i * 2, true) / 32768;
  return out;
}

// Same result shape as the Wispr/Agent path: { text, success, error }.
export async function transcribeInBrowser(wav, language = 'en') {
  const samples = await wavToFloat32(wav);
  if (samples.length < 16000 * 0.3) return { text: '', success: false, error: 'audio_too_short' };
  const pipe = await loadBrowserWhisper();
  const out = await pipe(samples, { language: WHISPER_LANG[language] || 'english', task: 'transcribe' });
  // Whisper marks silence or noise as [BLANK_AUDIO], (music) and the like: that is no speech.
  const text = String(out?.text || '').replace(/\[[^\]]*\]|\([^)]*\)/g, '').trim();
  return { text, success: !!text, error: text ? null : 'no_speech', provider: 'browser' };
}

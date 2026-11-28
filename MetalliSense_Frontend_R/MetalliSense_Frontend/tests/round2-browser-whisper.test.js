// Round 2 · Whisper in the browser: device choice, fallback, WAV decoding and the result shape.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const wav = (seconds, value = 0) => {
  const n = Math.round(16000 * seconds); const buf = new ArrayBuffer(44 + n * 2); const v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true); for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, value, true);
  return buf;
};

function fakeLib({ failWebgpu = false, text = ' Carbon 3.42, silicon 2.1. ' } = {}) {
  const calls = [];
  const pipe = vi.fn(async (samples, opts) => ({ text: samples.length === 8000 ? ' you' : text, opts }));
  return {
    calls, pipe,
    lib: {
      env: { allowLocalModels: true, backends: { onnx: { wasm: { wasmPaths: 'https://cdn' } } } },
      pipeline: vi.fn(async (task, model, opts) => {
        calls.push({ task, model, device: opts.device, dtype: opts.dtype });
        opts.progress_callback?.({ status: 'progress', file: 'a', loaded: 50, total: 100 });
        if (failWebgpu && opts.device === 'webgpu') throw new Error('no webgpu');
        return pipe;
      }),
    },
  };
}
const gpu = f16 => ({ gpu: { requestAdapter: async () => ({ features: new Set(f16 ? ['shader-f16'] : []) }) } });

describe('Whisper in the browser', () => {
  let mod;
  beforeEach(async () => { vi.resetModules(); mod = await import('../src/services/browserWhisper'); });

  it('runs on the GPU with fp16 when it can, serves the runtime from this app, and reports progress', async () => {
    const f = fakeLib(); const seen = [];
    mod.onBrowserWhisper(s => seen.push(s.status + ':' + s.progress));
    await mod.loadBrowserWhisper({ importLib: async () => f.lib, nav: gpu(true) });
    expect(f.calls[0]).toMatchObject({ task: 'automatic-speech-recognition', model: 'onnx-community/whisper-small', device: 'webgpu', dtype: { encoder_model: 'fp16', decoder_model_merged: 'q4' } });
    expect(f.lib.env.backends.onnx.wasm.wasmPaths).toBe('/vendor/transformers/');
    expect(f.lib.env.allowLocalModels).toBe(false);
    expect(seen).toContain('loading:50');
    expect(mod.browserWhisperState()).toMatchObject({ status: 'ready', device: 'webgpu' });
  });

  it('falls back to the CPU when WebGPU is missing or fails', async () => {
    const a = fakeLib();
    await mod.loadBrowserWhisper({ importLib: async () => a.lib, nav: {} });
    expect(a.calls[0].device).toBe('wasm');
    vi.resetModules(); mod = await import('../src/services/browserWhisper');
    const b = fakeLib({ failWebgpu: true });
    await mod.loadBrowserWhisper({ importLib: async () => b.lib, nav: gpu(false) });
    expect(b.calls.map(c => c.device)).toEqual(['webgpu', 'wasm']);
    expect(mod.browserWhisperState().device).toBe('wasm');
  });

  it('decodes the 16 kHz WAV, passes the language and returns the Wispr-shaped result', async () => {
    const f = fakeLib();
    await mod.loadBrowserWhisper({ importLib: async () => f.lib, nav: {} });
    const samples = await mod.wavToFloat32(wav(1, 16384));
    expect(samples.length).toBe(16000); expect(samples[0]).toBeCloseTo(0.5);
    const out = await mod.transcribeInBrowser(wav(1), 'tanglish');
    expect(out).toEqual({ text: 'Carbon 3.42, silicon 2.1.', success: true, error: null, provider: 'browser' });
    expect(f.pipe.mock.calls.at(-1)[1]).toMatchObject({ language: 'tamil', task: 'transcribe' });
    expect((await mod.transcribeInBrowser(wav(0.1), 'en')).error).toBe('audio_too_short');
  });

  it('treats [BLANK_AUDIO] and (noise) as no speech', async () => {
    const f = fakeLib({ text: ' [BLANK_AUDIO] (music) ' });
    await mod.loadBrowserWhisper({ importLib: async () => f.lib, nav: {} });
    expect(await mod.transcribeInBrowser(wav(1), 'hi')).toMatchObject({ success: false, error: 'no_speech' });
  });

  it('reports a failed download as an error, and can retry', async () => {
    const lib = { env: {}, pipeline: vi.fn(async () => { throw new Error('offline'); }) };
    await expect(mod.loadBrowserWhisper({ importLib: async () => lib, nav: {} })).rejects.toThrow('offline');
    expect(mod.browserWhisperState()).toMatchObject({ status: 'error' });
    const f = fakeLib();
    await mod.loadBrowserWhisper({ importLib: async () => f.lib, nav: {} });
    expect(mod.browserWhisperState().status).toBe('ready');
  });
});

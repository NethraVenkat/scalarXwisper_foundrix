// Round 2 · Hands-free listening: sentences are found by voice level and pauses, with no button.
import { describe, it, expect, vi } from 'vitest';
import { createUtteranceDetector, startHandsFree } from '../src/services/handsFree';

const FRAME = 512; // 32 ms at 16 kHz, what the mic capture sends
const frame = amp => { const a = new Int16Array(FRAME); for (let i = 0; i < FRAME; i++) a[i] = Math.round(amp * 32767 * Math.sin(i / 3)); return a.buffer; };
const feed = (d, amp, ms) => { for (let t = 0; t < ms; t += 32) d.push(frame(amp)); };

describe('hands-free sentence detection', () => {
  it('finds one sentence between pauses, with the start kept and the room noise ignored', () => {
    const got = [];
    const d = createUtteranceDetector((pcm, ms) => got.push(ms));
    feed(d, 0.002, 1500);          // quiet room
    feed(d, 0.2, 1200);            // "heat 1051, SG iron"
    feed(d, 0.002, 300);           // short breath: same sentence
    feed(d, 0.2, 600);             // "pig iron 400"
    expect(got).toHaveLength(0);   // still talking
    feed(d, 0.002, 900);           // pause: sentence ends
    expect(got).toHaveLength(1);
    expect(got[0]).toBeGreaterThan(1200 + 300 + 600); // includes the pre-roll and the pause tail
  });

  it('ignores a short click or cough', () => {
    const got = [];
    const d = createUtteranceDetector(pcm => got.push(pcm));
    feed(d, 0.002, 1000); feed(d, 0.3, 250); feed(d, 0.002, 1000);
    expect(got).toHaveLength(0);
  });

  it('adapts to a noisy floor instead of treating the noise as speech', () => {
    const got = [];
    const d = createUtteranceDetector(pcm => got.push(pcm));
    feed(d, 0.004, 400); // settle
    feed(d, 0.03, 4000); // steady furnace hum that rises slowly is learnt…
    const t = d.threshold();
    expect(t).toBeGreaterThan(0.012);
    feed(d, 0.3, 800); feed(d, 0.03, 1000); // …and a voice well above it still counts
    expect(got.length).toBeGreaterThanOrEqual(1);
  });

  it('cuts a sentence that runs past the limit', () => {
    const got = [];
    const d = createUtteranceDetector((pcm, ms) => got.push(ms), { maxMs: 3000 });
    feed(d, 0.002, 500); feed(d, 0.2, 4000);
    expect(got).toHaveLength(1);
    expect(got[0]).toBeLessThanOrEqual(3100);
  });

  it('hears nothing while Kural is busy or speaking, then listens again', async () => {
    let paused = false; let frames;
    const capture = vi.fn(async ({ onFrame, shouldSend }) => { frames = amp => { if (shouldSend()) onFrame(frame(amp)); }; return { stop: vi.fn() }; });
    const utterances = [];
    const session = await startHandsFree({ capture, isPaused: () => paused, onUtterance: wav => utterances.push(wav) });
    const play = (amp, ms) => { for (let t = 0; t < ms; t += 32) frames(amp); };
    paused = true; play(0.3, 1500); play(0.002, 1000);   // Kural speaking: ignored
    expect(utterances).toHaveLength(0);
    paused = false; play(0.002, 600); play(0.3, 900); play(0.002, 900);
    expect(utterances).toHaveLength(1);
    expect(utterances[0]).toBeInstanceOf(File);
    expect(utterances[0].type).toBe('audio/wav');
    session.stop();
  });
});

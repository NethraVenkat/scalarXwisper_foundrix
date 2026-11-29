import { afterEach, expect, it, vi } from 'vitest';
import { startBrowserRecognition } from '../src/services/heatBrowserRecognition';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('shows live words, sends a final transcript, and waits for the reply before listening again', () => {
  vi.useFakeTimers();
  let mic;
  let paused = false;
  class Recognition {
    constructor() { mic = this; }
    phrases = [];
    start = vi.fn();
    abort = vi.fn();
  }
  vi.stubGlobal('SpeechRecognition', Recognition);
  vi.stubGlobal('SpeechRecognitionPhrase', class {
    constructor(phrase, boost) { this.phrase = phrase; this.boost = boost; }
  });
  const onInterim = vi.fn();
  const onText = vi.fn(() => { paused = true; });
  const session = startBrowserRecognition({
    language: 'tanglish', isPaused: () => paused,
    onState: vi.fn(), onInterim, onText, onError: vi.fn(),
  });
  const result = (transcript, isFinal) => mic.onresult({
    resultIndex: 0, results: [{ 0: { transcript }, isFinal }],
  });

  expect(mic.lang).toBe('ta-IN');
  expect(mic.phrases).toContainEqual({ phrase: 'SG iron', boost: 2 });
  mic.onspeechstart();
  result('heat', false);
  result('heat 1051', true);
  expect(onInterim).toHaveBeenCalledWith('heat');
  expect(onText).toHaveBeenCalledExactlyOnceWith('heat 1051');
  mic.onend();
  vi.advanceTimersByTime(500);
  expect(mic.start).toHaveBeenCalledTimes(1);

  paused = false;
  vi.advanceTimersByTime(150);
  expect(mic.start).toHaveBeenCalledTimes(2);
  session.stop();
  expect(mic.abort).toHaveBeenCalledOnce();
});

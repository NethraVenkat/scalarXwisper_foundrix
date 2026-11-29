import { speechLocale } from './browserSpeech';

const recognitionType = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const browserRecognitionSupported = () => Boolean(recognitionType());

const FOUNDRY_PHRASES = [
  'Kural', 'SG iron', 'pig iron', 'steel scrap', 'returns',
  'carbon', 'silicon', 'manganese', 'phosphorus', 'sulphur',
];

function applyFoundryHints(recognition) {
  const Phrase = globalThis.SpeechRecognitionPhrase;
  if (typeof Phrase !== 'function' || !('phrases' in recognition)) return false;
  try {
    recognition.phrases = FOUNDRY_PHRASES.map(text => new Phrase(text, 2));
    return true;
  } catch {
    return false;
  }
}

export function startBrowserRecognition({ language, isPaused, onState, onInterim, onText, onError }) {
  const Recognition = recognitionType();
  const recognition = new Recognition();
  recognition.lang = speechLocale(language);
  recognition.interimResults = true;
  let usingHints = applyFoundryHints(recognition);
  let closed = false;
  let active = false;
  let listeningToTurn = false;
  let timer;
  let receivedFinal = false;

  function schedule() {
    if (closed) return;
    timer = setTimeout(() => {
      if (isPaused()) schedule();
      else begin();
    }, 75);
  }

  function fail(error) {
    closed = true;
    clearTimeout(timer);
    onError(error);
  }

  function begin() {
    try {
      receivedFinal = false;
      recognition.start();
      active = true;
    } catch (error) {
      fail(error.name);
    }
  }

  recognition.onstart = () => { if (!closed) onState('listening'); };
  recognition.onspeechstart = () => {
    listeningToTurn = !closed && !isPaused();
    if (listeningToTurn) onState('hearing');
  };
  recognition.onresult = event => {
    if (closed || !listeningToTurn || isPaused()) return;
    const result = event.results[event.resultIndex];
    const text = result?.[0]?.transcript?.trim();
    if (!text) return;
    if (result.isFinal) {
      receivedFinal = true;
      onText(text);
    }
    else onInterim(text);
  };
  recognition.onerror = event => {
    if (closed) return;
    if (event.error === 'phrases-not-supported' && usingHints) {
      usingHints = false;
      recognition.phrases = [];
      return;
    }
    if (!['no-speech', 'aborted'].includes(event.error)) fail(event.error);
  };
  recognition.onend = () => {
    active = false;
    listeningToTurn = false;
    if (closed) return;
    if (!isPaused()) {
      if (!receivedFinal) onInterim('');
      onState('listening');
    }
    schedule();
  };

  begin();
  return {
    stop() {
      closed = true;
      clearTimeout(timer);
      if (active) recognition.abort();
    },
  };
}

// Round 2 · Voice heat sheet: the main screen. One heat, four spoken turns.
// Speech recognition uses Wispr Flow when configured, then browser or local Whisper.
// Replies use a matching device voice when available.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Play, RotateCcw, Volume2, VolumeX, HelpCircle, SendHorizontal } from 'lucide-react';
import Card from '../components/common/Card';
import Badge from '../components/common/Badge';
import Button from '../components/common/Button';
import { getHeat, getLots, updateCharge, runGateCheck, startMelting, resetDemo } from '../services/premeltService';
import { runFullAnalysis } from '../services/workflowService';
import { predictMechanical } from '../services/mechanicalService';
import { completeHeat } from '../services/salesService';
import { microphoneSupported, transcribeWithWispr, wisprStatus, speakBrowser, stopSpeaking } from '../services/browserSpeech';
import { browserWhisperSupported, loadBrowserWhisper, onBrowserWhisper, transcribeInBrowser } from '../services/browserWhisper';
import { startHandsFree } from '../services/handsFree';
import { browserRecognitionSupported, startBrowserRecognition } from '../services/heatBrowserRecognition';
import { handleTurn, initialState } from '../heatSheet/heatFlow';
import { say } from '../heatSheet/messages';
import { parseHeatSpeech } from '../heatSheet/parseHeatSpeech';
import { StepTracker, MicButton, Conversation, GateStrip, ChargeList, ChemistryPanel, PlanPanel, TapPanel, ImpactCard, TrySaying, ShiftCard } from '../heatSheet/HeatSheetPanels';
import { heatImpact } from '../heatSheet/heatCost';
import { shiftEntry, readShift, addToShift, clearShift, shiftWhatsappLink } from '../heatSheet/shiftLog';
import { whatsappLink, heatSheetCsv } from '../heatSheet/heatReport';
import { SAMPLE_HEAT } from '../heatSheet/sampleHeat';

const api = { getHeat, getLots, updateCharge, runGateCheck, startMelting, runFullAnalysis, predictMechanical, completeHeat };
// Language modes: what the recogniser listens for, and which language Kural answers in.
const MODES = {
  ta: { label: 'தமிழ்', listen: 'ta', reply: 'ta', sample: 'ta' },
  tanglish: { label: 'Tanglish', listen: 'tanglish', reply: 'ta', sample: 'tanglish' },
  hi: { label: 'हिंदी', listen: 'hi', reply: 'hi', sample: 'hi' },
  en: { label: 'English', listen: 'en', reply: 'en', sample: 'en' },
};
const STEPS = [
  { id: 'charge', label: 'Charge', hint: 'Pre-melt risk + gate' },
  { id: 'chemistry', label: 'Reading', hint: 'Anomaly model' },
  { id: 'advice', label: 'Correction', hint: 'Alloy + RL + properties' },
  { id: 'confirm', label: 'Tap', hint: 'Spoken yes + report' },
];
const stepIndex = step => ({ charge: 0, confirmStart: 0, chemistry: 1, advice: 2, confirm: 3, done: 4 }[step] ?? 0);
const decisionVariant = { GO: 'success', WARN: 'warning', HOLD: 'error' };
// Placeholder for the type box: what the operator would say at each step.
const TYPE_HINT = {
  charge: 'Type: heat 1051, SG iron, pig iron 400, returns 500, steel scrap 100',
  confirmStart: 'Type: aama / yes, or illa / no',
  chemistry: 'Type: carbon 3.42, silicon 2.1, manganese 0.35, phosphorus 0.04, sulphur 0.01',
  advice: 'Type: enna add pannanum? / what should I add?',
  confirm: 'Type: aama / yes to approve the tap',
  done: 'Heat done. Press New heat to start again',
};
// The phrase to try at each step: the sample heat's own line, in the chosen language.
const SAY_INDEX = { charge: 0, chemistry: 1, advice: 2, confirm: 3 };
const YES_WORD = { en: 'Yes', ta: 'ஆமா', tanglish: 'Aama', hi: 'हाँ' };
const phraseFor = (step, sample) => (step === 'confirmStart' ? YES_WORD[sample] : SAMPLE_HEAT[sample]?.[SAY_INDEX[step]] || null);
const readMode = () => { try { return localStorage.getItem('metallisense.heatsheet.mode') || 'tanglish'; } catch { return 'tanglish'; } };

export default function VoiceHeatSheet() {
  const [mode, setMode] = useState(readMode);
  const [flow, setFlow] = useState(initialState);
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [interim, setInterim] = useState('');
  const [turns, setTurns] = useState([]);
  const [muted, setMuted] = useState(false);
  const [phone, setPhone] = useState('');
  const [typed, setTyped] = useState('');
  const [shift, setShift] = useState(() => readShift());
  const [ownerPhone, setOwnerPhone] = useState('');
  const logged = useRef(null);
  const [level, setLevel] = useState(0);
  const [wispr, setWispr] = useState({ ready: false, message: null, provider: null, local: null });
  const [bw, setBw] = useState({ status: 'idle', progress: 0, device: null, error: null });
  const flowRef = useRef(flow); flowRef.current = flow;
  const busyRef = useRef(false);
  const m = MODES[mode] || MODES.tanglish;
  // Speech engine: Wispr when its key is set; otherwise Whisper inside this browser (GPU or CPU);
  // if the browser cannot run it, the Whisper model inside the Agent container.
  const browserOn = (wispr.provider != null || !!wispr.message) && !(wispr.provider === 'wispr' && wispr.ready) && browserWhisperSupported() && import.meta.env.VITE_BROWSER_STT !== 'false';
  const browserReady = browserOn && bw.status === 'ready';
  const engine = wispr.provider === 'wispr' && wispr.ready ? 'wispr'
    : browserReady ? 'browser'
    : wispr.ready ? 'server' : 'none';
  const [browserChoice, setBrowserChoice] = useState(null);
  const browserAvailable = browserRecognitionSupported();
  const offerBrowserFirst = browserAvailable && browserChoice === null && engine !== 'wispr';
  const browserFast = browserAvailable && browserChoice === true;
  const [voiceIssue, setVoiceIssue] = useState('');
  const configuredReady = microphoneSupported() && engine !== 'none';
  const captureReady = !offerBrowserFirst && (browserFast || configuredReady);
  const canListen = offerBrowserFirst || captureReady;
  const engineLabel = engine === 'wispr' ? 'Wispr Flow' : engine === 'browser' ? `Whisper in this browser (${bw.device === 'webgpu' ? 'GPU' : 'CPU'})` : 'offline model on the server';

  useEffect(() => { try { localStorage.setItem('metallisense.heatsheet.mode', mode); } catch { /* optional */ } }, [mode]);
  // Before the first spoken turn, the greeting follows the chosen language.
  useEffect(() => { setTurns(t => (t.some(x => x.who === 'you') ? t : [{ who: 'kural', text: say('welcome', m.reply) }])); }, [m.reply]);
  useEffect(() => { wisprStatus().then(setWispr); }, []);
  useEffect(() => onBrowserWhisper(setBw), []);
  useEffect(() => { if (browserOn && !browserFast && !offerBrowserFirst) loadBrowserWhisper().catch(() => {}); }, [browserOn, browserFast, offerBrowserFirst]);
  // A heat approved by voice goes into today's shift for the owner (once per heat).
  useEffect(() => {
    if (flow.step !== 'done' || !flow.heatId || logged.current === flow) return;
    logged.current = flow;
    addToShift(shiftEntry(flow));
    setShift(readShift());
  }, [flow]);
  // While the offline speech model downloads on first start, check every few seconds.
  useEffect(() => {
    if (wispr.local !== 'loading') return undefined;
    const t = setInterval(() => { wisprStatus().then(setWispr); }, 5000);
    return () => clearInterval(t);
  }, [wispr.local]);
  useEffect(() => () => stopSpeaking(), []);

  const note = useCallback(text => setTurns(t => [...t, { who: 'kural', text }]), []);
  const speakingRef = useRef(false);
  const speak = useCallback(async (text, lang = m.reply) => {
    note(text);
    if (muted) return;
    speakingRef.current = true;
    try { await speakBrowser(text, lang); } finally { setTimeout(() => { speakingRef.current = false; }, 350); }
  }, [muted, m.reply, note]);

  const runTurn = useCallback(async (transcript, meta) => {
    setInterim('');
    if (!transcript?.trim()) { await speak(say('notHeard', m.reply)); return; }
    busyRef.current = true; setBusy(true);
    setTurns(t => [...t, { who: 'you', text: transcript, meta }]);
    try {
      const out = await handleTurn(flowRef.current, transcript, api, m.reply);
      flowRef.current = out.state; setFlow(out.state);
      await speak(out.speech, out.speechLang || m.reply);
    } finally { busyRef.current = false; setBusy(false); }
  }, [m.reply, speak]);

  const wakeUntil = useRef(0);
  const [retryMic, setRetryMic] = useState(0);
  const acceptSpeech = useCallback(async (transcript, meta) => {
    const text = transcript.trim().normalize('NFC');
    const wake = text.match(/^(?:hey\s+)?(?:kural|\u0b95\u0bc1\u0bb0\u0bb2\u0bcd|\u0915\u0941\u0930\u0932)(?=$|\s|\p{P})(?:[\s,:!?\u0964]|\.(?!\d))*/iu);
    const now = performance.now();
    if (wake && !text.slice(wake[0].length).trim()) {
      wakeUntil.current = now + 8000;
      setInterim('Go ahead. Say your command.');
      return;
    }
    const addressed = Boolean(wake) || now < wakeUntil.current;
    const command = wake ? text.slice(wake[0].length).trim() : text;
    wakeUntil.current = 0;
    if (/\b(new|next|puthu|pudhu|nayi|nai)\s+heat\b|புது\s*ஹீட்|நியூ\s*ஹீட்|नई\s*हीट|न्यू\s*हीट/i.test(command) && flowRef.current.step === 'done') { setTurns(t => [...t, { who: 'you', text: command }]); await newHeatRef.current(); return; }
    const intent = parseHeatSpeech(command).intent;
    if (!addressed && (!intent || ['confirmStart', 'confirm'].includes(flowRef.current.step))) {
      setInterim('');
      return;
    }
    if (!intent) {
      setInterim('');
      setTurns(t => [...t, { who: 'you', text: command }]);
      note('Try saying the reading or question shown below.');
      return;
    }
    await runTurn(command, meta);
  }, [runTurn, note]);
  const heard = useCallback(async wav => {
    setVoiceIssue('');
    busyRef.current = true; setBusy(true); setInterim('');
    const started = performance.now();
    let result;
    const purpose = `heat:${flowRef.current.step}`;
    let usedEngine = engineLabel;
    if (engine === 'browser') {
      try { result = await transcribeInBrowser(wav, m.listen); } catch (err) { result = { success: false, error: `browser_stt: ${err?.message || err}` }; }
      if (!result.success && result.error !== 'audio_too_short' && wispr.provider === 'local' && wispr.ready) {
        result = await transcribeWithWispr(wav, m.listen, purpose, { timeout: 12000 });
        usedEngine = 'local speech model';
      }
    } else {
      result = await transcribeWithWispr(wav, m.listen, purpose, engine === 'server' ? { timeout: 12000 } : undefined);
    }
    const heardIn = ((performance.now() - started) / 1000).toFixed(1);
    busyRef.current = false; setBusy(false);
    if (!result.success) {
      if (result.error === 'key_not_set') {
        wisprStatus().then(setWispr);
        note('Speech is reconnecting. You can type your reading below.');
      } else if (result.error === 'audio_too_short' || result.error === 'no_speech') {
        setInterim('');
        return;
      } else if (result.error === 'agent_timeout') {
        setVoiceIssue('Speech timed out. Try fast browser speech if available.');
      } else {
        note('Could not transcribe that reading. Try again or type it below.');
      }
      setInterim(''); return;
    }
    await acceptSpeech(result.text, usedEngine + ' (' + heardIn + ' s)');
  }, [acceptSpeech, m.listen, engine, engineLabel, wispr.provider, wispr.ready, note]);
  const acceptSpeechRef = useRef(acceptSpeech); acceptSpeechRef.current = acceptSpeech;
  const heardRef = useRef(heard); heardRef.current = heard;

  const newHeatRef = useRef(null);
  const newHeat = async () => {
    wakeUntil.current = 0;
    stopSpeaking();
    try { await resetDemo(); } catch { /* backend offline: state still resets */ }
    setTyped('');
    const fresh = initialState(); flowRef.current = fresh; setFlow(fresh); setInterim('');
    setTurns([{ who: 'kural', text: say('welcome', m.reply) }]);
  };

  // The same four turns as text, through the same flow and models. Starts a fresh heat if one is finished.
  newHeatRef.current = newHeat;

  // ── Hands-free: listen whenever Kural is free; a pause in speech ends the sentence ──
  const [handsFree, setHandsFree] = useState(() => { try { return localStorage.getItem('metallisense.heatsheet.wakeListening') !== '0'; } catch { return true; } });
  const [hf, setHf] = useState('off'); // off | needs-tap | starting | listening | hearing | error
  const playingRef = useRef(false); playingRef.current = playing;
  useEffect(() => { try { localStorage.setItem('metallisense.heatsheet.wakeListening', handsFree ? '1' : '0'); } catch { /* optional */ } }, [handsFree]);
  useEffect(() => {
    if (!handsFree || !captureReady) { setHf('off'); return undefined; }
    let session = null; let cancelled = false;
    const begin = async () => {
      setHf('starting');
      try {
        const isPaused = () => busyRef.current || speakingRef.current || playingRef.current;
        if (browserFast) {
          session = startBrowserRecognition({
            language: m.listen, isPaused, onState: setHf, onInterim: setInterim,
            onText: text => { setVoiceIssue(''); void acceptSpeechRef.current(text, 'Browser speech'); },
            onError: () => {
              setInterim('');
              setVoiceIssue('Browser speech is unavailable. Switched back to the configured speech engine.');
              setBrowserChoice(false);
            },
          });
          return;
        }
        session = await startHandsFree({
          isPaused,
          onLevel: setLevel,
          onSpeechStart: () => { if (!cancelled) { setHf('hearing'); setInterim('Hearing you…'); } },
          options: { minMs: 250, endSilenceMs: 550 },
          onSpeechEnd: () => { if (!cancelled) setHf('listening'); },
          onUtterance: wav => { if (!cancelled) heardRef.current(wav); },
        });
        if (cancelled) session.stop(); else setHf('listening');
      } catch { if (!cancelled) setHf('error'); }
    };
    // Browsers open the microphone and speak only after the person has used the page once
    // (arriving here from the sidebar counts). Otherwise wait for one tap or key press.
    const used = globalThis.navigator?.userActivation?.hasBeenActive ?? true;
    const onFirstUse = () => { window.removeEventListener('click', onFirstUse); window.removeEventListener('keydown', onFirstUse); if (!cancelled) begin(); };
    if (used) begin();
    else { setHf('needs-tap'); window.addEventListener('click', onFirstUse); window.addEventListener('keydown', onFirstUse); }
    return () => { cancelled = true; window.removeEventListener('click', onFirstUse); window.removeEventListener('keydown', onFirstUse); session?.stop(); wakeUntil.current = 0; };
  }, [handsFree, captureReady, retryMic, browserFast, m.listen]);

  const playSample = async () => {
    setPlaying(true);
    try {
      if (flowRef.current.step !== 'charge' || flowRef.current.heatId) await newHeat();
      for (const line of SAMPLE_HEAT[m.sample]) {
        if (flowRef.current.step === 'done') break;
        await runTurn(line);
        await new Promise(r => setTimeout(r, 700));
      }
    } finally { setPlaying(false); }
  };

  const downloadSheet = () => {
    const blob = new Blob([heatSheetCsv(flow)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `heat-sheet-${flow.heatId || 'draft'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const current = stepIndex(flow.step);
  const working = busy || playing;
  const status = busy ? 'Kural is processing your request'
    : handsFree && hf === 'hearing' ? 'Hearing you… pause when you finish'
    : handsFree && hf === 'listening' ? (['confirmStart', 'confirm'].includes(flow.step) ? 'Say "Kural", then confirm' : 'Say your heat reading or question')
    : handsFree && hf === 'needs-tap' ? 'Tap anywhere once to start hands-free listening'
    : handsFree && hf === 'starting' ? 'Starting microphone'
    : handsFree && hf === 'error' ? 'Allow microphone access, then click the microphone to retry'
    : offerBrowserFirst ? 'Start the microphone to see words as you speak'
    : canListen ? 'Microphone paused'
    : browserOn && bw.status === 'loading' ? `Speech model downloading ${bw.progress}%… type below meanwhile`
      : wispr.local === 'loading' ? 'Speech model loading… type below meanwhile' : 'Type a reading or play the sample heat';

  return (
    <div className="max-w-7xl mx-auto space-y-5" data-testid="voice-heat-sheet">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-metal-600">Say the heat. Kural checks it with the pre-melt, anomaly, alloy, strategy and mechanical models, and answers out loud.</p>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-metal-200 bg-white p-1 shadow-sm" role="group" aria-label="Language">
            {Object.entries(MODES).map(([id, mm]) => (
              <button key={id} onClick={() => setMode(id)} aria-pressed={mode === id} disabled={working}
                className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${mode === id ? 'bg-gradient-metal text-white shadow-metal' : 'text-metal-700 hover:bg-primary-50'} disabled:cursor-not-allowed`}>{mm.label}</button>
            ))}
          </div>
          <button onClick={() => { if (offerBrowserFirst) { setBrowserChoice(true); setHandsFree(true); } else setHandsFree(v => !v); }} aria-pressed={handsFree} data-testid="hands-free-toggle"
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold shadow-sm transition ${handsFree ? 'border-primary-400 bg-primary-50 text-primary-800' : 'border-metal-200 bg-white text-metal-700 hover:bg-primary-50'}`}>
            <span className={`relative inline-flex h-5 w-9 rounded-full transition ${handsFree ? 'bg-primary-500' : 'bg-metal-300'}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${handsFree ? 'left-[18px]' : 'left-0.5'}`} /></span>
            Hands-free
          </button>
          <button onClick={() => { setMuted(v => !v); stopSpeaking(); }} aria-label={muted ? 'Unmute Kural' : 'Mute Kural'} className="rounded-xl border border-metal-200 bg-white p-2.5 text-metal-700 shadow-sm hover:bg-primary-50">
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        </div>
      </div>

      <StepTracker steps={STEPS} current={current} onSelect={id => {
        const section = document.getElementById(`heat-step-${id}`);
        section?.focus({ preventScroll: true });
        section?.scrollIntoView({ block: 'nearest' });
      }} />

      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-2" title="Speak">
          <div className="flex flex-col items-center gap-3">
            <MicButton listening={hf === 'hearing'} busy={busy} canListen={canListen} level={level} auto={handsFree && (hf === 'listening' || hf === 'hearing')}
              onClick={() => {
                if (offerBrowserFirst) { setBrowserChoice(true); setHandsFree(true); }
                else if (!handsFree) setHandsFree(true);
                else if (hf === 'error') setRetryMic(n => n + 1);
                else if (hf !== 'needs-tap') setHandsFree(false);
              }}
              icon={canListen ? <Mic size={56} /> : <MicOff size={56} />} />
            <div className="text-sm font-semibold text-metal-700" aria-live="polite">{status}</div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" variant="secondary" onClick={playSample} disabled={working}><Play size={16} className="mr-1" />{playing ? 'Playing…' : 'Play sample heat'}</Button>
              <Button size="sm" variant="outline" onClick={() => runTurn('why')} disabled={working || !flow.analysis}><HelpCircle size={16} className="mr-1" />Why?</Button>
              <Button size="sm" variant="outline" onClick={newHeat} disabled={working}><RotateCcw size={16} className="mr-1" />New heat</Button>
            </div>
            {browserAvailable && <>
              <button type="button" aria-pressed={browserFast} disabled={working} className="text-sm font-semibold text-primary-800 underline" onClick={() => { setVoiceIssue(''); setBrowserChoice(!browserFast && !offerBrowserFirst); setHandsFree(true); }}>
                {browserFast || offerBrowserFirst ? 'Use configured speech engine' : 'Use fast browser speech'}
              </button>
              <p className="text-xs text-metal-600">Browser speech may use an online speech service.</p>
            </>}
            {voiceIssue && <p role="status" className="text-sm text-amber-800">{voiceIssue}</p>}
            <Conversation turns={turns} pending={interim} />
            <TrySaying phrase={phraseFor(flow.step, m.sample)} onUse={phrase => runTurn(phrase)} disabled={working} />
            {/* Type a turn: the same flow and models as speech, for a noisy floor or no microphone. */}
            <form className="flex w-full gap-2" onSubmit={e => { e.preventDefault(); const t = typed.trim(); if (!t || working) return; setTyped(''); runTurn(t); }}>
              <input value={typed} onChange={e => setTyped(e.target.value)} disabled={working}
                placeholder={TYPE_HINT[flow.step] || TYPE_HINT.charge} aria-label="Type what you would say"
                className="min-w-0 flex-1 rounded-lg border border-metal-300 bg-white px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200 disabled:bg-metal-50" />
              <Button type="submit" size="sm" disabled={!typed.trim() || working} aria-label="Send typed turn"><SendHorizontal size={16} /></Button>
            </form>
          </div>
        </Card>

        <Card className="lg:col-span-3" title={flow.heatId ? `Heat ${flow.heatId} · ${flow.grade}` : 'Heat sheet'}
          actions={flow.gate && <Badge variant={decisionVariant[flow.gate.decision] || 'default'}>{flow.gate.decision}</Badge>}>
          <div className="space-y-5">
            <GateStrip gate={flow.gate} />
            <section id="heat-step-charge" tabIndex={-1}>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-metal-500">1 · Charge</h4>
              {flow.heat ? <ChargeList heat={flow.heat} lots={flow.lots} /> : <p className="text-sm text-metal-500">Say the heat number, grade and charge: "Heat 1051, SG iron, pig iron 400, returns 500, steel scrap 100."</p>}
            </section>
            <section id="heat-step-chemistry" tabIndex={-1}>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-metal-500">2 · Spectrometer reading (%)</h4>
              <ChemistryPanel flow={flow} lang={m.reply} />
            </section>
            <section id="heat-step-advice" tabIndex={-1}>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-metal-500">3 · Correction and predicted properties</h4>
              <PlanPanel plan={flow.plan} mech={flow.mech} />
              <div className="mt-3"><ImpactCard impact={heatImpact(flow)} /></div>
            </section>
            <section id="heat-step-confirm" tabIndex={-1} className="border-t border-metal-200 pt-4">
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-metal-500">4 · Tap and report</h4>
              <TapPanel flow={flow} phone={phone} setPhone={setPhone} whatsappHref={whatsappLink(flow, phone)} onDownload={downloadSheet} />
            </section>
          </div>
        </Card>
      </div>

      <Card title="Today's shift · owner view">
        <ShiftCard entries={shift} phone={ownerPhone} setPhone={setOwnerPhone} whatsappHref={shiftWhatsappLink(shift, ownerPhone)}
          onClear={() => { clearShift(); setShift([]); }} />
      </Card>
    </div>
  );
}

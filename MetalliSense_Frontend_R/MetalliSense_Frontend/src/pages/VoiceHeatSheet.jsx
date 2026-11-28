// Round 2 · Voice heat sheet: the main screen. One heat, four spoken turns.
// Uses the existing models and endpoints. Speech-to-text: Wispr Flow only (key on the server).
// Replies: the computer's built-in voice. Without a Wispr key the sample heat still runs.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Play, RotateCcw, Volume2, VolumeX, HelpCircle, SendHorizontal } from 'lucide-react';
import Card from '../components/common/Card';
import Badge from '../components/common/Badge';
import Button from '../components/common/Button';
import { getHeat, getLots, updateCharge, runGateCheck, startMelting, resetDemo } from '../services/premeltService';
import { runFullAnalysis } from '../services/workflowService';
import { predictMechanical } from '../services/mechanicalService';
import { completeHeat } from '../services/salesService';
import { microphoneSupported, startWavRecording, transcribeWithWispr, wisprStatus, speakBrowser, stopSpeaking, replyVoiceStatus, onVoicesChanged } from '../services/browserSpeech';
import { browserWhisperSupported, loadBrowserWhisper, onBrowserWhisper, transcribeInBrowser } from '../services/browserWhisper';
import { startHandsFree } from '../services/handsFree';
import { handleTurn, initialState } from '../heatSheet/heatFlow';
import { say } from '../heatSheet/messages';
import { parseHeatSpeech } from '../heatSheet/parseHeatSpeech';
import { StepTracker, MicButton, Conversation, GateStrip, ChargeList, ChemistryPanel, PlanPanel, TapPanel, ImpactCard, TrySaying, ShiftCard } from '../heatSheet/HeatSheetPanels';
import { heatImpact } from '../heatSheet/heatCost';
import { shiftEntry, readShift, addToShift, clearShift, shiftWhatsappLink } from '../heatSheet/shiftLog';
import { whatsappLink, heatSheetCsv } from '../heatSheet/heatReport';
import { SAMPLE_HEAT } from '../heatSheet/sampleHeat';

const api = { getHeat, getLots, updateCharge, runGateCheck, startMelting, runFullAnalysis, predictMechanical, completeHeat };
const MAX_TALK_MS = 20000; // one turn is a sentence or two; recording stops itself after this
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
const VOICE_NAME = { ta: 'Tamil (India)', hi: 'Hindi (India)', en: 'English (India)' };
const readMode = () => { try { return localStorage.getItem('metallisense.heatsheet.mode') || 'tanglish'; } catch { return 'tanglish'; } };

export default function VoiceHeatSheet() {
  const [mode, setMode] = useState(readMode);
  const [flow, setFlow] = useState(initialState);
  const [listening, setListening] = useState(false);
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
  const [voice, setVoice] = useState({ known: false, available: true });
  const recording = useRef(null);
  const flowRef = useRef(flow); flowRef.current = flow;
  const busyRef = useRef(false);
  const m = MODES[mode];
  // Speech engine: Wispr when its key is set; otherwise Whisper inside this browser (GPU or CPU);
  // if the browser cannot run it, the Whisper model inside the Agent container.
  const browserOn = wispr.provider != null && !(wispr.provider === 'wispr' && wispr.ready) && browserWhisperSupported() && import.meta.env.VITE_BROWSER_STT !== 'false';
  const engine = wispr.provider === 'wispr' && wispr.ready ? 'wispr' : browserOn && bw.status !== 'error' ? 'browser' : wispr.ready ? 'server' : 'none';
  const canListen = microphoneSupported() && (engine === 'browser' ? bw.status === 'ready' : engine !== 'none');
  const engineLabel = engine === 'wispr' ? 'Wispr Flow' : engine === 'browser' ? `Whisper in this browser (${bw.device === 'webgpu' ? 'GPU' : 'CPU'})` : 'offline model on the server';

  useEffect(() => { try { localStorage.setItem('metallisense.heatsheet.mode', mode); } catch { /* optional */ } }, [mode]);
  // Before the first spoken turn, the greeting follows the chosen language.
  useEffect(() => { setTurns(t => (t.some(x => x.who === 'you') ? t : [{ who: 'kural', text: say('welcome', m.reply) }])); }, [m.reply]);
  useEffect(() => { wisprStatus().then(setWispr); }, []);
  useEffect(() => onBrowserWhisper(setBw), []);
  useEffect(() => { if (browserOn) loadBrowserWhisper().catch(() => {}); }, [browserOn]);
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
  useEffect(() => {
    const check = () => setVoice(replyVoiceStatus(m.reply));
    check();
    return onVoicesChanged(check);
  }, [m.reply]);
  useEffect(() => () => { recording.current?.cancel(); stopSpeaking(); }, []);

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

  const stopRef = useRef(null);
  const starting = useRef({ active: false, stopWanted: false });
  const startListening = useCallback(async () => {
    if (busyRef.current || listening || starting.current.active || !canListen) return;
    stopSpeaking(); setInterim('Listening…'); setListening(true);
    starting.current = { active: true, stopWanted: false };
    try {
      const rec = await startWavRecording({ onLevel: setLevel, maxMs: MAX_TALK_MS });
      recording.current = rec;
      rec.limit.then(() => { if (recording.current === rec) stopRef.current?.(); });
      // Released before the microphone was ready: stop now instead of recording on.
      if (starting.current.stopWanted) stopRef.current?.();
    } catch { setListening(false); setInterim(''); note('Microphone unavailable. Allow the microphone, or press Play sample heat.'); }
    finally { starting.current.active = false; }
  }, [listening, canListen]);

  const stopAndRun = useCallback(async () => {
    if (starting.current.active && !recording.current) { starting.current.stopWanted = true; return; }
    const rec = recording.current; recording.current = null;
    setListening(false);
    if (!rec) return;
    const wav = await rec.stop();
    await heardRef.current(wav, 'button');
  }, []);
  stopRef.current = stopAndRun;

  // One recorded sentence (from the button or from hands-free listening) → text → the heat flow.
  const heard = useCallback(async (wav, how) => {
    busyRef.current = true; setBusy(true); setInterim(engine === 'wispr' ? 'Sending to Wispr…' : 'Transcribing on this computer…');
    const started = performance.now();
    let result;
    if (engine === 'browser') {
      try { result = await transcribeInBrowser(wav, m.listen); } catch (err) { result = { success: false, error: `browser_stt: ${err?.message || err}` }; }
    } else {
      result = await transcribeWithWispr(wav, m.listen, `heat:${flowRef.current.step}`);
    }
    const heardIn = ((performance.now() - started) / 1000).toFixed(1);
    busyRef.current = false; setBusy(false);
    if (!result.success) {
      if (result.error === 'key_not_set') { setWispr({ ready: false, message: 'Wispr key not set.' }); note('Wispr key not set. Press Play sample heat to run the same four turns.'); }
      else if (result.error === 'audio_too_short') { if (how === 'button') note('Too short. Hold the button the whole time you speak, or turn on hands-free.'); }
      else if (result.error === 'no_speech') { if (how === 'button') note('No speech heard. Speak, then pause, or type the turn below.'); }
      else if (String(result.error).startsWith('local_stt_')) { wisprStatus().then(setWispr); note('The offline speech model is still loading. Try again in a minute, or type the turn below.'); }
      else note(`Speech service error (${result.error}). Try again, or press Play sample heat.`);
      setInterim(''); return;
    }
    // Hands-free: "new heat" / "puthu heat" / "नई हीट" starts the next heat by voice.
    if (/\b(new|next|puthu|pudhu|nayi|nai)\s+heat\b|புது\s*ஹீட்|நியூ\s*ஹீட்|नई\s*हीट|न्यू\s*हीट/i.test(result.text) && flowRef.current.step === 'done') { setTurns(t => [...t, { who: 'you', text: result.text }]); await newHeatRef.current(); return; }
    // Hands-free hears the whole room: anything that is not a heat sentence, a yes/no or a question
    // (noise Whisper turned into "Thank you." and the like) is ignored quietly.
    if (how === 'hands-free' && !parseHeatSpeech(result.text).intent) { setInterim(''); return; }
    await runTurn(result.text, `${how === 'hands-free' ? 'hands-free' : 'spoken'} · heard in ${heardIn} s · ${engineLabel}`);
  }, [runTurn, m.listen, engine, engineLabel]);
  const heardRef = useRef(heard); heardRef.current = heard;

  useEffect(() => {
    const down = e => { if (e.code === 'Space' && !e.repeat && e.target === document.body) { e.preventDefault(); startListening(); } };
    const up = e => { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); stopAndRun(); } };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [startListening, stopAndRun]);

  const newHeatRef = useRef(null);
  const newHeat = async () => {
    recording.current?.cancel(); recording.current = null; setListening(false); stopSpeaking();
    try { await resetDemo(); } catch { /* backend offline: state still resets */ }
    const fresh = initialState(); flowRef.current = fresh; setFlow(fresh); setInterim('');
    setTurns([{ who: 'kural', text: say('welcome', m.reply) }]);
  };

  // The same four turns as text, through the same flow and models. Starts a fresh heat if one is finished.
  newHeatRef.current = newHeat;

  // ── Hands-free: listen whenever Kural is free; a pause in speech ends the sentence ──
  const [handsFree, setHandsFree] = useState(() => { try { return localStorage.getItem('metallisense.heatsheet.handsfree') !== '0'; } catch { return true; } });
  const [hf, setHf] = useState('off'); // off | needs-tap | starting | listening | hearing | error
  const playingRef = useRef(false); playingRef.current = playing;
  useEffect(() => { try { localStorage.setItem('metallisense.heatsheet.handsfree', handsFree ? '1' : '0'); } catch { /* optional */ } }, [handsFree]);
  useEffect(() => {
    if (!handsFree || !canListen) { setHf('off'); return undefined; }
    let session = null; let cancelled = false;
    const begin = async () => {
      setHf('starting');
      try {
        session = await startHandsFree({
          isPaused: () => busyRef.current || speakingRef.current || playingRef.current || !!recording.current,
          onLevel: setLevel,
          onSpeechStart: () => { if (!cancelled) { setHf('hearing'); setInterim('Hearing you…'); } },
          onUtterance: wav => { if (cancelled) return; setHf('listening'); heardRef.current(wav, 'hands-free'); },
        });
        if (cancelled) session.stop(); else setHf('listening');
      } catch { if (!cancelled) setHf('error'); }
    };
    // Browsers open the microphone and speak only after the person has used the page once
    // (arriving here from the sidebar counts). Otherwise wait for one tap or key press.
    const used = globalThis.navigator?.userActivation?.hasBeenActive ?? true;
    const onFirstUse = () => { window.removeEventListener('pointerdown', onFirstUse); window.removeEventListener('keydown', onFirstUse); if (!cancelled) begin(); };
    if (used) begin();
    else { setHf('needs-tap'); window.addEventListener('pointerdown', onFirstUse); window.addEventListener('keydown', onFirstUse); }
    return () => { cancelled = true; window.removeEventListener('pointerdown', onFirstUse); window.removeEventListener('keydown', onFirstUse); session?.stop(); };
  }, [handsFree, canListen]);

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
  const status = listening ? 'Listening… release to send' : busy ? 'Kural is checking…'
    : handsFree && hf === 'hearing' ? 'Hearing you… pause when you finish'
    : handsFree && hf === 'listening' ? 'Listening · just speak, no button needed'
    : handsFree && hf === 'needs-tap' ? 'Tap anywhere once to start hands-free listening'
    : handsFree && hf === 'error' ? 'Microphone blocked: allow it in the address bar, or hold to talk'
    : canListen ? 'Hold to talk · or hold Space'
    : engine === 'browser' && bw.status === 'loading' ? `Speech model downloading ${bw.progress}%… type below meanwhile`
      : wispr.local === 'loading' ? 'Speech model loading… type below meanwhile' : 'No speech service: type below or press Play sample heat';

  return (
    <div className="max-w-7xl mx-auto space-y-5" data-testid="voice-heat-sheet">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-metal-600">Say the heat. Kural checks it with the pre-melt, anomaly, alloy, strategy and mechanical models, and answers out loud.</p>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-metal-200 bg-white p-1 shadow-sm" role="group" aria-label="Language">
            {Object.entries(MODES).map(([id, mm]) => (
              <button key={id} onClick={() => setMode(id)} aria-pressed={mode === id} disabled={working || listening}
                className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${mode === id ? 'bg-gradient-metal text-white shadow-metal' : 'text-metal-700 hover:bg-primary-50'} disabled:cursor-not-allowed`}>{mm.label}</button>
            ))}
          </div>
          <button onClick={() => setHandsFree(v => !v)} aria-pressed={handsFree} data-testid="hands-free-toggle"
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold shadow-sm transition ${handsFree ? 'border-primary-400 bg-primary-50 text-primary-800' : 'border-metal-200 bg-white text-metal-700 hover:bg-primary-50'}`}>
            <span className={`relative inline-flex h-5 w-9 rounded-full transition ${handsFree ? 'bg-primary-500' : 'bg-metal-300'}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${handsFree ? 'left-[18px]' : 'left-0.5'}`} /></span>
            Hands-free
          </button>
          <button onClick={() => { setMuted(v => !v); stopSpeaking(); }} aria-label={muted ? 'Unmute Kural' : 'Mute Kural'} className="rounded-xl border border-metal-200 bg-white p-2.5 text-metal-700 shadow-sm hover:bg-primary-50">
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        </div>
      </div>

      {engine === 'browser' ? (
        <div className={`rounded-xl border px-4 py-3 text-sm ${bw.status === 'ready' ? 'border-primary-300 bg-primary-50 text-primary-900' : 'border-yellow-300 bg-yellow-50 text-yellow-800'}`} role="status">
          {bw.status === 'ready'
            ? <><strong>Speech runs in this browser.</strong> Whisper on this computer's {bw.device === 'webgpu' ? 'GPU' : 'CPU'}: no API, no key, works offline. Add WISPR_API_KEY in .env to use Wispr Flow.</>
            : <><strong>Downloading the speech model into this browser: {bw.progress}%.</strong> First time only (a few hundred MB), then it works offline. Type a turn or press Play sample heat meanwhile.</>}
          {bw.status === 'loading' && <div className="mt-2 h-1.5 rounded-full bg-yellow-100"><div className="h-1.5 rounded-full bg-primary-500 transition-all" style={{ width: `${bw.progress}%` }} /></div>}
        </div>
      ) : wispr.provider === 'local' ? (
        <div className={`rounded-xl border px-4 py-3 text-sm ${wispr.ready ? 'border-primary-300 bg-primary-50 text-primary-900' : 'border-yellow-300 bg-yellow-50 text-yellow-800'}`} role="status">
          <strong>Wispr key not set: speech runs on this computer.</strong> {wispr.message} Add WISPR_API_KEY in .env to use Wispr Flow.
        </div>
      ) : wispr.provider != null && !wispr.ready && (
        <div className="rounded-xl border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-800" role="status">
          <strong>Wispr key not set.</strong> Speaking needs a Wispr Flow API key on the server (WISPR_API_KEY in .env). Type a turn, or press "Play sample heat" to run the same four turns.
        </div>
      )}
      {voice.known && !voice.available && (
        <div className="rounded-xl border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-800" role="status">
          <strong>No {VOICE_NAME[m.reply]} voice on this computer.</strong> Kural's replies are shown on screen. To hear them, add the voice: Windows Settings → Time &amp; language → Speech → Add voices → {VOICE_NAME[m.reply]}, then restart the browser.
        </div>
      )}
      {wispr.ready && !microphoneSupported() && (
        <div className="rounded-xl border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">This browser cannot record audio. "Play sample heat" still works.</div>
      )}

      <StepTracker steps={STEPS} current={current} />

      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-2" title="Speak">
          <div className="flex flex-col items-center gap-3">
            <MicButton listening={listening || hf === 'hearing'} busy={busy} canListen={canListen} level={level} auto={handsFree && (hf === 'listening' || hf === 'hearing')}
              onDown={startListening} onUp={stopAndRun} onLeave={() => (recording.current || starting.current.active) && stopAndRun()}
              icon={canListen ? <Mic size={56} /> : <MicOff size={56} />} />
            <div className="text-sm font-semibold text-metal-700" aria-live="polite">{status}</div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" variant="secondary" onClick={playSample} disabled={working || listening}><Play size={16} className="mr-1" />{playing ? 'Playing…' : 'Play sample heat'}</Button>
              <Button size="sm" variant="outline" onClick={() => runTurn('why')} disabled={working || !flow.analysis}><HelpCircle size={16} className="mr-1" />Why?</Button>
              <Button size="sm" variant="outline" onClick={newHeat} disabled={working}><RotateCcw size={16} className="mr-1" />New heat</Button>
            </div>
            <Conversation turns={turns} pending={interim} />
            <TrySaying phrase={phraseFor(flow.step, m.sample)} onUse={setTyped} disabled={working || listening} />
            {/* Type a turn: the same flow and models as speech, for a noisy floor or no microphone. */}
            <form className="flex w-full gap-2" onSubmit={e => { e.preventDefault(); const t = typed.trim(); if (!t || working || listening) return; setTyped(''); runTurn(t); }}>
              <input value={typed} onChange={e => setTyped(e.target.value)} disabled={working || listening}
                placeholder={TYPE_HINT[flow.step] || TYPE_HINT.charge} aria-label="Type what you would say"
                className="min-w-0 flex-1 rounded-lg border border-metal-300 bg-white px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200 disabled:bg-metal-50" />
              <Button type="submit" size="sm" disabled={!typed.trim() || working || listening} aria-label="Send typed turn"><SendHorizontal size={16} /></Button>
            </form>
          </div>
        </Card>

        <Card className="lg:col-span-3" title={flow.heatId ? `Heat ${flow.heatId} · ${flow.grade}` : 'Heat sheet'}
          actions={flow.gate && <Badge variant={decisionVariant[flow.gate.decision] || 'default'}>{flow.gate.decision}</Badge>}>
          <div className="space-y-5">
            <GateStrip gate={flow.gate} />
            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-metal-500">1 · Charge</h4>
              {flow.heat ? <ChargeList heat={flow.heat} lots={flow.lots} /> : <p className="text-sm text-metal-500">Say the heat number, grade and charge: "Heat 1051, SG iron, pig iron 400, returns 500, steel scrap 100."</p>}
            </section>
            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-metal-500">2 · Spectrometer reading (%)</h4>
              <ChemistryPanel flow={flow} lang={m.reply} />
            </section>
            <section>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-metal-500">3 · Correction and predicted properties</h4>
              <PlanPanel plan={flow.plan} mech={flow.mech} />
              <div className="mt-3"><ImpactCard impact={heatImpact(flow)} /></div>
            </section>
            <section className="border-t border-metal-200 pt-4">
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

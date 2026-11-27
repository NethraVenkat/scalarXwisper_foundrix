// Round 2 · Voice heat sheet: the main screen. One heat, four spoken turns.
// Uses the existing models and endpoints. Speech-to-text: Wispr Flow only (key on the server).
// Replies: the computer's built-in voice. Without a Wispr key the sample heat still runs.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Play, RotateCcw, Send, Download, Volume2, VolumeX, HelpCircle } from 'lucide-react';
import Card from '../components/common/Card';
import Badge from '../components/common/Badge';
import Button from '../components/common/Button';
import { getHeat, getLots, updateCharge, runGateCheck, startMelting, resetDemo } from '../services/premeltService';
import { runFullAnalysis } from '../services/workflowService';
import { predictMechanical } from '../services/mechanicalService';
import { completeHeat } from '../services/salesService';
import { microphoneSupported, startWavRecording, transcribeWithWispr, wisprStatus, speakBrowser, stopSpeaking, replyVoiceStatus, onVoicesChanged } from '../services/browserSpeech';
import { handleTurn, initialState, ELEMENTS } from '../heatSheet/heatFlow';
import { say, elementName } from '../heatSheet/messages';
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
  { id: 'charge', label: '1 · Charge', hint: 'Pre-melt risk' },
  { id: 'chemistry', label: '2 · Reading', hint: 'Anomaly check' },
  { id: 'advice', label: '3 · Correction', hint: 'Alloy + RL + properties' },
  { id: 'confirm', label: '4 · Tap', hint: 'Spoken yes' },
];
const stepIndex = step => ({ charge: 0, confirmStart: 0, chemistry: 1, advice: 2, confirm: 3, done: 4 }[step] ?? 0);
const decisionVariant = { GO: 'success', WARN: 'warning', HOLD: 'error' };
const VOICE_NAME = { ta: 'Tamil (India)', hi: 'Hindi (India)', en: 'English (India)' };
const readMode = () => { try { return localStorage.getItem('metallisense.heatsheet.mode') || 'tanglish'; } catch { return 'tanglish'; } };

export default function VoiceHeatSheet() {
  const [mode, setMode] = useState(readMode);
  const [flow, setFlow] = useState(initialState);
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [interim, setInterim] = useState('');
  const [reply, setReply] = useState('');
  const [muted, setMuted] = useState(false);
  const [phone, setPhone] = useState('');
  const [level, setLevel] = useState(0);
  const [wispr, setWispr] = useState({ ready: true, message: null });
  const [voice, setVoice] = useState({ known: false, available: true });
  const recording = useRef(null);
  const flowRef = useRef(flow); flowRef.current = flow;
  const busyRef = useRef(false);
  const m = MODES[mode];
  const canListen = microphoneSupported() && wispr.ready;

  useEffect(() => { try { localStorage.setItem('metallisense.heatsheet.mode', mode); } catch { /* optional */ } }, [mode]);
  useEffect(() => { setReply(say('welcome', m.reply)); }, [m.reply]);
  useEffect(() => { wisprStatus().then(setWispr); }, []);
  useEffect(() => {
    const check = () => setVoice(replyVoiceStatus(m.reply));
    check();
    return onVoicesChanged(check);
  }, [m.reply]);
  useEffect(() => () => { recording.current?.cancel(); stopSpeaking(); }, []);

  const speak = useCallback(async (text, lang = m.reply) => { setReply(text); if (!muted) await speakBrowser(text, lang); }, [muted, m.reply]);

  const runTurn = useCallback(async transcript => {
    if (!transcript?.trim()) { await speak(say('notHeard', m.reply)); return; }
    busyRef.current = true; setBusy(true); setInterim(transcript);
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
    stopSpeaking(); setInterim(''); setListening(true);
    starting.current = { active: true, stopWanted: false };
    try {
      const rec = await startWavRecording({ onLevel: setLevel, maxMs: MAX_TALK_MS });
      recording.current = rec;
      rec.limit.then(() => { if (recording.current === rec) stopRef.current?.(); });
      // Released before the microphone was ready: stop now instead of recording on.
      if (starting.current.stopWanted) stopRef.current?.();
    } catch { setListening(false); setReply('Microphone unavailable. Allow the microphone, or press Play sample heat.'); }
    finally { starting.current.active = false; }
  }, [listening, canListen]);

  const stopAndRun = useCallback(async () => {
    if (starting.current.active && !recording.current) { starting.current.stopWanted = true; return; }
    const rec = recording.current; recording.current = null;
    setListening(false);
    if (!rec) return;
    const wav = await rec.stop();
    busyRef.current = true; setBusy(true); setInterim('Sending to Wispr…');
    const result = await transcribeWithWispr(wav, m.listen, `heat:${flowRef.current.step}`);
    busyRef.current = false; setBusy(false);
    if (!result.success) {
      if (result.error === 'key_not_set') { setWispr({ ready: false, message: 'Wispr key not set.' }); setReply('Wispr key not set. Press Play sample heat to run the same four turns.'); }
      else if (result.error === 'audio_too_short') setReply('Too short. Hold the button the whole time you speak.');
      else setReply(`Speech service error (${result.error}). Try again, or press Play sample heat.`);
      setInterim(''); return;
    }
    await runTurn(result.text);
  }, [runTurn, m.listen]);
  stopRef.current = stopAndRun;

  useEffect(() => {
    const down = e => { if (e.code === 'Space' && !e.repeat && e.target === document.body) { e.preventDefault(); startListening(); } };
    const up = e => { if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); stopAndRun(); } };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [startListening, stopAndRun]);

  const playSample = async () => {
    for (const line of SAMPLE_HEAT[m.sample]) {
      if (flowRef.current.step === 'done') break;
      await runTurn(line);
      await new Promise(r => setTimeout(r, 600));
    }
  };

  const newHeat = async () => {
    recording.current?.cancel(); recording.current = null; setListening(false); stopSpeaking();
    try { await resetDemo(); } catch { /* backend offline: state still resets */ }
    const fresh = initialState(); flowRef.current = fresh; setFlow(fresh); setInterim('');
    setReply(say('welcome', m.reply));
  };

  const downloadSheet = () => {
    const blob = new Blob([heatSheetCsv(flow)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `heat-sheet-${flow.heatId || 'draft'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const comp = flow.composition; const ranges = flow.gate?.spec?.ranges || {};
  const current = stepIndex(flow.step);
  const lowHigh = el => flow.outOfRange.low.includes(el) ? 'low' : flow.outOfRange.high.includes(el) ? 'high' : null;

  return (
    <div className="max-w-6xl mx-auto space-y-5" data-testid="voice-heat-sheet">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-metal-900">Voice heat sheet</h1>
          <p className="text-sm text-metal-600">Say the heat. Kural checks it with the pre-melt, anomaly, alloy, strategy and mechanical models, and answers out loud.</p>
        </div>
        <div className="flex items-center gap-2" role="group" aria-label="Language">
          {Object.entries(MODES).map(([id, mm]) => (
            <button key={id} onClick={() => setMode(id)} aria-pressed={mode === id}
              className={`px-3 py-1.5 rounded-lg text-sm font-semibold border transition ${mode === id ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-metal-700 border-metal-300 hover:bg-emerald-50'}`}>{mm.label}</button>
          ))}
          <button onClick={() => { setMuted(v => !v); stopSpeaking(); }} aria-label={muted ? 'Unmute Kural' : 'Mute Kural'} className="p-2 rounded-lg border border-metal-300 bg-white text-metal-700">
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        </div>
      </div>

      {!wispr.ready && (
        <div className="rounded-lg border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-800" role="status">
          <strong>Wispr key not set.</strong> Speaking needs a Wispr Flow API key on the server (WISPR_API_KEY in .env). "Play sample heat" runs the same four turns without it.
        </div>
      )}
      {voice.known && !voice.available && (
        <div className="rounded-lg border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-800" role="status">
          <strong>No {VOICE_NAME[m.reply]} voice on this computer.</strong> Kural's replies are shown on screen. To hear them, add the voice: Windows Settings → Time &amp; language → Speech → Add voices → {VOICE_NAME[m.reply]}, then restart the browser.
        </div>
      )}
      {wispr.ready && !microphoneSupported() && (
        <div className="rounded-lg border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">This browser cannot record audio. "Play sample heat" still works.</div>
      )}

      <ol className="grid grid-cols-2 md:grid-cols-4 gap-2" aria-label="Heat steps">
        {STEPS.map((st, i) => (
          <li key={st.id} className={`rounded-lg border px-3 py-2 ${i < current ? 'border-emerald-300 bg-emerald-50' : i === current ? 'border-emerald-500 bg-white shadow-metal' : 'border-metal-200 bg-white opacity-70'}`}>
            <div className="text-sm font-bold text-metal-900">{st.label}</div>
            <div className="text-xs text-metal-500">{st.hint}</div>
          </li>
        ))}
      </ol>

      <div className="grid lg:grid-cols-5 gap-5">
        <Card className="lg:col-span-2" title="Speak">
          <div className="p-6 flex flex-col items-center gap-4">
            <button
              onPointerDown={startListening} onPointerUp={stopAndRun} onPointerLeave={() => (recording.current || starting.current.active) && stopAndRun()}
              disabled={!canListen || busy} aria-label={listening ? 'Release to send' : 'Hold to talk'}
              className={`w-36 h-36 rounded-full flex items-center justify-center text-white shadow-lg transition select-none touch-none ${listening ? 'bg-red-500 scale-105 animate-pulse' : busy ? 'bg-metal-400' : 'bg-gradient-to-br from-emerald-500 to-emerald-700 hover:scale-105'} disabled:opacity-60`}>
              {canListen ? <Mic size={56} /> : <MicOff size={56} />}
            </button>
            <div className="w-36 h-1.5 rounded-full bg-metal-200 overflow-hidden" aria-hidden="true"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${Math.round(level * 100)}%` }} /></div>
            <div className="text-sm font-semibold text-metal-700">{listening ? 'Listening… release to send' : busy ? 'Working…' : canListen ? 'Hold to talk (or hold Space)' : 'Wispr key not set: use Play sample heat'}</div>
            <div className="w-full min-h-[3rem] rounded-lg bg-metal-50 border border-metal-200 px-3 py-2 text-sm text-metal-800" aria-live="polite">
              <span className="text-xs text-metal-500 block">Heard</span>{interim || '—'}
            </div>
            <div className="w-full rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-900" aria-live="polite">
              <span className="text-xs text-emerald-700 block">Kural</span>{reply}
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" variant="secondary" onClick={playSample} disabled={busy || listening}><Play size={16} className="mr-1" />Play sample heat</Button>
              <Button size="sm" variant="outline" onClick={() => runTurn('why')} disabled={busy || !flow.analysis}><HelpCircle size={16} className="mr-1" />Why?</Button>
              <Button size="sm" variant="outline" onClick={newHeat} disabled={busy}><RotateCcw size={16} className="mr-1" />New demo heat</Button>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-3" title={`Heat sheet${flow.heatId ? ` · ${flow.heatId}` : ''}`}
          actions={flow.gate && <Badge variant={decisionVariant[flow.gate.decision] || 'default'}>{flow.gate.decision}</Badge>}>
          <div className="p-5 space-y-4 text-sm">
            <section>
              <h4 className="text-xs font-bold uppercase text-metal-500 mb-1">Charge</h4>
              {flow.heat ? (
                <div className="grid sm:grid-cols-2 gap-1">
                  <div>Grade: <strong>{flow.grade}</strong></div>
                  {(flow.heat.charge || []).map(l => <div key={l.lotId} className="font-mono">{l.lotId}: {l.kg} kg</div>)}
                </div>
              ) : <p className="text-metal-500">Waiting for: heat number, grade and charge.</p>}
            </section>
            <section>
              <h4 className="text-xs font-bold uppercase text-metal-500 mb-1">Spectrometer reading (%)</h4>
              <div className="grid grid-cols-5 gap-2">
                {ELEMENTS.map(el => {
                  const flag = lowHigh(el);
                  return (
                    <div key={el} className={`rounded-lg border px-2 py-2 text-center ${flag ? 'border-yellow-400 bg-yellow-50' : 'border-metal-200 bg-white'}`}>
                      <div className="text-xs text-metal-500">{elementName(el, m.reply)}</div>
                      <div className="text-lg font-bold font-mono text-metal-900">{comp[el] ?? '—'}</div>
                      <div className="text-[11px] text-metal-500">{Array.isArray(ranges[el]) ? `${ranges[el][0]}–${ranges[el][1]}` : ''}{flag && <span className="ml-1 font-semibold text-yellow-700">{flag}</span>}</div>
                    </div>
                  );
                })}
              </div>
              {flow.analysis?.steps?.anomalyDetection && (
                <p className="mt-2 text-metal-600">Deviation: <Badge variant={flow.analysis.steps.anomalyDetection.severity === 'HIGH' ? 'error' : flow.analysis.steps.anomalyDetection.severity === 'MEDIUM' ? 'warning' : 'success'}>{flow.analysis.steps.anomalyDetection.severity}</Badge> score {Number(flow.analysis.steps.anomalyDetection.anomaly_score || 0).toFixed(3)}</p>
              )}
            </section>
            <section>
              <h4 className="text-xs font-bold uppercase text-metal-500 mb-1">Correction and predicted properties</h4>
              {flow.plan ? (
                <div className="space-y-1">
                  <div>Strategy: <strong className="capitalize">{flow.plan.strategy}</strong></div>
                  {flow.plan.lines.length ? flow.plan.lines.map(l => <div key={l.element}>Add <strong>{l.kg} kg {l.alloy}</strong> (+{l.pct}% {l.element})</div>) : <div>No additions needed</div>}
                  {flow.mech && <div className="pt-1">UTS <strong>{Math.round(flow.mech.predicted_uts_mpa)}</strong> MPa · YS <strong>{Math.round(flow.mech.predicted_ys_mpa)}</strong> MPa · Elongation <strong>{Number(flow.mech.predicted_elongation_pct).toFixed(1)}</strong>% · <Badge variant={flow.mech.quality_result === 'PASS' ? 'success' : 'error'}>{flow.mech.quality_result}</Badge></div>}
                </div>
              ) : <p className="text-metal-500">After the reading, ask: "Enna add pannanum?"</p>}
            </section>
            <section className="border-t border-metal-200 pt-3">
              <h4 className="text-xs font-bold uppercase text-metal-500 mb-2">Tap and report</h4>
              {flow.step === 'done' ? (
                <div className="space-y-2">
                  <div className="text-emerald-700 font-semibold">Tap approved by voice and saved.</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="Supervisor WhatsApp (optional)" className="border border-metal-300 rounded-lg px-2 py-1.5 text-sm w-56" aria-label="Supervisor WhatsApp number" />
                    <a href={whatsappLink(flow, phone)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold"><Send size={16} className="mr-1" />Send on WhatsApp</a>
                    <Button size="sm" variant="outline" onClick={downloadSheet}><Download size={16} className="mr-1" />Heat sheet (Excel)</Button>
                  </div>
                </div>
              ) : <p className="text-metal-500">Say "aama" after the correction to approve the tap.</p>}
            </section>
          </div>
        </Card>
      </div>
    </div>
  );
}

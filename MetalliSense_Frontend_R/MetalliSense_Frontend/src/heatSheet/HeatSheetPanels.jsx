// Round 2 · Voice heat sheet: the visual pieces of the main screen.
// Same palette, cards and fonts as the rest of MetalliSense (primary / metal / Montserrat).
import React, { useEffect, useRef } from 'react';
import { Check, ShieldCheck, ShieldAlert, ShieldX, ArrowRight, Send, Download, CheckCircle2, User, Bot } from 'lucide-react';
import Badge from '../components/common/Badge';
import Button from '../components/common/Button';
import { ELEMENTS } from './heatFlow';
import { elementName } from './messages';
import { rupees } from './heatCost';

const MATERIAL = { PIG_IRON: 'Pig iron', RETURNS: 'Returns', STEEL_SCRAP: 'Steel scrap', CI_SCRAP: 'CI scrap', DRI: 'DRI', FERROALLOY: 'Ferroalloy' };
const fmtPct = (el, v) => (v == null ? '—' : Number(v).toFixed(el === 'P' || el === 'S' ? 3 : 2));

// ── Step tracker ────────────────────────────────────────────────────────────
export function StepTracker({ steps, current }) {
  return (
    <ol className="grid grid-cols-2 md:grid-cols-4 gap-3" aria-label="Heat steps">
      {steps.map((st, i) => {
        const done = i < current; const active = i === current;
        return (
          <li key={st.id} aria-current={active ? 'step' : undefined}
            className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition-all duration-300 ${done ? 'border-primary-300 bg-primary-50' : active ? 'border-primary-500 bg-white shadow-metal-lg' : 'border-metal-200 bg-white/70'}`}>
            <span className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-gradient-metal text-white' : active ? 'bg-primary-100 text-primary-700 ring-2 ring-primary-500' : 'bg-metal-100 text-metal-500'}`}>
              {done ? <Check size={18} strokeWidth={3} /> : i + 1}
              {active && <span className="absolute inset-0 rounded-full ring-2 ring-primary-400 animate-ping opacity-40" />}
            </span>
            <span className="min-w-0">
              <span className={`block text-sm font-bold ${done || active ? 'text-metal-900' : 'text-metal-500'}`}>{st.label}</span>
              <span className="block truncate text-xs text-metal-500">{st.hint}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// ── Mic button with a live level ring ───────────────────────────────────────
export function MicButton({ listening, busy, canListen, level, onDown, onUp, onLeave, icon, auto = false }) {
  const ring = listening ? 1 + Math.min(level, 1) * 0.35 : 1;
  return (
    <div className="relative flex h-44 w-44 items-center justify-center">
      <span aria-hidden="true" className={`absolute inset-0 rounded-full transition-transform duration-100 ${listening ? 'bg-red-400/25' : canListen && !busy ? 'bg-primary-400/15' : 'bg-transparent'}`} style={{ transform: `scale(${ring})` }} />
      {auto && !listening && !busy && <span aria-hidden="true" className="absolute inset-3 rounded-full border-2 border-primary-400/60 animate-ping" />}
      {busy && <span aria-hidden="true" className="absolute inset-1 rounded-full border-4 border-primary-200 border-t-primary-600 animate-spin" />}
      <button onPointerDown={onDown} onPointerUp={onUp} onPointerLeave={onLeave}
        disabled={!canListen || busy} aria-label={listening ? 'Release to send' : 'Hold to talk'}
        className={`relative flex h-36 w-36 select-none touch-none items-center justify-center rounded-full text-white shadow-metal-xl transition ${listening ? 'scale-105 bg-red-500' : busy ? 'bg-metal-400' : 'bg-gradient-metal hover:scale-105'} disabled:cursor-not-allowed disabled:opacity-60`}>
        {icon}
      </button>
    </div>
  );
}

// ── Conversation: every turn stays on screen ────────────────────────────────
export function Conversation({ turns, pending }) {
  const box = useRef(null);
  // Scroll only the conversation box, never the page.
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; }, [turns.length, pending]);
  return (
    <div className="w-full">
      <div className="mb-2 text-xs font-bold uppercase tracking-wide text-metal-500">Conversation</div>
      <div ref={box} className="max-h-[30rem] space-y-2 overflow-y-auto rounded-xl border border-metal-200 bg-metal-50 p-3" aria-live="polite" data-testid="conversation">
        {!turns.length && !pending && <p className="py-6 text-center text-sm text-metal-500">Hold the mic and say the heat, or press Play sample heat.</p>}
        {turns.map((t, i) => (t.who === 'you'
          ? (
            <div key={i} className="flex justify-end gap-2">
              <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-white px-3 py-2 text-sm text-metal-800 shadow-sm border border-metal-200">
                {t.text}
                {t.meta && <div className="mt-0.5 text-[10px] text-metal-400">{t.meta}</div>}
              </div>
              <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-metal-200 text-metal-600"><User size={14} /></span>
            </div>
          ) : (
            <div key={i} className="flex gap-2">
              <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-metal text-white"><Bot size={14} /></span>
              <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-primary-50 px-3 py-2 text-sm text-primary-900 border border-primary-200">{t.text}</div>
            </div>
          )))}
        {pending && (
          <div className="flex justify-end">
            <div className="rounded-2xl rounded-tr-sm border border-dashed border-metal-300 bg-white px-3 py-2 text-sm italic text-metal-500">{pending}</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Pre-melt gate decision ──────────────────────────────────────────────────
const GATE = {
  GO: { box: 'border-primary-300 bg-primary-50 text-primary-900', icon: ShieldCheck, iconClass: 'text-primary-600' },
  WARN: { box: 'border-yellow-300 bg-yellow-50 text-yellow-900', icon: ShieldAlert, iconClass: 'text-yellow-600' },
  HOLD: { box: 'border-red-300 bg-red-50 text-red-900', icon: ShieldX, iconClass: 'text-red-600' },
};
export function GateStrip({ gate }) {
  if (!gate) return null;
  const g = GATE[gate.decision] || GATE.WARN; const Icon = g.icon;
  const checks = gate.checks || []; const passed = checks.filter(c => c.status === 'PASS').length;
  const risk = gate.ai?.before_correction?.risk;
  const facts = [checks.length ? `${passed}/${checks.length} checks passed` : null, risk != null ? `charge risk ${(risk * 100).toFixed(1)}%` : null,
    gate.energy?.kwhPerT ? `${gate.energy.kwhPerT} kWh/t` : null].filter(Boolean);
  return (
    <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${g.box}`} data-testid="gate-strip">
      <Icon size={28} className={`shrink-0 ${g.iconClass}`} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><span className="text-lg font-extrabold tracking-wide">{gate.decision}</span><span className="text-sm font-semibold">{gate.headline}</span></div>
        {!!facts.length && <div className="mt-0.5 text-xs opacity-80">{facts.join(' · ')}</div>}
      </div>
    </div>
  );
}

// ── Charge: what went into the furnace ──────────────────────────────────────
export function ChargeList({ heat, lots }) {
  const lines = heat?.charge || [];
  const max = Math.max(1, ...lines.map(l => Number(l.kg) || 0));
  const total = lines.reduce((s, l) => s + (Number(l.kg) || 0), 0);
  return (
    <div className="space-y-1.5">
      {lines.map(l => {
        const info = lots?.[l.lotId] || {};
        const name = info.type === 'FERROALLOY' ? (info.alloy || 'Ferroalloy') : (MATERIAL[info.type] || l.lotId);
        return (
          <div key={l.lotId} className="grid grid-cols-[8.5rem_1fr_4.5rem] items-center gap-3 text-sm">
            <span className="truncate"><span className="font-semibold text-metal-800">{name}</span> <span className="font-mono text-[11px] text-metal-400">{l.lotId}</span></span>
            <span className="h-2 rounded-full bg-metal-100"><span className="block h-2 rounded-full bg-gradient-metal transition-all duration-500" style={{ width: `${(Number(l.kg) / max) * 100}%` }} /></span>
            <span className="text-right font-mono font-semibold text-metal-900">{l.kg} kg</span>
          </div>
        );
      })}
      <div className="flex justify-end border-t border-metal-200 pt-1.5 text-xs text-metal-500">Total <span className="ml-2 font-mono font-bold text-metal-800">{total} kg</span></div>
    </div>
  );
}

// ── Chemistry: each element against its grade range, before and after ─────
function Gauge({ el, value, range, after, lang }) {
  const has = Array.isArray(range);
  const [lo, hi] = has ? range : [0, 1];
  const span = (hi - lo) || 1; const min = Math.max(0, lo - span * 0.6); const max = hi + span * 0.6;
  const pos = v => `${Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))}%`;
  const out = value != null && has && (value < lo || value > hi);
  const moved = after != null && value != null && Math.abs(after - value) > 1e-9;
  return (
    <div className="grid grid-cols-[6.5rem_1fr_6.5rem] items-center gap-3" data-testid={`gauge-${el}`}>
      <span className="truncate text-sm font-semibold text-metal-700">{elementName(el, lang)}</span>
      <span className="relative h-3 rounded-full bg-metal-100">
        {has && <span className="absolute inset-y-0 rounded-full bg-primary-200" style={{ left: pos(lo), width: `calc(${pos(hi)} - ${pos(lo)})` }} title={`Grade ${lo}–${hi}%`} />}
        {moved && <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-primary-500" style={{ left: pos(Math.min(value, after)), width: `calc(${pos(Math.max(value, after))} - ${pos(Math.min(value, after))})` }} />}
        {moved && <span className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary-600 bg-white" style={{ left: pos(after) }} />}
        {value != null && <span className={`absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow ${out ? 'bg-yellow-500' : 'bg-metal-800'}`} style={{ left: pos(value) }} />}
      </span>
      <span className="text-right font-mono text-sm">
        <span className={`font-bold ${out ? 'text-yellow-700' : 'text-metal-900'}`}>{fmtPct(el, value)}</span>
        {moved && <span className="text-primary-700"><ArrowRight size={12} className="mx-0.5 inline" />{fmtPct(el, after)}</span>}
      </span>
    </div>
  );
}
export function ChemistryPanel({ flow, lang }) {
  const ranges = flow.gate?.spec?.ranges || {};
  const after = flow.plan?.corrected;
  const an = flow.analysis?.steps?.anomalyDetection;
  const any = ELEMENTS.some(el => flow.composition[el] != null);
  return (
    <div className="space-y-2.5">
      {any ? ELEMENTS.map(el => <Gauge key={el} el={el} value={flow.composition[el]} range={ranges[el]} after={after?.[el]} lang={lang} />)
        : <p className="text-sm text-metal-500">After GO, say the spectrometer reading: carbon, silicon, manganese, phosphorus, sulphur.</p>}
      {any && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-metal-500">
          <span className="inline-flex items-center gap-1"><span className="h-2 w-4 rounded-full bg-primary-200" />grade range</span>
          <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-metal-800" />reading</span>
          {after && <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-full border-2 border-primary-600 bg-white" />after additions</span>}
          {an && <span className="ml-auto inline-flex items-center gap-2">Deviation <Badge variant={an.severity === 'HIGH' ? 'error' : an.severity === 'MEDIUM' ? 'warning' : 'success'}>{an.severity}</Badge><span className="font-mono">score {Number(an.anomaly_score || 0).toFixed(2)}</span></span>}
        </div>
      )}
    </div>
  );
}

// ── Correction plan and predicted properties ────────────────────────────────
export function PlanPanel({ plan, mech }) {
  if (!plan) return <p className="text-sm text-metal-500">After the reading, ask: "Enna add pannanum?" / "What should I add?"</p>;
  const tiles = mech ? [['UTS', Math.round(mech.predicted_uts_mpa), 'MPa'], ['Yield', Math.round(mech.predicted_ys_mpa), 'MPa'], ['Elongation', Number(mech.predicted_elongation_pct).toFixed(1), '%'], ['Hardness', Math.round(mech.predicted_hardness_hb), 'HB']] : [];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-metal-600">Strategy</span><Badge variant="primary" className="capitalize">{plan.strategy}</Badge>
        {plan.lines.length ? plan.lines.map(l => (
          <span key={l.element} className="inline-flex items-baseline gap-1 rounded-lg border border-primary-200 bg-white px-3 py-1.5 text-sm shadow-sm">
            <span className="font-mono text-base font-bold text-metal-900">{l.kg} kg</span><span className="font-semibold text-metal-700">{l.alloy}</span><span className="text-xs text-primary-700">+{l.pct}% {l.element}</span>
          </span>
        )) : <span className="text-sm text-metal-600">No additions needed</span>}
      </div>
      {mech && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {tiles.map(([label, v, unit]) => (
            <div key={label} className="rounded-lg border border-metal-200 bg-metal-50 px-3 py-2">
              <div className="text-[11px] font-semibold uppercase text-metal-500">{label}</div>
              <div className="font-mono text-lg font-bold text-metal-900">{v}<span className="ml-0.5 text-xs font-normal text-metal-500">{unit}</span></div>
            </div>
          ))}
          <div className={`flex flex-col justify-center rounded-lg border px-3 py-2 ${mech.quality_result === 'PASS' ? 'border-primary-300 bg-primary-50' : 'border-red-300 bg-red-50'}`}>
            <div className="text-[11px] font-semibold uppercase text-metal-500">Grade</div>
            <div className={`text-lg font-extrabold ${mech.quality_result === 'PASS' ? 'text-primary-700' : 'text-red-700'}`}>{mech.quality_result}</div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tap and report ──────────────────────────────────────────────────────────
export function TapPanel({ flow, phone, setPhone, whatsappHref, onDownload }) {
  if (flow.step !== 'done') return <p className="text-sm text-metal-500">Say "aama" / "yes" after the plan to approve the tap. Voice never approves a tap outside grade.</p>;
  const at = flow.log[flow.log.length - 1]?.at;
  return (
    <div className="rounded-xl border border-primary-300 bg-gradient-to-r from-primary-50 to-white p-4" data-testid="tap-done">
      <div className="flex items-center gap-3">
        <CheckCircle2 size={32} className="text-primary-600" />
        <div>
          <div className="text-base font-extrabold text-primary-900">Heat {flow.heatId} approved for tap by voice</div>
          <div className="text-xs text-metal-600">Saved with an audit entry{at ? ` at ${new Date(at).toLocaleTimeString()}` : ''}. Predictions are estimates; confirm with a test bar.</div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="Supervisor WhatsApp (optional)" aria-label="Supervisor WhatsApp number" className="w-56 rounded-lg border border-metal-300 px-3 py-1.5 text-sm" />
        <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-lg bg-gradient-metal px-3 py-1.5 text-sm font-semibold text-white shadow-metal"><Send size={16} className="mr-1" />Send on WhatsApp</a>
        <Button size="sm" variant="outline" onClick={onDownload}><Download size={16} className="mr-1" />Heat sheet (Excel)</Button>
      </div>
    </div>
  );
}

// ── ₹ impact: correcting this heat vs rejecting it ──────────────────────────
export function ImpactCard({ impact }) {
  if (!impact) return null;
  const { correction, reject, savedRs } = impact;
  return (
    <div className="rounded-xl border border-primary-200 bg-white p-3" data-testid="impact-card">
      <div className="grid grid-cols-3 items-stretch gap-2 text-center">
        <div className="rounded-lg bg-metal-50 px-2 py-2">
          <div className="text-[11px] font-semibold uppercase text-metal-500">Correction</div>
          <div className="font-mono text-lg font-bold text-metal-900">{rupees(correction.rs)}</div>
          <div className="text-[11px] text-metal-500">{correction.lines.map(l => `${l.kg} kg × ₹${l.price}`).join(' + ') || 'no additions'}</div>
        </div>
        <div className="rounded-lg bg-metal-50 px-2 py-2">
          <div className="text-[11px] font-semibold uppercase text-metal-500">If rejected</div>
          <div className="font-mono text-lg font-bold text-metal-900">{rupees(reject.rs)}</div>
          <div className="text-[11px] text-metal-500">energy {rupees(reject.energyRs)} + metal to returns {rupees(reject.downgradeRs)}</div>
        </div>
        <div className="rounded-lg bg-gradient-metal px-2 py-2 text-white">
          <div className="text-[11px] font-semibold uppercase opacity-90">Saved by voice</div>
          <div className="font-mono text-xl font-extrabold">{rupees(savedRs)}</div>
          <div className="text-[11px] opacity-90">this heat · estimate</div>
        </div>
      </div>
      <p className="mt-2 text-[11px] text-metal-500">From your lot prices (₹/kg) and the energy model's ₹ for this melt.</p>
    </div>
  );
}

// ── "Try saying": the phrase for this step, in the chosen language ─────────
export function TrySaying({ phrase, onUse, disabled }) {
  if (!phrase) return null;
  return (
    <button type="button" onClick={() => onUse(phrase)} disabled={disabled} data-testid="try-saying"
      className="w-full rounded-lg border border-dashed border-primary-300 bg-primary-50/60 px-3 py-2 text-left text-sm text-primary-900 transition hover:bg-primary-100 disabled:opacity-60">
      <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-primary-700">Try saying</span>
      “{phrase}”
      <span className="ml-1 text-[11px] text-primary-600">(tap to type it)</span>
    </button>
  );
}

// ── Owner's view: today's shift ────────────────────────────────────────────
export function ShiftCard({ entries, phone, setPhone, whatsappHref, onClear }) {
  const saved = entries.reduce((s, e) => s + e.savedRs, 0);
  return (
    <div data-testid="shift-card">
      {!entries.length ? (
        <p className="text-sm text-metal-500">Heats approved by voice today appear here, with the rupees each correction saved. The owner gets the whole shift in one WhatsApp message.</p>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-metal-50 py-2"><div className="text-[11px] font-semibold uppercase text-metal-500">Heats</div><div className="font-mono text-xl font-bold">{entries.length}</div></div>
            <div className="rounded-lg bg-metal-50 py-2"><div className="text-[11px] font-semibold uppercase text-metal-500">Corrections</div><div className="font-mono text-xl font-bold">{rupees(entries.reduce((s, e) => s + e.correctionRs, 0))}</div></div>
            <div className="rounded-lg bg-gradient-metal py-2 text-white"><div className="text-[11px] font-semibold uppercase opacity-90">Saved</div><div className="font-mono text-xl font-extrabold">{rupees(saved)}</div></div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase text-metal-500"><th className="py-1">Heat</th><th>Time</th><th>Added</th><th>UTS</th><th className="text-right">Saved</th></tr></thead>
              <tbody>
                {entries.map(e => (
                  <tr key={`${e.heatId}-${e.at}`} className="border-t border-metal-100">
                    <td className="py-1.5 font-semibold">{e.heatId} <span className="text-xs font-normal text-metal-500">{e.grade}</span></td>
                    <td className="text-metal-600">{new Date(e.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</td>
                    <td className="text-metal-700">{e.adds}</td>
                    <td className="font-mono">{e.uts} <span className={e.quality === 'PASS' ? 'text-primary-700' : 'text-red-600'}>{e.quality}</span></td>
                    <td className="text-right font-mono font-bold text-primary-700">{rupees(e.savedRs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="Owner WhatsApp (optional)" aria-label="Owner WhatsApp number" className="w-52 rounded-lg border border-metal-300 px-3 py-1.5 text-sm" />
            <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-lg bg-gradient-metal px-3 py-1.5 text-sm font-semibold text-white shadow-metal"><Send size={16} className="mr-1" />Send shift to owner</a>
            <Button size="sm" variant="outline" onClick={onClear}>Clear shift</Button>
          </div>
        </>
      )}
    </div>
  );
}

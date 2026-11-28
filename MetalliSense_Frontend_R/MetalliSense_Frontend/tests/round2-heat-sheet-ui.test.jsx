// Round 2 · voice heat sheet panels render every stage of a real heat.
import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StepTracker, Conversation, GateStrip, ChargeList, ChemistryPanel, PlanPanel, TapPanel } from '../src/heatSheet/HeatSheetPanels';
import { initialState } from '../src/heatSheet/heatFlow';

const html = el => renderToStaticMarkup(el);
const gate = { decision: 'GO', headline: 'All checks passed.', checks: [{ status: 'PASS' }, { status: 'PASS' }, { status: 'INFO' }], ai: { before_correction: { risk: 0.0458 } }, energy: { kwhPerT: 528 }, spec: { ranges: { C: [3, 4], Si: [1.8, 2.8], Mn: [0.3, 1], P: [0.01, 0.08], S: [0.01, 0.03] } } };
const done = {
  ...initialState(), step: 'done', heatId: 'H-1051', grade: 'SG-IRON', gate,
  heat: { charge: [{ lotId: 'PIG-0901', kg: 400 }, { lotId: 'ALY-0903', kg: 12 }] },
  lots: { 'PIG-0901': { type: 'PIG_IRON' }, 'ALY-0903': { type: 'FERROALLOY', alloy: 'FeSi-75' } },
  composition: { C: 3.42, Si: 2.1, Mn: 0.35, P: 0.04, S: 0.01 },
  analysis: { steps: { anomalyDetection: { severity: 'HIGH', anomaly_score: 0.78 } } },
  plan: { strategy: 'balanced', lines: [{ element: 'Si', pct: 0.204, alloy: 'FeSi 75', kg: 3 }], corrected: { C: 3.42, Si: 2.304, Mn: 0.35, P: 0.04, S: 0.01 } },
  mech: { predicted_uts_mpa: 485.2, predicted_ys_mpa: 330, predicted_elongation_pct: 20, predicted_hardness_hb: 180, quality_result: 'PASS' },
  log: [{ at: '2026-11-27T10:00:00Z', heard: 'aama' }],
};

describe('voice heat sheet panels', () => {
  it('marks finished steps and the current one', () => {
    const out = html(<StepTracker steps={[{ id: 'a', label: 'Charge', hint: '' }, { id: 'b', label: 'Reading', hint: '' }]} current={1} />);
    expect(out).toMatch(/aria-current="step"/);
    expect(out.match(/<svg/g)).toHaveLength(1); // one check mark
  });
  it('keeps every turn of the conversation', () => {
    const out = html(<Conversation turns={[{ who: 'you', text: 'Heat 1051' }, { who: 'kural', text: 'GO' }]} pending="Listening…" />);
    expect(out).toMatch(/Heat 1051/); expect(out).toMatch(/GO/); expect(out).toMatch(/Listening…/);
  });
  it('shows the gate decision with its checks, risk and energy', () => {
    expect(html(<GateStrip gate={gate} />)).toMatch(/2\/3 checks passed · charge risk 4\.6% · 528 kWh\/t/);
  });
  it('names charge materials and totals the kilos', () => {
    const out = html(<ChargeList heat={done.heat} lots={done.lots} />);
    expect(out).toMatch(/Pig iron/); expect(out).toMatch(/FeSi-75/); expect(out).toMatch(/412 kg/);
  });
  it('shows each reading against its range and where the additions move it', () => {
    const out = html(<ChemistryPanel flow={done} lang="en" />);
    expect(out).toMatch(/2\.10/); expect(out).toMatch(/2\.30/); expect(out).toMatch(/after additions/); expect(out).toMatch(/HIGH/);
  });
  it('shows the plan, the predicted properties and the finished tap', () => {
    const plan = html(<PlanPanel plan={done.plan} mech={done.mech} />);
    expect(plan).toMatch(/FeSi 75/); expect(plan).toMatch(/485/); expect(plan).toMatch(/PASS/);
    const tap = html(<TapPanel flow={done} phone="" setPhone={() => {}} whatsappHref="https://wa.me/" onDownload={() => {}} />);
    expect(tap).toMatch(/Heat H-1051 approved for tap by voice/); expect(tap).toMatch(/Send on WhatsApp/);
    expect(html(<TapPanel flow={{ ...done, step: 'confirm' }} phone="" setPhone={() => {}} whatsappHref="" onDownload={() => {}} />)).toMatch(/never approves a tap outside grade/);
  });
});

// ── ₹ impact and the owner's shift ──────────────────────────────────────────
import { heatImpact, correctionCost, rejectCost, rupees } from '../src/heatSheet/heatCost';
import { shiftEntry, addToShift, readShift, shiftText, clearShift } from '../src/heatSheet/shiftLog';
import { ImpactCard, TrySaying, ShiftCard } from '../src/heatSheet/HeatSheetPanels';
import { reportText, heatSheetRows } from '../src/heatSheet/heatReport';

const LOTS = {
  'PIG-0901': { type: 'PIG_IRON', cost: 50 }, 'RET-1043': { type: 'RETURNS', cost: 38 }, 'SCR-0912': { type: 'STEEL_SCRAP', cost: 36 },
  'ALY-0903': { type: 'FERROALLOY', alloy: 'FeSi-75', cost: 105 }, 'ALY-0904': { type: 'FERROALLOY', alloy: 'HC FeMn', cost: 78 }, 'ALY-0905': { type: 'FERROALLOY', alloy: 'Recarburiser', cost: 65 },
};
const SAMPLE = {
  ...done, lots: LOTS, gate: { ...gate, energy: { rs: 4308 } },
  heat: { charge: [{ lotId: 'PIG-0901', kg: 400 }, { lotId: 'RET-1043', kg: 500 }, { lotId: 'SCR-0912', kg: 100 }, { lotId: 'ALY-0903', kg: 12 }, { lotId: 'ALY-0904', kg: 8 }] },
  plan: { ...done.plan, lines: [{ element: 'C', pct: 0.08, alloy: 'recarburiser', kg: 1 }, { element: 'Si', pct: 0.2, alloy: 'FeSi 75', kg: 3 }, { element: 'Mn', pct: 0.3, alloy: 'FeMn', kg: 4 }] },
};

class MemoryStorage { constructor() { this.m = {}; } getItem(k) { return this.m[k] ?? null; } setItem(k, v) { this.m[k] = String(v); } removeItem(k) { delete this.m[k]; } }

describe('rupees saved by a voice correction', () => {
  it('prices the correction from the lot prices', () => {
    expect(correctionCost(SAMPLE.plan, LOTS)).toMatchObject({ rs: 65 + 315 + 312 });
  });
  it('prices a rejected heat as melting energy plus metal downgraded to returns', () => {
    // charge value 20000 + 19000 + 3600 + 1260 + 624 = 44484; as returns 1020 × 38 = 38760
    expect(rejectCost(SAMPLE.heat, LOTS, { rs: 4308 })).toEqual({ kg: 1020, downgradeRs: 5724, energyRs: 4308, rs: 10032 });
    expect(heatImpact(SAMPLE).savedRs).toBe(10032 - 692);
    expect(heatImpact({ ...SAMPLE, plan: null })).toBeNull();
    expect(rupees(9340)).toBe('₹9,340');
  });
  it('shows the saving on screen, in the WhatsApp report and in the Excel sheet', () => {
    expect(html(<ImpactCard impact={heatImpact(SAMPLE)} />)).toMatch(/₹9,340/);
    expect(reportText(SAMPLE)).toMatch(/correction ₹692 vs rejected heat ₹10,032, saved about ₹9,340/);
    expect(heatSheetRows(SAMPLE)).toContainEqual(['Saved Rs (estimate)', 9340]);
  });
  it('keeps today\'s shift, one row per heat, and writes the owner\'s message', () => {
    const store = new MemoryStorage();
    const at = new Date('2026-11-28T10:30:00Z');
    addToShift(shiftEntry(SAMPLE, at), store);
    addToShift(shiftEntry(SAMPLE, at), store);
    addToShift(shiftEntry({ ...SAMPLE, heatId: 'H-1052' }, at), store);
    const rows = readShift(store, '2026-11-28');
    expect(rows.map(r => r.heatId)).toEqual(['H-1051', 'H-1052']);
    expect(shiftText(rows, '2026-11-28')).toMatch(/2 heats approved by voice[\s\S]*rejected heats avoided ₹18,680/);
    expect(html(<ShiftCard entries={rows} phone="" setPhone={() => {}} whatsappHref="#" onClear={() => {}} />)).toMatch(/Send shift to owner/);
    clearShift(store); expect(readShift(store, '2026-11-28')).toEqual([]);
  });
  it('suggests the phrase for the step', () => {
    expect(html(<TrySaying phrase="Enna add pannanum?" onUse={() => {}} />)).toMatch(/Try saying[\s\S]*Enna add pannanum\?/);
    expect(html(<TrySaying phrase={null} onUse={() => {}} />)).toBe('');
  });
});

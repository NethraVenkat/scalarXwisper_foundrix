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

// Round 2 · voice heat sheet: parser, flow and report tests.
import { describe, it, expect, vi } from 'vitest';
import { parseHeatSpeech } from '../src/heatSheet/parseHeatSpeech';
import { handleTurn, initialState, additionsToKg, correctedComposition, rangeCheck, withBalance } from '../src/heatSheet/heatFlow';
import { reportText, heatSheetCsv, whatsappLink } from '../src/heatSheet/heatReport';
import { SAMPLE_HEAT } from '../src/heatSheet/sampleHeat';

const READING = { C: 3.42, Si: 2.1, Mn: 0.35, P: 0.04, S: 0.01 };

describe('parseHeatSpeech', () => {
  it.each(['tanglish', 'ta', 'hi', 'en'])('reads the %s sample heat', mode => {
    const [charge, chem, ask, yes] = SAMPLE_HEAT[mode].map(parseHeatSpeech);
    expect(charge).toMatchObject({ intent: 'charge', heatId: 'H-1051', grade: 'SG-IRON', charge: { PIG_IRON: 400, RETURNS: 500, STEEL_SCRAP: 100 } });
    expect(chem.intent).toBe('chemistry');
    expect(chem.composition).toEqual(READING);
    expect(ask.intent).toBe('ask');
    expect(yes.intent).toBe('yes');
  });
  it('reads spoken decimals and tonnes', () => {
    expect(parseHeatSpeech('silicon two point four').composition).toEqual({ Si: 2.4 });
    expect(parseHeatSpeech('सिलिकॉन दो पॉइंट चार').composition).toEqual({ Si: 2.4 });
    expect(parseHeatSpeech('pig iron 1.2 tonne').charge).toEqual({ PIG_IRON: 1200 });
    expect(parseHeatSpeech('H-1052 status').heatId).toBe('H-1052');
  });
  it('treats "no, silicon 2.4" as a correction and bare "illa" as no', () => {
    expect(parseHeatSpeech('Illa, silicon rendu point naalu')).toMatchObject({ intent: 'correction', composition: { Si: 2.4 } });
    expect(parseHeatSpeech('இல்லை').intent).toBe('no');
    expect(parseHeatSpeech('yen?').intent).toBe('why');
  });
});

describe('heat maths', () => {
  it('converts % additions to ferroalloy kg', () => {
    expect(additionsToKg({ Si: 0.3, Mn: 0, P: 0.1 }, 950)).toEqual([{ element: 'Si', pct: 0.3, alloy: 'FeSi 75', kg: 4 }]);
  });
  it('applies additions and checks ranges', () => {
    expect(correctedComposition(READING, { Si: 0.3 }).Si).toBe(2.4);
    expect(rangeCheck(READING, { Si: [2.2, 2.8], Mn: [0.1, 0.5] })).toEqual({ low: ['Si'], high: [] });
    expect(withBalance({ C: 3.5, Si: 2.5, Mn: 0.5 }).Fe).toBe(93.5);
  });
});

function fakeApi(decision = 'GO') {
  const ok = data => ({ data: { status: 'success', data } });
  return {
    getHeat: vi.fn(async () => ok({ heatId: 'H-1051', grade: 'SG-IRON', status: 'PLANNED', charge: [{ lotId: 'PIG-0901', kg: 400 }, { lotId: 'RET-1043', kg: 500 }, { lotId: 'SCR-0912', kg: 100 }] })),
    getLots: vi.fn(async () => ok([{ lotId: 'PIG-0901', materialType: 'PIG_IRON' }, { lotId: 'RET-1043', materialType: 'RETURNS' }, { lotId: 'SCR-0912', materialType: 'STEEL_SCRAP' }])),
    updateCharge: vi.fn(async () => ok({})),
    runGateCheck: vi.fn(async () => ok({ decision, warnings: ['Si could fall below minimum'], blocking: ['Copper 0.5% exceeds limit'], spec: { ranges: { C: [3.3, 3.9], Si: [2.2, 2.8], Mn: [0.1, 0.5], P: [0, 0.05], S: [0, 0.02] } }, prediction: { metalKg: 950 } })),
    startMelting: vi.fn(async () => ok({ status: 'MELTING' })),
    runFullAnalysis: vi.fn(async () => ({ data: { steps: { anomalyDetection: { severity: 'MEDIUM', anomaly_score: 0.42 }, alloyRecommendation: { recommended_additions: { Si: 0.3 } }, rlOptimization: { candidates: [{ strategy: 'conservative', recommended_additions: { Si: 0.2 } }, { strategy: 'balanced', recommended_additions: { Si: 0.3 }, estimatedCost: { totalAdditionsCost: 900 } }] } } } })),
    predictMechanical: vi.fn(async () => ok({ predicted_uts_mpa: 521.4, predicted_ys_mpa: 330, predicted_elongation_pct: 8.2, predicted_hardness_hb: 190, quality_result: 'PASS' })),
    completeHeat: vi.fn(async () => ok({ heatId: 'H-1051', status: 'COMPLETED', tap: { approvedBy: 'Kural voice (operator)' } })),
    explain: vi.fn(async () => { throw Object.assign(Error('503'), { response: { status: 503 } }); }),
  };
}

describe('handleTurn: four spoken turns end to end', () => {
  it('runs charge -> reading -> correction -> tap with every model endpoint', async () => {
    const api = fakeApi();
    let s = initialState(); let out;
    for (const line of SAMPLE_HEAT.tanglish) { out = await handleTurn(s, line, api, 'en'); s = out.state; }
    expect(api.runGateCheck).toHaveBeenCalledWith('H-1051', expect.any(String));
    expect(api.startMelting).toHaveBeenCalledWith('H-1051', { operator: 'Kural voice (operator)' });
    expect(api.runFullAnalysis).toHaveBeenCalledWith(expect.objectContaining({ metalGrade: 'SG-IRON', batchWeightKg: 950 }));
    expect(api.predictMechanical).toHaveBeenCalledWith('SG-IRON', expect.objectContaining({ Si: 2.4 }));
    expect(api.completeHeat).toHaveBeenCalledWith('H-1051', expect.objectContaining({ approvedBy: 'Kural voice (operator)' }));
    expect(s.step).toBe('done');
    expect(s.plan.lines).toEqual([{ element: 'Si', pct: 0.3, alloy: 'FeSi 75', kg: 4 }]);
    expect(out.speech).toMatch(/approved for tap/);
  });
  it('never starts a HOLD heat by voice', async () => {
    const api = fakeApi('HOLD');
    const out = await handleTurn(initialState(), SAMPLE_HEAT.en[0], api, 'en');
    expect(api.startMelting).not.toHaveBeenCalled();
    expect(out.speech).toMatch(/HOLD/);
    expect(out.state.step).toBe('charge');
  });
  it('needs a spoken yes before starting a WARN heat', async () => {
    const api = fakeApi('WARN');
    let out = await handleTurn(initialState(), SAMPLE_HEAT.en[0], api, 'en');
    expect(out.state.step).toBe('confirmStart'); expect(api.startMelting).not.toHaveBeenCalled();
    out = await handleTurn(out.state, 'yes', api, 'en');
    expect(api.startMelting).toHaveBeenCalledWith('H-1051', { operator: 'Kural voice (operator)', acknowledgeWarnings: true });
  });
  it('asks for missing elements and reports "Key not set" for why', async () => {
    const api = fakeApi();
    let out = await handleTurn(initialState(), SAMPLE_HEAT.en[0], api, 'en');
    out = await handleTurn(out.state, 'carbon 3.4', api, 'en');
    expect(out.speech).toMatch(/silicon, manganese/);
    out = await handleTurn(out.state, 'why', api, 'en');
    expect(out.speech).toMatch(/Key not set/);
  });
  it('speaks Tamil and Hindi replies', async () => {
    expect((await handleTurn(initialState(), SAMPLE_HEAT.ta[0], fakeApi(), 'ta')).speech).toMatch(/உருக்க/);
    expect((await handleTurn(initialState(), SAMPLE_HEAT.hi[0], fakeApi(), 'hi')).speech).toMatch(/मेल्टिंग/);
  });
});

describe('report', () => {
  it('builds the WhatsApp text and an Excel-ready sheet', async () => {
    const api = fakeApi(); let s = initialState();
    for (const line of SAMPLE_HEAT.en) s = (await handleTurn(s, line, api, 'en')).state;
    expect(reportText(s)).toMatch(/Heat H-1051/);
    expect(reportText(s)).toMatch(/4 kg FeSi 75/);
    expect(whatsappLink(s, '+91 98765 43210')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    const csv = heatSheetCsv(s);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toMatch(/Reading Si %,2\.1/);
  });
});

describe('speech: Wispr only, recorded as 16 kHz WAV', () => {
  it('records frames into one 16 kHz WAV file', async () => {
    const { startWavRecording } = await import('../src/services/browserSpeech');
    let push; const stop = vi.fn();
    const capture = async ({ onFrame }) => { push = onFrame; return { stop }; };
    const levels = [];
    const rec = await startWavRecording({ capture, onLevel: v => levels.push(v) });
    push(new Int16Array(512).fill(1000).buffer); push(new Int16Array(512).fill(-1000).buffer);
    const file = await rec.stop();
    const view = new DataView(await file.arrayBuffer());
    expect(file.type).toBe('audio/wav');
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint32(40, true)).toBe(2048);
    expect(stop).toHaveBeenCalled();
    expect(Math.max(...levels)).toBeGreaterThan(0);
  });
  it('the Wispr key never appears in frontend code', async () => {
    const fs = await import('node:fs');
    const src = fs.readFileSync(new URL('../src/services/browserSpeech.js', import.meta.url), 'utf8');
    expect(src).not.toMatch(/WISPR_API_KEY|platform-api\.wisprflow/);
  });
});

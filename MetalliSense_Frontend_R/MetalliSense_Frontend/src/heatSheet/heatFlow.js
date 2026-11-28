// Round 2 · Voice heat sheet: the four spoken turns as a small state machine.
//   1 charge    -> pre-melt risk + gate check -> start melting (GO only, WARN on "yes", never HOLD)
//   2 chemistry -> full analysis (anomaly + alloy + RL)
//   3 ask       -> balanced strategy additions + mechanical prediction on corrected chemistry
//   4 yes       -> tap approval (existing sales/complete endpoint), report ready
// All model calls go through the app's existing endpoints, injected as `api`.
import { parseHeatSpeech } from './parseHeatSpeech';
import { say, elementName, materialName, quality, strategyName, joinList } from './messages';
import { heatImpact } from './heatCost';

export const ELEMENTS = ['C', 'Si', 'Mn', 'P', 'S'];
const REQUIRED = ['C', 'Si', 'Mn'];
// Ferroalloy used to raise each element: content fraction and furnace recovery.
export const ALLOYS = {
  Si: { name: 'FeSi 75', content: 0.75, recovery: 0.9 },
  Mn: { name: 'FeMn', content: 0.76, recovery: 0.9 },
  C: { name: 'recarburiser', content: 0.98, recovery: 0.9 },
};
const OPERATOR = 'Kural voice (operator)';
const unwrap = r => r?.data?.data ?? r?.data ?? r;
const round = (v, d = 2) => Math.round(Number(v) * 10 ** d) / 10 ** d;

export const initialState = () => ({
  step: 'charge', heatId: null, grade: null, heat: null, lots: {}, gate: null, composition: {},
  analysis: null, outOfRange: { low: [], high: [] }, plan: null, mech: null, tap: null, log: [],
});

export function additionsToKg(additions = {}, metalKg = 1000) {
  return Object.entries(additions)
    .filter(([el, pct]) => ALLOYS[el] && Number(pct) > 0)
    .map(([el, pct]) => {
      const a = ALLOYS[el];
      return { element: el, pct: round(pct, 3), alloy: a.name, kg: Math.max(1, Math.round((Number(pct) / 100) * metalKg / (a.content * a.recovery))) };
    });
}

export function correctedComposition(composition, additions = {}) {
  const out = { ...composition };
  for (const [el, pct] of Object.entries(additions)) if (ELEMENTS.includes(el) && Number(pct) > 0) out[el] = round((out[el] || 0) + Number(pct), 3);
  return out;
}

export function withBalance(composition) {
  const alloyed = ELEMENTS.reduce((s, el) => s + (Number(composition[el]) || 0), 0);
  return { Fe: round(100 - alloyed, 3), P: 0, S: 0, ...composition };
}

export function rangeCheck(composition, ranges = {}) {
  const low = [], high = [];
  for (const el of ELEMENTS) {
    const r = ranges[el]; const v = composition[el];
    if (!Array.isArray(r) || v == null) continue;
    if (v < r[0]) low.push(el); else if (v > r[1]) high.push(el);
  }
  return { low, high };
}

// Apply spoken kg to the heat's charge lines. Materials the heat has no lot for are
// reported back (never silently dropped).
function mapCharge(heat, lots, spoken) {
  const typeOf = Object.fromEntries((lots || []).map(l => [l.lotId, l.materialType]));
  const charge = (heat.charge || []).map(line => ({ lotId: line.lotId, kg: Number(line.kg) }));
  let changed = false; const missing = [];
  for (const [mat, kg] of Object.entries(spoken)) {
    const line = charge.find(l => typeOf[l.lotId] === mat);
    if (!line) missing.push(mat);
    else if (line.kg !== kg) { line.kg = kg; changed = true; }
  }
  return { charge: changed ? charge : null, missing };
}

// Spoken read-back of what was stored, so a misheard number is caught at once.
const readBack = (composition, lang) => joinList(ELEMENTS.filter(el => composition[el] != null).map(el => `${elementName(el, lang)} ${composition[el]}`), lang);

// "Why?" answered from the analysis already on screen, in the operator's language.
function explainWhy(s, lang) {
  if (!s.analysis) return say('whyNeedsReading', lang);
  const an = s.analysis.steps?.anomalyDetection || {};
  const ranges = s.gate?.spec?.ranges || {};
  const out = [...s.outOfRange.low.map(el => [el, 'low']), ...s.outOfRange.high.map(el => [el, 'high'])]
    .map(([el, dir]) => say('whyOut', lang, elementName(el, lang), s.composition[el], dir, ranges[el]?.[dir === 'low' ? 0 : 1]));
  const state = out.length ? joinList(out, lang) : say('whyInRange', lang);
  const plan = !s.plan ? say('whyAskPlan', lang)
    : s.plan.lines.length ? say('whyPlan', lang, joinList(s.plan.lines.map(l => say('addLine', lang, l.kg, l.alloy)), lang))
      : say('whyNoAdds', lang);
  return say('why', lang, Number(an.anomaly_score || 0).toFixed(2), an.severity || 'LOW', state, plan);
}

const firstText = list => (list || []).map(x => (typeof x === 'string' ? x : x?.text || x?.title || '')).filter(Boolean)[0] || '';

// One spoken turn. Returns the next state and what to say/show.
export async function handleTurn(state, transcript, api, lang = 'en') {
  const parsed = typeof transcript === 'string' ? parseHeatSpeech(transcript) : transcript;
  const s = { ...state, log: [...state.log, { at: new Date().toISOString(), heard: parsed.text, step: state.step }] };
  const reply = (next, key, ...args) => ({ state: next, speech: say(key, lang, ...args), parsed });
  try {
    if (s.step === 'done') return reply(s, 'done');
    if (parsed.intent === 'why') return { state: s, speech: explainWhy(s, lang), parsed };

    if (s.step === 'charge') {
      const heatId = parsed.heatId || s.heatId;
      if (!heatId) return reply(s, 'needHeat');
      const heat = unwrap(await api.getHeat(heatId));
      const lots = unwrap(await api.getLots());
      const { charge: newCharge, missing } = mapCharge(heat, lots, parsed.charge);
      if (newCharge || (parsed.grade && parsed.grade !== heat.grade)) await api.updateCharge(heatId, { charge: newCharge || heat.charge, ...(parsed.grade ? { grade: parsed.grade } : {}) });
      const note = missing.length ? ` ${say('notInCharge', lang, joinList(missing.map(mt => materialName(mt, lang)), lang))}` : '';
      const gate = unwrap(await api.runGateCheck(heatId, OPERATOR));
      const lotInfo = Object.fromEntries((lots || []).map(l => [l.lotId, { type: l.materialType, alloy: l.alloyName, supplier: l.supplier, cost: l.costPerKg }]));
      const charged = newCharge ? { ...heat, charge: newCharge } : heat;
      const next = { ...s, heatId, grade: parsed.grade || heat.grade, heat: charged, lots: lotInfo, gate, step: 'charge' };
      const num = heatId.replace('H-', '');
      const noted = out => ({ ...out, speech: out.speech + note });
      if (gate.decision === 'GO') {
        await api.startMelting(heatId, { operator: OPERATOR });
        return noted(reply({ ...next, step: 'chemistry' }, 'go', num));
      }
      if (gate.decision === 'WARN') return noted(reply({ ...next, step: 'confirmStart' }, 'warn', num, firstText(gate.warnings)));
      return noted(reply(next, 'hold', num, firstText(gate.blocking)));
    }

    if (s.step === 'confirmStart') {
      if (parsed.intent === 'yes') {
        await api.startMelting(s.heatId, { operator: OPERATOR, acknowledgeWarnings: true });
        return reply({ ...s, step: 'chemistry' }, 'go', s.heatId.replace('H-', ''));
      }
      if (parsed.intent === 'no') return reply({ ...s, step: 'charge' }, 'stopped');
      return reply(s, 'notHeard');
    }

    if (parsed.intent === 'chemistry' || parsed.intent === 'correction') {
      const composition = { ...s.composition, ...parsed.composition };
      const rejected = Object.entries(parsed.rejected || {});
      if (rejected.length) {
        const items = joinList(rejected.map(([el, v]) => `${elementName(el, lang)} ${v}`), lang);
        return reply({ ...s, composition, step: s.analysis ? s.step : 'chemistry' }, 'implausible', items, joinList(rejected.map(([el]) => elementName(el, lang)), lang));
      }
      const missing = REQUIRED.filter(el => composition[el] == null);
      if (missing.length) return reply({ ...s, composition, step: 'chemistry' }, 'needElements', joinList(missing.map(el => elementName(el, lang)), lang));
      const metalKg = Number(s.gate?.prediction?.metalKg) || 1000;
      const analysis = unwrap(await api.runFullAnalysis({ metalGrade: s.grade, composition: withBalance(composition), batchWeightKg: Math.round(metalKg) }));
      const out = rangeCheck(composition, s.gate?.spec?.ranges);
      const sev = analysis?.steps?.anomalyDetection?.severity || 'LOW';
      const next = { ...s, composition, analysis, outOfRange: out, step: 'advice', plan: null, mech: null };
      const heard = say('heardReading', lang, readBack(composition, lang));
      if (!out.low.length && !out.high.length) return reply(next, 'chemistryOk', sev, heard);
      return reply(next, 'chemistryOff', sev, joinList(out.low.map(el => elementName(el, lang)), lang), joinList(out.high.map(el => elementName(el, lang)), lang), heard);
    }

    if (parsed.intent === 'ask' && s.analysis) {
      const steps = s.analysis.steps || {};
      const candidates = steps.rlOptimization?.candidates || [];
      const chosen = candidates.find(c => String(c.strategy).toLowerCase() === 'balanced') || candidates[0] || null;
      const additions = chosen?.recommended_additions || steps.alloyRecommendation?.recommended_additions || {};
      const metalKg = Number(s.gate?.prediction?.metalKg) || 1000;
      const lines = additionsToKg(additions, metalKg);
      const corrected = correctedComposition(s.composition, additions);
      const mech = unwrap(await api.predictMechanical(s.grade, corrected));
      const plan = { strategy: chosen?.strategy || 'balanced', additions, lines, corrected, estimatedCost: chosen?.estimatedCost || null };
      const adds = joinList(lines.map(l => say('addLine', lang, l.kg, l.alloy)), lang);
      const uts = Math.round(mech?.predicted_uts_mpa || 0); const elong = round(mech?.predicted_elongation_pct || 0, 1);
      const strategy = strategyName(plan.strategy, lang);
      // Safety: voice never approves a tap whose chemistry stays outside grade after the
      // additions, or that the mechanical model predicts outside grade.
      const after = rangeCheck(corrected, s.gate?.spec?.ranges);
      const still = [...after.low, ...after.high];
      if (still.length) {
        const high = after.high.length ? ` ${say('highNote', lang, joinList(after.high.map(el => elementName(el, lang)), lang))}` : '';
        return { state: { ...s, plan, mech, step: 'chemistry' }, parsed, speech: say('adviceOut', lang, strategy, adds, joinList(still.map(el => elementName(el, lang)), lang)) + high };
      }
      if (mech?.quality_result === 'FAIL') return { state: { ...s, plan, mech, step: 'chemistry' }, parsed, speech: say('adviceFail', lang, strategy, adds, uts, elong) };
      return { state: { ...s, plan, mech, step: 'confirm' }, parsed, speech: say('advice', lang, strategy, adds, uts, elong, quality(mech?.quality_result, lang)) };
    }

    if (s.step === 'confirm') {
      if (parsed.intent === 'yes') {
        if (s.mech?.quality_result === 'FAIL') return reply({ ...s, step: 'chemistry' }, 'adviceFail', strategyName(s.plan.strategy, lang), '', Math.round(s.mech.predicted_uts_mpa || 0), round(s.mech.predicted_elongation_pct || 0, 1));
        const tap = unwrap(await api.completeHeat(s.heatId, { approvedBy: OPERATOR, composition: withBalance(s.plan.corrected), mechanical: s.mech, acceptedStrategy: { strategy: s.plan.strategy, estimatedCost: s.plan.estimatedCost?.totalAdditionsCost ?? null } }));
        const out = reply({ ...s, tap, step: 'done' }, 'tapped', s.heatId.replace('H-', ''));
        const impact = heatImpact(out.state);
        return impact?.savedRs ? { ...out, speech: `${out.speech} ${say('savedLine', lang, impact.savedRs.toLocaleString('en-IN'))}` } : out;
      }
      if (parsed.intent === 'no') return reply({ ...s, step: 'chemistry' }, 'tapHeld');
    }
    if (parsed.intent === 'yes' && s.step === 'advice') return reply(s, 'askFirst');
    if (parsed.intent === 'yes' && s.step === 'chemistry' && s.plan) return reply(s, 'tapHeld');
    if ((parsed.intent === 'yes' || parsed.intent === 'ask') && s.step === 'chemistry' && !s.analysis) return reply(s, 'needReading');
    return reply(s, s.step === 'charge' ? 'welcome' : 'notHeard');
  } catch (error) {
    const msg = error?.response?.data?.message || error?.response?.data?.detail || error?.message || 'unknown error';
    if (!error?.response && /network|ECONNREFUSED|fetch/i.test(String(error?.message))) return reply(s, 'serviceDown', 'backend');
    return reply(s, 'error', typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
}

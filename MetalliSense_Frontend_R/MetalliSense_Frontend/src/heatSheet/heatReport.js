// Round 2 · Outputs of a finished heat: WhatsApp report text and an Excel-ready heat sheet.
import { ELEMENTS } from './heatFlow';
import { heatImpact, rupees } from './heatCost';

const fmt = (v, d = 2) => (v == null || Number.isNaN(Number(v)) ? '-' : Number(v).toFixed(d));

export function reportText(state) {
  const { heatId, grade, gate, composition, plan, mech, tap } = state;
  const chem = ELEMENTS.filter(el => composition[el] != null).map(el => `${el} ${fmt(composition[el], el === 'P' || el === 'S' ? 3 : 2)}`).join(', ');
  const adds = plan?.lines?.length ? plan.lines.map(l => `${l.kg} kg ${l.alloy}`).join(', ') : 'none';
  return [
    `*MetalliSense Kural · Heat ${heatId}*`,
    `Grade: ${grade}`,
    `Pre-melt gate: ${gate?.decision || '-'}`,
    `Reading: ${chem || '-'}`,
    `Correction (${plan?.strategy || '-'}): ${adds}`,
    `Predicted: UTS ${fmt(mech?.predicted_uts_mpa, 0)} MPa, YS ${fmt(mech?.predicted_ys_mpa, 0)} MPa, elongation ${fmt(mech?.predicted_elongation_pct, 1)}%, ${fmt(mech?.predicted_hardness_hb, 0)} HB (${mech?.quality_result || '-'})`,
    `Tap: ${tap ? `approved by ${tap.tap?.approvedBy || 'voice'}` : 'not approved'}`,
    ...(heatImpact(state) ? [`Cost: correction ${rupees(heatImpact(state).correction.rs)} vs rejected heat ${rupees(heatImpact(state).reject.rs)}, saved about ${rupees(heatImpact(state).savedRs)}`] : []),
    'Recorded by voice. Predictions are estimates; confirm with a test bar.',
  ].join('\n');
}

export const whatsappLink = (state, phone = '') => `https://wa.me/${String(phone).replace(/\D/g, '')}?text=${encodeURIComponent(reportText(state))}`;

const csvCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function heatSheetRows(state) {
  const { heatId, grade, gate, composition, plan, mech, tap, heat } = state;
  const rows = [['Field', 'Value'], ['Heat', heatId], ['Grade', grade], ['Gate decision', gate?.decision || '']];
  (heat?.charge || []).forEach(l => rows.push([`Charge ${l.lotId}`, `${l.kg} kg`]));
  ELEMENTS.forEach(el => rows.push([`Reading ${el} %`, composition[el] ?? '']));
  (plan?.lines || []).forEach(l => rows.push([`Add ${l.alloy}`, `${l.kg} kg`]));
  rows.push(['Strategy', plan?.strategy || ''], ['UTS MPa', mech?.predicted_uts_mpa ?? ''], ['YS MPa', mech?.predicted_ys_mpa ?? ''],
    ['Elongation %', mech?.predicted_elongation_pct ?? ''], ['Hardness HB', mech?.predicted_hardness_hb ?? ''], ['Quality', mech?.quality_result || ''],
    ['Tap approved', tap ? 'yes' : 'no'], ['Recorded', new Date().toISOString()]);
  const impact = heatImpact(state);
  if (impact) rows.push(['Correction cost Rs', impact.correction.rs], ['Rejected heat cost Rs', impact.reject.rs], ['Saved Rs (estimate)', impact.savedRs]);
  (state.log || []).forEach((entry, i) => rows.push([`Heard ${i + 1}`, entry.heard]));
  return rows;
}

// UTF-8 BOM so Excel opens Tamil/Hindi text correctly.
export const heatSheetCsv = state => '﻿' + heatSheetRows(state).map(r => r.map(csvCell).join(',')).join('\r\n');

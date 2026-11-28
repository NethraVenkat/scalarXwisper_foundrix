// Round 2 · Today's shift for the owner: every heat approved by voice, kept in this browser
// (no server, no account) and sent as one WhatsApp message.
import { heatImpact, rupees } from './heatCost';

const KEY = 'metallisense.heatsheet.shift';
const today = (d = new Date()) => d.toISOString().slice(0, 10);

export function shiftEntry(state, at = new Date()) {
  const impact = heatImpact(state);
  return {
    day: today(at), at: at.toISOString(), heatId: state.heatId, grade: state.grade,
    adds: (state.plan?.lines || []).map(l => `${l.kg} kg ${l.alloy}`).join(', ') || 'none',
    uts: Math.round(state.mech?.predicted_uts_mpa || 0), quality: state.mech?.quality_result || '-',
    correctionRs: impact?.correction.rs ?? 0, savedRs: impact?.savedRs ?? 0,
  };
}

export function readShift(storage = globalThis.localStorage, day = today()) {
  try { return (JSON.parse(storage?.getItem(KEY) || '[]') || []).filter(e => e.day === day); } catch { return []; }
}

// One entry per heat and day: approving the same demo heat again replaces it.
export function addToShift(entry, storage = globalThis.localStorage) {
  try {
    const all = (JSON.parse(storage?.getItem(KEY) || '[]') || []).filter(e => e.day === entry.day && !(e.heatId === entry.heatId && e.day === entry.day));
    all.push(entry);
    storage?.setItem(KEY, JSON.stringify(all));
    return all;
  } catch { return [entry]; }
}

export function clearShift(storage = globalThis.localStorage) { try { storage?.removeItem(KEY); } catch { /* optional */ } }

export function shiftText(entries, day = today()) {
  const saved = entries.reduce((s, e) => s + e.savedRs, 0);
  const spent = entries.reduce((s, e) => s + e.correctionRs, 0);
  return [
    `*MetalliSense Kural · Shift ${day}*`,
    `${entries.length} heat${entries.length === 1 ? '' : 's'} approved by voice`,
    ...entries.map(e => `• ${e.heatId} ${e.grade} · ${new Date(e.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · added ${e.adds} · UTS ${e.uts} MPa ${e.quality} · saved ${rupees(e.savedRs)}`),
    `Corrections ${rupees(spent)} · rejected heats avoided ${rupees(saved)} (estimate)`,
  ].join('\n');
}

export const shiftWhatsappLink = (entries, phone = '') => `https://wa.me/${String(phone).replace(/\D/g, '')}?text=${encodeURIComponent(shiftText(entries))}`;

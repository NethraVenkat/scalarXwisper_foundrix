// Round 2 · What a heat costs in rupees, from the foundry's own lot prices and the energy model.
// A corrected heat costs its alloy additions; a rejected heat costs the melting energy plus the
// value lost when its metal goes back to the yard as returns. The difference is what voice saved.

// Plan alloy names (heatFlow.ALLOYS) → lot alloy names, with fallback prices (₹/kg) if no lot exists.
const ALLOY_LOT = { 'FeSi 75': ['FeSi-75', 105], FeMn: ['HC FeMn', 78], recarburiser: ['Recarburiser', 65] };
const RETURNS_FALLBACK = 38;

const priceOfAlloy = (alloy, lots = {}) => {
  const [lotName, fallback] = ALLOY_LOT[alloy] || [alloy, 0];
  const lot = Object.values(lots).find(l => l.type === 'FERROALLOY' && String(l.alloy).toLowerCase() === lotName.toLowerCase());
  return Number(lot?.cost) || fallback;
};

export function correctionCost(plan, lots) {
  const lines = (plan?.lines || []).map(l => ({ ...l, price: priceOfAlloy(l.alloy, lots), rs: Math.round(l.kg * priceOfAlloy(l.alloy, lots)) }));
  return { lines, rs: lines.reduce((s, l) => s + l.rs, 0) };
}

export function rejectCost(heat, lots = {}, energy) {
  const charge = heat?.charge || [];
  const returnsLot = Object.values(lots).find(l => l.type === 'RETURNS');
  const returnsPrice = Number(returnsLot?.cost) || RETURNS_FALLBACK;
  const kg = charge.reduce((s, l) => s + (Number(l.kg) || 0), 0);
  const value = charge.reduce((s, l) => s + (Number(l.kg) || 0) * (Number(lots[l.lotId]?.cost) || returnsPrice), 0);
  const downgradeRs = Math.max(0, Math.round(value - kg * returnsPrice));
  const energyRs = Math.round(Number(energy?.rs) || 0);
  return { kg, downgradeRs, energyRs, rs: downgradeRs + energyRs };
}

// null until there is a plan: nothing to compare yet.
export function heatImpact(state) {
  if (!state?.plan || !state?.heat) return null;
  const correction = correctionCost(state.plan, state.lots);
  const reject = rejectCost(state.heat, state.lots, state.gate?.energy);
  return { correction, reject, savedRs: Math.max(0, reject.rs - correction.rs) };
}

export const rupees = n => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

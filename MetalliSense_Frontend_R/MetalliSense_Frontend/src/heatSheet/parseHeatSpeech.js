// Round 2 · Voice heat sheet: turn one spoken sentence into heat-sheet fields.
// Handles digits, English/Tamil/Hindi number words, Tanglish digits
// ("moonu point naalu rendu" = 3.42), element and material names in all four
// ways operators say them, and yes/no/ask/why intents. Pure function, no I/O.
import { parseSpokenNumber } from '../services/spokenNumbers';

const TANGLISH = {
  poojyam: 0, zero: 0, onnu: 1, onru: 1, ondru: 1, rendu: 2, irandu: 2, moonu: 3, munu: 3, moondru: 3,
  naalu: 4, nalu: 4, naangu: 4, anju: 5, ainthu: 5, aaru: 6, ezhu: 7, elu: 7, ettu: 8, onbathu: 9, ombathu: 9,
  pathu: 10, nooru: 100, aayiram: 1000,
  // "half tonne" = 500 kg
  half: 0.5, arai: 0.5, அரை: 0.5, aadha: 0.5, आधा: 0.5,
};
const POINT = new Set(['point', 'பாயிண்ட்', 'பாயின்ட்', 'புள்ளி', 'दशमलव', 'पॉइंट', 'प्वाइंट', 'पॉईंट', 'dashamlav']);

const ELEMENTS = {
  C: ['carbon', 'கார்பன்', 'कार्बन', 'karban', 'c'],
  Si: ['silicon', 'சிலிக்கான்', 'சிலிகான்', 'सिलिकॉन', 'सिलिकन', 'silikon', 'si'],
  Mn: ['manganese', 'மாங்கனீஸ்', 'மாங்கனீசு', 'मैंगनीज़', 'मैंगनीज', 'manganis', 'mn'],
  P: ['phosphorus', 'phosphorous', 'பாஸ்பரஸ்', 'फॉस्फोरस', 'फास्फोरस', 'fosforas', 'p'],
  S: ['sulphur', 'sulfur', 'சல்பர்', 'கந்தகம்', 'सल्फर', 'salfar', 's'],
};
const MATERIALS = {
  PIG_IRON: [['pig', 'iron'], ['pig'], ['பிக்', 'அயர்ன்'], ['பிக்'], ['पिग', 'आयरन'], ['पिग']],
  STEEL_SCRAP: [['steel', 'scrap'], ['ஸ்டீல்', 'ஸ்க்ராப்'], ['ஸ்டீல்'], ['स्टील', 'स्क्रैप'], ['स्टील'], ['scrap'], ['ஸ்க்ராப்'], ['स्क्रैप']],
  CI_SCRAP: [['cast', 'iron', 'scrap'], ['ci', 'scrap']],
  RETURNS: [['returns'], ['return'], ['ரிட்டர்ன்ஸ்'], ['ரிட்டர்ன்'], ['रिटर्न्स'], ['रिटर्न']],
  DRI: [['dri'], ['sponge', 'iron'], ['ஸ்பான்ஜ்', 'அயர்ன்'], ['स्पंज', 'आयरन']],
};
const GRADES = [
  ['SG-IRON', [['sg'], ['s', 'g'], ['ductile'], ['எஸ்ஜி'], ['எஸ்', 'ஜி'], ['एसजी'], ['एस', 'जी']]],
  ['GREY-IRON', [['grey', 'iron'], ['gray', 'iron'], ['கிரே', 'அயர்ன்'], ['ग्रे', 'आयरन']]],
  ['LOW-CARBON-STEEL', [['low', 'carbon']]],
  ['MEDIUM-CARBON-STEEL', [['medium', 'carbon']]],
  ['HIGH-CARBON-STEEL', [['high', 'carbon']]],
];
const HEAT = new Set(['heat', 'ஹீட்', 'हीट', 'heet']);
const TONNE = new Set(['tonne', 'tonnes', 'ton', 'tons', 'டன்', 'टन']);
const YES = new Set(['aama', 'aamaa', 'ama', 'ஆமா', 'ஆம்', 'ஆமாம்', 'sari', 'சரி', 'haan', 'han', 'हाँ', 'हां', 'yes', 'ok', 'okay']);
const NO = new Set(['illa', 'illai', 'இல்லை', 'இல்ல', 'nahi', 'nahin', 'नहीं', 'नही', 'no', 'cancel', 'வேண்டாம்', 'वेंडा']);
const ASK_PHRASES = [['enna', 'add'], ['என்ன', 'ஆட்'], ['என்ன', 'சேர்க்க'], ['kya', 'add'], ['क्या', 'ऐड'], ['क्या', 'डालना'], ['what', 'should', 'i', 'add'], ['what', 'to', 'add'], ['correction'], ['additions'], ['tap', 'pannalama'], ['டேப்', 'பண்ணலாமா']];
const WHY = new Set(['why', 'yen', 'yaen', 'ஏன்', 'யேன்', 'kyun', 'kyon', 'क्यों']);
// "add" plus any question word also asks for the correction ("what do I need to add?").
const ADD = new Set(['add', 'ஆட்', 'ऐड', 'ऍड', 'डालना', 'डालें', 'சேர்க்க', 'சேர்க்கணும்']);
const QUESTION = new Set(['what', 'which', 'how', 'enna', 'என்ன', 'evvalavu', 'எவ்வளவு', 'kya', 'क्या', 'kitna', 'कितना']);
// A reading outside these limits (%) is a mishearing for every grade this app knows
// (e.g. "carbon 34.2" for 3.42): it is not stored, and Kural asks for it again.
export const PLAUSIBLE = { C: [0, 6], Si: [0, 6], Mn: [0, 3], P: [0, 0.5], S: [0, 0.5] };

const isDigitWord = w => /^\d+(\.\d+)?$/.test(w);
const wordValue = w => {
  if (isDigitWord(w)) return Number(w);
  if (w in TANGLISH) return TANGLISH[w];
  const v = parseSpokenNumber(w);
  return v == null ? null : v;
};

export function tokenize(text) {
  return String(text ?? '')
    .normalize('NFKC').toLowerCase()
    .replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966))
    .replace(/[௦-௯]/g, d => String(d.charCodeAt(0) - 0xbe6))
    .replace(/(\d),(\d{3})/g, '$1$2')
    .replace(/(\d)\s*(kg|kilo|kilos)\b/g, '$1 kg')
    .replace(/\bh[- ]?(\d{3,5})\b/g, 'heat $1')
    .replace(/[^\p{L}\p{M}\p{N}.\s-]/gu, ' ')
    .replace(/(^|[^\d])\.(\d)/g, '$10.$2')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .split(/[\s-]+/).filter(Boolean);
}

// Collapse runs of number words into single numeric tokens: "moonu point naalu rendu" -> 3.42
export function collapseNumbers(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length;) {
    if (wordValue(tokens[i]) == null && !(POINT.has(tokens[i]) && i + 1 < tokens.length && wordValue(tokens[i + 1]) != null)) {
      out.push(tokens[i]); i++; continue;
    }
    const intWords = [];
    while (i < tokens.length && wordValue(tokens[i]) != null && !POINT.has(tokens[i])) {
      if (isDigitWord(tokens[i]) && intWords.length) break;
      intWords.push(tokens[i]); i++;
      if (isDigitWord(intWords[0])) break;
    }
    let value = intWords.length === 1 ? wordValue(intWords[0]) : intWords.length ? combine(intWords) : 0;
    if (i < tokens.length && POINT.has(tokens[i])) {
      i++;
      let decimals = '';
      while (i < tokens.length) {
        const token = tokens[i];
        const part = wordValue(token);
        if (part == null || !Number.isInteger(part)) break;
        if (/^\d+$/.test(token)) {
          decimals += token;
          i++;
          continue;
        }
        if (part >= 100) break;
        i++;
        const unit = wordValue(tokens[i] ?? '');
        if (part >= 20 && part % 10 === 0 && unit > 0 && unit < 10 && Number.isInteger(unit)) {
          decimals += String(part + unit);
          i++;
        } else {
          decimals += String(part);
        }
      }
      if (!decimals) {
        out.push('incomplete-decimal');
        continue;
      }
      value = Number(`${Math.trunc(value)}.${decimals}`);
    }
    out.push(String(value));
  }
  return out;
}
function combine(words) {
  const vals = words.map(wordValue);
  if (vals.every(v => v < 10)) return Number(vals.join(''));
  // Pairs, as heat numbers are said: "ten fifty one" = 1051.
  if (!vals.some(v => v >= 100) && vals.filter(v => v >= 10).length > 1) {
    const groups = [];
    for (const v of vals) { if (v >= 10 || !groups.length) groups.push(v); else groups[groups.length - 1] += v; }
    return Number(groups.map((g, i) => (i ? String(g).padStart(2, '0') : String(g))).join(''));
  }
  let total = 0, group = 0;
  for (const v of vals) {
    if (v === 100) group = (group || 1) * 100;
    else if (v === 1000) { total += (group || 1) * 1000; group = 0; }
    else group += v;
  }
  return total + group;
}

const matchAt = (tokens, i, seq) => seq.every((w, k) => tokens[i + k] === w);
const fieldStarts = new Set([
  ...HEAT,
  ...Object.values(ELEMENTS).flat(),
  ...Object.values(MATERIALS).flatMap(aliases => aliases.map(alias => alias[0])),
]);
const nextNumber = (tokens, from, maxGap = 3) => {
  for (let j = from; j < Math.min(tokens.length, from + maxGap + 1); j++) {
    if (fieldStarts.has(tokens[j]) || tokens[j] === 'incomplete-decimal') break;
    if (isDigitWord(tokens[j])) return { value: Number(tokens[j]), at: j };
  }
  return null;
};

export function parseHeatSpeech(text) {
  const tokens = collapseNumbers(tokenize(text));
  const result = { text: String(text ?? ''), heatId: null, grade: null, charge: {}, composition: {}, rejected: {}, intent: null };
  const has = set => tokens.some(t => set.has(t));

  for (let i = 0; i < tokens.length; i++) {
    if (HEAT.has(tokens[i])) {
      const n = nextNumber(tokens, i + 1, 1);
      if (n && n.value >= 100) result.heatId = `H-${Math.trunc(n.value)}`;
    }
    for (const [grade, seqs] of GRADES) if (!result.grade && seqs.some(s => matchAt(tokens, i, s))) result.grade = grade;
    for (const [el, names] of Object.entries(ELEMENTS)) {
      if (names.includes(tokens[i])) {
        // Symbols ("c", "si") need the number right after them; names allow "carbon is 3.42".
        const n = nextNumber(tokens, i + 1, tokens[i].length <= 2 ? 0 : 2);
        if (!n) continue;
        const [lo, hi] = PLAUSIBLE[el];
        if (n.value >= lo && n.value <= hi) result.composition[el] = n.value;
        else result.rejected[el] = n.value;
      }
    }
    for (const [mat, seqs] of Object.entries(MATERIALS)) {
      const seq = seqs.find(s => matchAt(tokens, i, s));
      if (!seq || result.charge[mat] != null) continue;
      if (mat === 'STEEL_SCRAP' && seq[0] === 'scrap' && (tokens[i - 1] === 'steel' || tokens[i - 1] === 'iron')) continue;
      const n = nextNumber(tokens, i + seq.length, 2);
      if (!n) continue;
      const unitTonne = TONNE.has(tokens[n.at + 1]);
      result.charge[mat] = unitTonne ? n.value * 1000 : n.value;
      i += seq.length - 1;
      break;
    }
  }

  const hasData = Object.keys(result.composition).length || Object.keys(result.rejected).length || Object.keys(result.charge).length || result.heatId;
  const asks = ASK_PHRASES.some(seq => tokens.some((_, i) => matchAt(tokens, i, seq))) || (has(ADD) && has(QUESTION));
  const reading = Object.keys(result.composition).length || Object.keys(result.rejected).length;
  if (has(NO) && reading) result.intent = 'correction';
  else if (has(NO) && !hasData) result.intent = 'no';
  else if (has(WHY) && !hasData) result.intent = 'why';
  else if (asks && !hasData) result.intent = 'ask';
  else if (reading) result.intent = 'chemistry';
  else if (Object.keys(result.charge).length || result.heatId || result.grade) result.intent = 'charge';
  else if (has(YES)) result.intent = 'yes';
  else if (asks) result.intent = 'ask';
  return result;
}

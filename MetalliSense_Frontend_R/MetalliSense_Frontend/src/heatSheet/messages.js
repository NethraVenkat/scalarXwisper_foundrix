// Round 2 · What Kural says at each step, in Tamil, Hindi and English.
// Technical words (GO, FeSi, UTS) stay in English, as operators say them.
const EL = {
  en: { C: 'carbon', Si: 'silicon', Mn: 'manganese', P: 'phosphorus', S: 'sulphur' },
  ta: { C: 'கார்பன்', Si: 'சிலிக்கான்', Mn: 'மாங்கனீஸ்', P: 'பாஸ்பரஸ்', S: 'சல்பர்' },
  hi: { C: 'कार्बन', Si: 'सिलिकॉन', Mn: 'मैंगनीज़', P: 'फॉस्फोरस', S: 'सल्फर' },
};
export const elementName = (el, lang = 'en') => (EL[lang] || EL.en)[el] || el;
const MAT = {
  en: { PIG_IRON: 'pig iron', STEEL_SCRAP: 'steel scrap', CI_SCRAP: 'cast iron scrap', RETURNS: 'returns', DRI: 'DRI' },
  ta: { PIG_IRON: 'பிக் அயர்ன்', STEEL_SCRAP: 'ஸ்டீல் ஸ்க்ராப்', CI_SCRAP: 'காஸ்ட் அயர்ன் ஸ்க்ராப்', RETURNS: 'ரிட்டர்ன்ஸ்', DRI: 'DRI' },
  hi: { PIG_IRON: 'पिग आयरन', STEEL_SCRAP: 'स्टील स्क्रैप', CI_SCRAP: 'कास्ट आयरन स्क्रैप', RETURNS: 'रिटर्न्स', DRI: 'DRI' },
};
export const materialName = (m, lang = 'en') => (MAT[lang] || MAT.en)[m] || m;
const list = (items, lang) => items.join(lang === 'en' ? ', ' : ', ');

const T = {
  welcome: {
    en: 'Hold the mic and say the heat. For example: heat 1051, SG iron, pig iron 400, returns 500, steel scrap 100.',
    ta: 'மைக்கை அழுத்தி ஹீட் சொல்லுங்க. உதாரணம்: ஹீட் 1051, எஸ்ஜி அயர்ன், பிக் அயர்ன் 400, ரிட்டர்ன்ஸ் 500, ஸ்டீல் ஸ்க்ராப் 100.',
    hi: 'माइक दबाकर हीट बोलिए। जैसे: हीट 1051, एसजी आयरन, पिग आयरन 400, रिटर्न्स 500, स्टील स्क्रैप 100।',
  },
  needHeat: { en: 'Which heat? Say heat and the number.', ta: 'எந்த ஹீட்? ஹீட் நம்பர் சொல்லுங்க.', hi: 'कौन सी हीट? हीट नंबर बोलिए।' },
  notHeard: { en: "I didn't catch that. Please say it again.", ta: 'சரியா கேக்கல. மறுபடி சொல்லுங்க.', hi: 'समझ नहीं आया। फिर से बोलिए।' },
  go: {
    en: h => `Heat ${h}: all pre-melt checks passed. GO. Melting started. Now say the spectrometer reading.`,
    ta: h => `ஹீட் ${h}: எல்லா செக்கும் சரி. GO. உருக்க ஆரம்பிச்சாச்சு. இப்போ ஸ்பெக்ட்ரோமீட்டர் ரீடிங் சொல்லுங்க.`,
    hi: h => `हीट ${h}: सभी जांच ठीक हैं। GO. मेल्टिंग शुरू। अब स्पेक्ट्रोमीटर रीडिंग बोलिए।`,
  },
  warn: {
    en: (h, w) => `Heat ${h}: warning. ${w}. Say yes to start melting anyway, or no to stop.`,
    ta: (h, w) => `ஹீட் ${h}: எச்சரிக்கை. ${w}. இருந்தாலும் உருக்கணும்னா ஆமா சொல்லுங்க, வேண்டாம்னா இல்லை.`,
    hi: (h, w) => `हीट ${h}: चेतावनी। ${w}। फिर भी शुरू करना है तो हाँ, वरना नहीं बोलिए।`,
  },
  hold: {
    en: (h, b) => `Heat ${h} is on HOLD. ${b}. Voice cannot start this furnace. Change the charge or ask the unit controller.`,
    ta: (h, b) => `ஹீட் ${h} HOLD. ${b}. குரல் மூலம் இந்த ஃபர்னஸை ஆரம்பிக்க முடியாது. சார்ஜை மாத்துங்க அல்லது யூனிட் கண்ட்ரோலரிடம் கேளுங்க.`,
    hi: (h, b) => `हीट ${h} HOLD पर है। ${b}। आवाज़ से यह फर्नेस शुरू नहीं होगी। चार्ज बदलिए या यूनिट कंट्रोलर से पूछिए।`,
  },
  stopped: { en: 'Stopped. Nothing was started.', ta: 'நிறுத்தியாச்சு. எதுவும் ஆரம்பிக்கல.', hi: 'रोक दिया। कुछ शुरू नहीं हुआ।' },
  needElements: {
    en: m => `I still need ${m}. Please say ${m.includes(',') ? 'them' : 'it'}.`,
    ta: m => `இன்னும் ${m} வேணும். சொல்லுங்க.`,
    hi: m => `अभी ${m} चाहिए। बोलिए।`,
  },
  chemistryOk: {
    en: (sev, heard) => `${heard}. Deviation ${sev}. Chemistry is within grade. Say: what should I add, to check the tap.`,
    ta: (sev, heard) => `${heard}. விலகல் ${sev}. கெமிஸ்ட்ரி கிரேடுக்குள்ள இருக்கு. டேப் செக் பண்ண என்ன ஆட் பண்ணணும்னு கேளுங்க.`,
    hi: (sev, heard) => `${heard}। विचलन ${sev}। केमिस्ट्री ग्रेड में है। टैप जांचने के लिए पूछिए: क्या ऐड करना है।`,
  },
  chemistryOff: {
    en: (sev, low, high, heard) => `${heard}. Deviation ${sev}. ${[low && `${low} is low`, high && `${high} is high`].filter(Boolean).join(', ')}. Say: what should I add.`,
    ta: (sev, low, high, heard) => `${heard}. விலகல் ${sev}. ${[low && `${low} குறைவா இருக்கு`, high && `${high} அதிகமா இருக்கு`].filter(Boolean).join(', ')}. என்ன ஆட் பண்ணணும்னு கேளுங்க.`,
    hi: (sev, low, high, heard) => `${heard}। विचलन ${sev}। ${[low && `${low} कम है`, high && `${high} ज़्यादा है`].filter(Boolean).join(', ')}। पूछिए: क्या ऐड करना है।`,
  },
  heardReading: { en: list => `Reading saved: ${list}`, ta: list => `ரீடிங் சேவ் ஆச்சு: ${list}`, hi: list => `रीडिंग सेव हो गई: ${list}` },
  implausible: {
    en: (items, el) => `${items} cannot be right. Please say ${el} again.`,
    ta: (items, el) => `${items} சரியா இருக்க முடியாது. ${el} மறுபடி சொல்லுங்க.`,
    hi: (items, el) => `${items} सही नहीं हो सकता। ${el} फिर से बोलिए।`,
  },
  advice: {
    en: (strategy, adds, uts, el, q) => `${strategy} plan: ${adds || 'no additions needed'}. Then predicted UTS ${uts} MPa, elongation ${el} percent, ${q}. Shall I approve the tap? Say yes or no.`,
    ta: (strategy, adds, uts, el, q) => `${strategy} பிளான்: ${adds || 'எதுவும் சேர்க்க வேண்டாம்'}. அதுக்கப்புறம் UTS ${uts} MPa, எலாங்கேஷன் ${el} சதவீதம், ${q}. டேப் அப்ரூவ் பண்ணலாமா? ஆமா அல்லது இல்லை சொல்லுங்க.`,
    hi: (strategy, adds, uts, el, q) => `${strategy} प्लान: ${adds || 'कुछ ऐड करने की ज़रूरत नहीं'}। फिर अनुमानित UTS ${uts} MPa, इलॉन्गेशन ${el} प्रतिशत, ${q}। टैप अप्रूव करूँ? हाँ या नहीं बोलिए।`,
  },
  adviceFail: {
    en: (strategy, adds, uts, el) => `${strategy} plan: ${adds || 'no additions'}. Even then, predicted UTS ${uts} MPa and elongation ${el} percent are outside grade. Voice cannot approve this tap. Adjust the melt and say a new reading.`,
    ta: (strategy, adds, uts, el) => `${strategy} பிளான்: ${adds || 'எதுவும் சேர்க்க வேண்டாம்'}. அப்படியும் UTS ${uts} MPa, எலாங்கேஷன் ${el} சதவீதம் கிரேடுக்கு வெளியே. குரல் மூலம் இந்த டேப்பை அப்ரூவ் பண்ண முடியாது. மெல்ட்டை சரி பண்ணி புது ரீடிங் சொல்லுங்க.`,
    hi: (strategy, adds, uts, el) => `${strategy} प्लान: ${adds || 'कुछ ऐड नहीं'}। फिर भी अनुमानित UTS ${uts} MPa और इलॉन्गेशन ${el} प्रतिशत ग्रेड से बाहर है। आवाज़ से यह टैप अप्रूव नहीं होगा। मेल्ट ठीक करके नई रीडिंग बोलिए।`,
  },
  adviceOut: {
    en: (strategy, adds, els) => `${strategy} plan: ${adds || 'no additions'}. Even after that, ${els} stays outside grade. Voice cannot approve this tap. Make the additions, take a fresh sample and say the new reading.`,
    ta: (strategy, adds, els) => `${strategy} பிளான்: ${adds || 'எதுவும் சேர்க்க வேண்டாம்'}. அதுக்கப்புறமும் ${els} கிரேடுக்கு வெளியே இருக்கும். குரல் மூலம் இந்த டேப்பை அப்ரூவ் பண்ண முடியாது. சேர்த்துட்டு புது சாம்பிள் எடுத்து ரீடிங் சொல்லுங்க.`,
    hi: (strategy, adds, els) => `${strategy} प्लान: ${adds || 'कुछ ऐड नहीं'}। उसके बाद भी ${els} ग्रेड से बाहर रहेगा। आवाज़ से यह टैप अप्रूव नहीं होगा। ऐड करके नया सैंपल लीजिए और नई रीडिंग बोलिए।`,
  },
  highNote: {
    en: els => `${els} is above the grade and additions cannot lower it: dilute with steel scrap or returns.`,
    ta: els => `${els} கிரேடை விட அதிகம், சேர்ப்பதால குறையாது: ஸ்டீல் ஸ்க்ராப் அல்லது ரிட்டர்ன்ஸ் போட்டு டைல்யூட் பண்ணுங்க.`,
    hi: els => `${els} ग्रेड से ज़्यादा है और ऐड करने से कम नहीं होगा: स्टील स्क्रैप या रिटर्न्स से डाइल्यूट कीजिए।`,
  },
  savedLine: {
    en: rs => `About ${rs} rupees saved compared with rejecting this heat.`,
    ta: rs => `இந்த ஹீட்டை ரிஜெக்ட் பண்றதை விட சுமார் ${rs} ரூபாய் மிச்சம்.`,
    hi: rs => `इस हीट को रिजेक्ट करने के मुकाबले लगभग ${rs} रुपये बचे।`,
  },
  askFirst: { en: 'First ask: what should I add. Then I can approve the tap.', ta: 'முதல்ல என்ன ஆட் பண்ணணும்னு கேளுங்க. அப்புறம் டேப் அப்ரூவ் பண்ணலாம்.', hi: 'पहले पूछिए: क्या ऐड करना है। फिर टैप अप्रूव होगा।' },
  needReading: { en: 'Melting has started. Say the spectrometer reading first.', ta: 'உருக்க ஆரம்பிச்சாச்சு. முதல்ல ஸ்பெக்ட்ரோமீட்டர் ரீடிங் சொல்லுங்க.', hi: 'मेल्टिंग शुरू है। पहले स्पेक्ट्रोमीटर रीडिंग बोलिए।' },
  notInCharge: {
    en: m => `${m} is not in this heat's charge, so it was not changed.`,
    ta: m => `${m} இந்த ஹீட் சார்ஜ்ல இல்லை, அதனால மாத்தல.`,
    hi: m => `${m} इस हीट के चार्ज में नहीं है, इसलिए नहीं बदला।`,
  },
  why: {
    en: (score, sev, state, plan) => `The anomaly model scores this reading ${score}, ${sev}. ${state}. ${plan} These are model estimates: take a fresh sample after additions.`,
    ta: (score, sev, state, plan) => `அனாமலி மாடல் இந்த ரீடிங்குக்கு ${score}, ${sev} ஸ்கோர் குடுக்குது. ${state}. ${plan} இது மாடல் கணிப்பு: சேர்த்த பிறகு புது சாம்பிள் எடுங்க.`,
    hi: (score, sev, state, plan) => `एनॉमली मॉडल इस रीडिंग को ${score}, ${sev} स्कोर देता है। ${state}। ${plan} ये मॉडल के अनुमान हैं: ऐड करने के बाद नया सैंपल लीजिए।`,
  },
  whyPlan: { en: adds => `Balanced plan: ${adds}.`, ta: adds => `பேலன்ஸ்ட் பிளான்: ${adds}.`, hi: adds => `बैलेंस्ड प्लान: ${adds}।` },
  whyNoAdds: { en: 'The plan needs no additions.', ta: 'பிளான்படி எதுவும் சேர்க்க வேண்டாம்.', hi: 'प्लान में कुछ ऐड करने की ज़रूरत नहीं।' },
  whyAskPlan: { en: 'Ask what to add to get the plan.', ta: 'பிளான் தெரிய என்ன ஆட் பண்ணணும்னு கேளுங்க.', hi: 'प्लान के लिए पूछिए: क्या ऐड करना है।' },
  whyInRange: { en: 'Every measured element is inside the grade range', ta: 'எல்லா எலிமென்ட்டும் கிரேடு ரேஞ்சுக்குள்ள இருக்கு', hi: 'हर मापा गया एलिमेंट ग्रेड रेंज के अंदर है' },
  whyOut: {
    en: (el, v, dir, lim) => `${el} is ${v} percent, ${dir === 'low' ? 'below the minimum' : 'above the maximum'} of ${lim}`,
    ta: (el, v, dir, lim) => `${el} ${v} சதவீதம், ${dir === 'low' ? `குறைந்தபட்சம் ${lim}-ஐ விட குறைவு` : `அதிகபட்சம் ${lim}-ஐ விட அதிகம்`}`,
    hi: (el, v, dir, lim) => `${el} ${v} प्रतिशत है, ${dir === 'low' ? `न्यूनतम ${lim} से कम` : `अधिकतम ${lim} से ज़्यादा`}`,
  },
  whyNeedsReading: { en: 'Say a spectrometer reading first, then ask why.', ta: 'முதல்ல ஸ்பெக்ட்ரோமீட்டர் ரீடிங் சொல்லுங்க, அப்புறம் ஏன்னு கேளுங்க.', hi: 'पहले स्पेक्ट्रोमीटर रीडिंग बोलिए, फिर पूछिए क्यों।' },
  addLine: { en: (kg, alloy) => `add ${kg} kilo ${alloy}`, ta: (kg, alloy) => `${alloy} ${kg} கிலோ சேருங்க`, hi: (kg, alloy) => `${kg} किलो ${alloy} डालिए` },
  tapped: {
    en: h => `Heat ${h} approved for tap and saved. The heat report is ready to send on WhatsApp.`,
    ta: h => `ஹீட் ${h} டேப் அப்ரூவ் ஆச்சு, சேவ் ஆச்சு. ஹீட் ரிப்போர்ட் வாட்ஸ்அப்ல அனுப்ப ரெடி.`,
    hi: h => `हीट ${h} टैप के लिए अप्रूव और सेव हो गई। हीट रिपोर्ट व्हाट्सऐप पर भेजने के लिए तैयार है।`,
  },
  tapHeld: { en: 'Tap not approved. Say a new reading when ready.', ta: 'டேப் அப்ரூவ் பண்ணல. புது ரீடிங் ரெடியானதும் சொல்லுங்க.', hi: 'टैप अप्रूव नहीं हुआ। नई रीडिंग तैयार हो तो बोलिए।' },
  serviceDown: { en: s => `The ${s} service is not answering. Check that docker compose is running.`, ta: s => `${s} சர்வீஸ் பதில் சொல்லல. docker compose ஓடுதான்னு பாருங்க.`, hi: s => `${s} सर्विस जवाब नहीं दे रही। देखिए docker compose चल रहा है।` },
  error: { en: m => `Could not complete that: ${m}`, ta: m => `முடிக்க முடியல: ${m}`, hi: m => `पूरा नहीं हो सका: ${m}` },
  done: { en: 'This heat is finished. Press New demo heat to start again.', ta: 'இந்த ஹீட் முடிஞ்சது. மறுபடி ஆரம்பிக்க New demo heat அழுத்துங்க.', hi: 'यह हीट पूरी हो गई। फिर से शुरू करने के लिए New demo heat दबाइए।' },
};
const QUALITY = { en: { PASS: 'within grade', FAIL: 'outside grade' }, ta: { PASS: 'கிரேடுக்குள்ள', FAIL: 'கிரேடுக்கு வெளியே' }, hi: { PASS: 'ग्रेड के अंदर', FAIL: 'ग्रेड से बाहर' } };
const STRATEGY = { en: s => s, ta: s => ({ conservative: 'கன்சர்வேட்டிவ்', balanced: 'பேலன்ஸ்ட்', aggressive: 'அக்ரசிவ்' }[s] || s), hi: s => ({ conservative: 'कंज़र्वेटिव', balanced: 'बैलेंस्ड', aggressive: 'एग्रेसिव' }[s] || s) };

export function say(key, lang = 'en', ...args) {
  const entry = T[key]; const v = entry?.[lang] ?? entry?.en;
  return typeof v === 'function' ? v(...args) : v;
}
export const quality = (q, lang = 'en') => (QUALITY[lang] || QUALITY.en)[q] || q;
export const strategyName = (s, lang = 'en') => (STRATEGY[lang] || STRATEGY.en)(String(s || 'balanced').toLowerCase());
export const joinList = list;

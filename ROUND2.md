# Round 2: what we built during the hackathon (27–30 Nov 2026)

**Starting point:** our own Round 1 project, MetalliSense (commit `12eb2cf`, history kept in this repo).
**This round:** turned it into a voice-first prototype with one core flow, the voice heat sheet.

## New files (our own code, written this round)

| Lines | File | Purpose |
|---:|---|---|
| 82 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/services/handsFree.js` | Hands-free listening: finds each sentence by voice level and pauses; pauses while Kural speaks |
| 99 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/services/browserWhisper.js` | Whisper speech-to-text inside the browser (WebGPU or WebAssembly) when no Wispr key is set |
| 39 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/heatCost.js` | ₹ impact: correction cost vs a rejected heat, from lot prices and the energy model |
| 45 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/shiftLog.js` | Owner's shift summary: today's heats and rupees saved, one WhatsApp message |
| 231 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/pages/VoiceHeatSheet.jsx` | Main screen: hands-free voice heat sheet, live transcript, conversation, sample heat |
| 191 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/heatFlow.js` | Four spoken turns over the existing model endpoints, with safety rules |
| 170 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/parseHeatSpeech.js` | Tamil / Tanglish / Hindi / English speech to heat-sheet fields |
| 229 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/HeatSheetPanels.jsx` | Step tracker, conversation, gate strip, charge bars, chemistry gauges, plan and tap panels |
| 49 | `MetalliSense_Frontend_R/MetalliSense_Frontend/tests/round2-heat-sheet-ui.test.jsx` | 6 tests: every panel renders a real heat |
| 188 | `MetalliSense_Frontend_R/MetalliSense_Frontend/tests/round2-heat-sheet.test.js` | 23 tests: parser, flow, safety, report, WAV recording, reply voices |
| 105 | `MetalliSense_Agent_R/MetalliSense_Agent/app/copilot/local_explainer.py` | "Why?" answers from model outputs (no LLM) |
| 99 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/services/browserSpeech.js` | 16 kHz WAV recording, Wispr call via Agent, on-device voice |
| 96 | `MetalliSense_Agent_R/MetalliSense_Agent/app/copilot/local_stt.py` | Offline speech-to-text (open Whisper model in the container) when no Wispr key is set |
| 125 | `MetalliSense_Agent_R/MetalliSense_Agent/app/copilot/wispr_client.py` | Wispr Flow speech-to-text client (step context, one retry) |
| 122 | `MetalliSense_Agent_R/MetalliSense_Agent/tests/test_round2_wispr_and_explainer.py` | 10 tests: key not set, request shape, no key leaks, 16 kHz only, retry, short taps, offline model |
| 124 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/messages.js` | Kural's replies in Tamil, Hindi and English |
| 40 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/heatReport.js` | WhatsApp report and Excel-ready heat sheet |
| 8 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/sampleHeat.js` | Sample heat in four languages |
| 28 + 49 | `docker-compose.yml`, four `Dockerfile`s, `nginx.conf` | One-command start |

**Total: about 2,500 new lines**, plus edits to existing files (below).

## Changed files

- **Agent:**
  - `main.py`: Gnani endpoints removed and server text-to-speech removed; transcribe now goes to Wispr
  - `voice_service.py`: Wispr only
  - `copilot/__init__.py`: local explainer
  - `requirements.txt`: Groq, gTTS, Anthropic and Google GenAI removed
  - `check_keys.py`: Wispr only
- **Frontend:**
  - `App.jsx`: the Round 2 Compose build opens on the Voice Heat Sheet.
  - `Sidebar.jsx`: Round 2 focus mode keeps the Voice Heat Sheet first and the rest under Full app.
  - `useSpeak.js`, `ReadAloud.jsx`: built-in voice
  - Firebase removed
- **Backend:** `emailService.js`, where email alerts are off unless `EMAIL_ALERTS_ENABLED=true`

## Voice safety rules (heatFlow.js)

- A HOLD heat is never started by voice; a WARN heat needs a spoken yes.
- A reading outside physical limits (e.g. "carbon 34.2" for 3.42) is not stored; Kural asks for it again.
- Every stored reading is read back aloud, so a misheard number is caught at once.
- The tap is approved only after the operator has heard the plan, and never when the chemistry stays outside grade after the additions, or the mechanical model predicts the grade will fail.
- Charge materials the heat has no lot for are reported, not silently dropped.
- "Why?" is answered from the analysis already on screen, in the operator's language, with no network call.
- Tamil or Hindi text is never read with an English voice; if the computer has no voice for the language, the screen says so and the reply is shown as text.

## Removed

- Gnani (Prisma STT, Timbre TTS, Evon) and its wake-word code
- Groq, Gemini and Claude explainers
- ElevenLabs and gTTS
- Firebase
- Round 1 audio research tools and tests that needed private recordings

## Verified (27 Nov 2026)

- **Agent:** 191 tests pass.
- **Frontend:**
  - The 29 Round 2 tests pass (flow and UI).
  - The full suite has 2,615 passing. The remaining failures need a real Chromium browser or a live backend, and are the same set before and after the Round 2 changes.
  - The production build succeeds.
- **End to end with no keys:** AI, Agent and backend running for real, with the four spoken turns sent as the sample heat in Tamil, Tanglish, Hindi and English. Every run ended with the heat tapped and the report built (3 runs per language). Misheard readings, high silicon and low carbon were also run against the real models: Kural asked again or refused the tap, as the safety rules say.
- **Agent with no keys:**
  - health is OK
  - local Whisper is available after the initial model download when enabled
  - "Why?" answers from local models

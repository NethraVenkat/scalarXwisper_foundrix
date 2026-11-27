# Round 2: what we built during the hackathon (27–30 Nov 2026)

**Starting point:** our own Round 1 project, MetalliSense (commit `12eb2cf`, history kept in this repo).
**This round:** turned it into a voice-first prototype with one core flow, the voice heat sheet.

## New files (our own code, written this round)

| Lines | File | Purpose |
|---:|---|---|
| 247 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/pages/VoiceHeatSheet.jsx` | Main screen: hold-to-talk, live heat card, sample heat, report |
| 155 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/heatFlow.js` | Four spoken turns over the existing model endpoints, with safety rules |
| 150 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/parseHeatSpeech.js` | Tamil / Tanglish / Hindi / English speech to heat-sheet fields |
| 134 | `MetalliSense_Frontend_R/MetalliSense_Frontend/tests/round2-heat-sheet.test.js` | 16 tests: parser, flow, safety, report, WAV recording |
| 105 | `MetalliSense_Agent_R/MetalliSense_Agent/app/copilot/local_explainer.py` | "Why?" answers from model outputs (no LLM) |
| 98 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/services/browserSpeech.js` | 16 kHz WAV recording, Wispr call via Agent, on-device voice |
| 98 | `MetalliSense_Agent_R/MetalliSense_Agent/app/copilot/wispr_client.py` | Wispr Flow speech-to-text client |
| 90 | `MetalliSense_Agent_R/MetalliSense_Agent/tests/test_round2_wispr_and_explainer.py` | 6 tests: key not set, request shape, no key leaks, 16 kHz only |
| 76 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/messages.js` | Kural's replies in Tamil, Hindi and English |
| 40 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/heatReport.js` | WhatsApp report and Excel-ready heat sheet |
| 8 | `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/sampleHeat.js` | Sample heat in four languages |
| 28 + 49 | `docker-compose.yml`, four `Dockerfile`s, `nginx.conf` | One-command start |

**Total: about 1,280 new lines**, plus edits to existing files (below).

## Changed files

- **Agent:**
  - `main.py`: Gnani endpoints removed and server text-to-speech removed; transcribe now goes to Wispr
  - `voice_service.py`: Wispr only
  - `copilot/__init__.py`: local explainer
  - `requirements.txt`: Groq, gTTS, Anthropic and Google GenAI removed
  - `check_keys.py`: Wispr only
- **Frontend:**
  - `App.jsx`: voice heat sheet is the main route
  - `Sidebar.jsx`: focus mode with "Show full app"
  - `useSpeak.js`, `ReadAloud.jsx`: built-in voice
  - Firebase removed
- **Backend:** `emailService.js`, where email alerts are off unless `EMAIL_ALERTS_ENABLED=true`

## Removed

- Gnani (Prisma STT, Timbre TTS, Evon) and its wake-word code
- Groq, Gemini and Claude explainers
- ElevenLabs and gTTS
- Firebase
- Round 1 audio research tools and tests that needed private recordings

## Verified (27 Nov 2026)

- **Agent:** 189 tests pass.
- **Frontend:**
  - The 16 new tests pass.
  - The full suite has 2,602 passing. The 13 failures need a real Chromium browser or a live backend, and fail identically on the untouched Round 1 code.
  - The production build succeeds.
- **End to end with no keys:** AI, Agent and backend running for real, with the four spoken turns sent as the sample heat in Tamil, Tanglish, Hindi and English. Every run ended with the heat tapped and the report built.
- **Agent with no keys:**
  - health is OK
  - transcribe returns `key_not_set` without any network call
  - "Why?" answers from local models

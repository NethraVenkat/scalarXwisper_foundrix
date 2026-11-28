# Scalar IO · Kural voice heat sheet

**Say the heat. Kural checks it and answers out loud.**

A voice-first prototype for India's small foundries. The furnace operator speaks the heat sheet in Tamil, Tanglish, Hindi or English instead of writing it by hand. Five ML models check it, and Kural answers by voice. No typing, no forms.

- **Theme:** Livelihoods and small business
- **Users:** furnace operators and shift supervisors in MSME foundries, starting with the Coimbatore cluster
- **Round 2 build** of our Round 1 project, MetalliSense ([Round 1 README](docs/ROUND1_README.md))

> **No Wispr key?** The microphone still works: speech-to-text then runs on an open Whisper model (faster-whisper `small`) inside the agent container, downloaded once (about 0.5 GB) and then fully offline. You can also type a turn in the box under the conversation, or press **Play sample heat**.

## Run it: one command, no keys

```bash
git clone https://github.com/NethraVenkat/scalar-io.git
cd scalar-io
docker compose up --build
```

Open **http://localhost:5173**. The full MetalliSense app opens on the Dashboard; the new **Voice Heat Sheet** is in the sidebar (or go to http://localhost:5173/voice-heat-sheet).

- **No keys are needed to start.** All ML models are local files in this repo.
- **Speaking needs a Wispr Flow API key, the only outside API this app uses.** Create a file named `.env` next to `docker-compose.yml` containing `WISPR_API_KEY=your_key`. It is ignored by git; never commit it. Without a key, the screen shows "Wispr key not set".
- **No key or no microphone?** Press **Play sample heat**. It sends the same four spoken turns as text through the same flow, models and backend.
- The first build takes a few minutes.

## The one flow: a heat in four spoken turns

| Turn | The operator says | Model that runs | Kural answers |
|---|---|---|---|
| 1 Charge | "Heat 1051, SG iron. Pig iron 400, returns 500, steel scrap 100." | Pre-melt risk model + gate engine | "All pre-melt checks passed. GO. Melting started." |
| 2 Reading | "Carbon 3.42, silicon 2.1, manganese 0.35, phosphorus 0.04, sulphur 0.01." | Anomaly model | "Reading saved: carbon 3.42, silicon 2.1, manganese 0.35… Deviation HIGH. Chemistry is within grade." |
| 3 Correction | "Enna add pannanum?" (What should I add?) | Alloy model + RL strategy optimizer + mechanical-property models | "Balanced plan: add 1 kilo recarburiser, 3 kilo FeSi 75, 4 kilo FeMn. Predicted UTS about 490 MPa, within grade. Approve the tap?" |
| 4 Tap | "Aama." (Yes) | Tap approval + audit | Heat saved, WhatsApp heat report, Excel heat sheet |

The answers above are real outputs for the sample heat. Predicted UTS varies a little from run to run.

- **Safety:**
  - A HOLD heat can never be started by voice; a WARN heat needs a spoken "yes".
  - Every reading is read back aloud; an impossible value ("carbon 34.2") is not saved, and Kural asks again.
  - The tap needs a spoken "yes" after the plan, and voice never approves it when the chemistry stays outside grade or the predicted properties fail.
- **Corrections by voice:** "Illa, silicon rendu point naalu" ("No, silicon 2.4").
- **"Why?"** is explained from the models' own outputs and the grade ranges, in the operator's language, with no chat LLM.

## How it works

```
Browser                                    docker compose
  hold mic -> 16 kHz WAV (Web Audio) --->  agent    :8001  -> Wispr Flow API (speech-to-text, key stays here)
  built-in OS voice <- Kural's reply        agent    :8001  pre-melt risk, anomaly, alloy, RL, local explainer
  voice heat sheet (React)  ------------>  backend  :3000  heats, gate, stock, tap, audit
                                            ai       :8000  anomaly, alloy, mechanical models
                                            frontend :5173
```

| File | What it does |
|---|---|
| `MetalliSense_Agent_R/MetalliSense_Agent/app/copilot/wispr_client.py` | Wispr Flow REST client: 16 kHz WAV in, text out, foundry vocabulary, "key not set" |
| `MetalliSense_Agent_R/MetalliSense_Agent/app/copilot/local_explainer.py` | "Why?" from grade specs and model outputs, with no LLM |
| `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/parseHeatSpeech.js` | Spoken sentence to heat-sheet fields in four languages ("moonu point naalu rendu" = 3.42) |
| `MetalliSense_Frontend_R/MetalliSense_Frontend/src/heatSheet/heatFlow.js` | The four turns as a state machine over the existing endpoints |
| `MetalliSense_Frontend_R/MetalliSense_Frontend/src/services/browserSpeech.js` | Records 16 kHz WAV, sends it to Wispr through the Agent, speaks with on-device voices |
| `MetalliSense_Frontend_R/MetalliSense_Frontend/src/pages/VoiceHeatSheet.jsx` | The main screen |

- **Only one outside API: Wispr Flow.** Groq, Gemini, Claude, ElevenLabs, gTTS, Gnani, Firebase and email alerts were removed or switched off for this round.
- **Spoken replies:** the computer's built-in voices, preferring voices that run on the device.
- **The full app:** all 21 MetalliSense pages are still there, and the Voice Heat Sheet is added as one more page in the sidebar.

## What is new in Round 2

See [ROUND2.md](ROUND2.md). It lists every file written during the hackathon (27–30 Nov 2026), with line counts.

## Tests

```bash
# Agent: Wispr client, explainer and the existing suites
cd MetalliSense_Agent_R/MetalliSense_Agent && pip install -r requirements.txt pytest && python -m pytest -q
# Frontend: voice heat sheet parser, flow, report and recording
cd MetalliSense_Frontend_R/MetalliSense_Frontend && npm ci && npx vitest run --configLoader runner tests/round2-heat-sheet.test.js
```

## Honest limits

- **Wispr quality:** Tamil, Tanglish and Hindi quality on Wispr has not yet been measured on real foundry audio. Every value is shown on screen and read back before anything is saved.
- **Voice availability:** Tamil and Hindi replies use voices installed on the computer. Without one, the screen says so and the reply is shown as text. On Windows: Settings → Time & language → Speech → Add voices.
- **Synthetic data:** model outputs are estimates for decision support. Do not connect this prototype to a live furnace.

**Team:** Nethra Venkat and Manish Raghul S J, Sri Eshwar College of Engineering, Coimbatore.

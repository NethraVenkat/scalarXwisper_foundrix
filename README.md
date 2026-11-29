# Scalar IO · Kural voice heat sheet

**Say the heat. Kural checks it and answers out loud.**

A voice-first prototype for India's small foundries. The furnace operator speaks the heat sheet in Tamil, Tanglish, Hindi or English instead of writing it by hand. Five ML models check it, and Kural answers by voice. No typing, no forms.

- **Theme:** Livelihoods and small business
- **Users:** furnace operators and shift supervisors in MSME foundries, starting with the Coimbatore cluster
- **Round 2 build** of our Round 1 project, MetalliSense ([Round 1 README](docs/ROUND1_README.md))

## Round 2 submission

| Item | Where to find it |
|---|---|
| Source and startup | [Docker Compose](docker-compose.yml) and the setup instructions below |
| Pitch deck | [Kural_Round2_Pitch.pdf](docs/Kural_Round2_Pitch.pdf) |
| Live voice demo | [Recording sequence](#record-the-live-demo) |
| Build notes | [Round 2 changes and test notes](ROUND2.md) |

Before submitting, verify a fresh start without secret keys, complete one heat from microphone to report, and check that the public GitHub repo and the public or unlisted YouTube demo are accessible. The deployed link is optional.

## Run the Round 2 prototype

Install Docker with Compose, then run:

```bash
git clone https://github.com/NethraVenkat/scalar-io.git
cd scalar-io
docker compose up --build
```

Open [Kural Voice Heat Sheet](http://localhost:5173/voice-heat-sheet). The Compose build opens this page at the root and waits for the supporting services to pass their health checks. The first build needs an internet connection to fetch dependencies.

- **Live microphone.** Select your language and start the microphone. When supported and Wispr is inactive, the main mic uses browser recognition and shows interim words as you speak. The browser may use an online speech service. Allow microphone access.
- **Offline transcription.** Choose the configured speech engine. With no Wispr key, the Agent can use local Whisper after its initial model download. Wispr is optional and reads `WISPR_API_KEY` from the environment.
- **Model workflow.** Use **Play sample heat** to exercise the same workflow with preset text. For live voice evaluation, speak the steps below into the microphone instead.
- **Spoken replies.** Install a matching device voice for your selected language. The conversation also displays every reply.

## The one flow: a heat in four spoken turns

| Turn | The operator says | Model that runs | Kural answers |
|---|---|---|---|
| 1 Charge | "Heat 1051, SG iron. Pig iron 400, returns 500, steel scrap 100." | Pre-melt risk model + gate engine | "All pre-melt checks passed. GO. Melting started." |
| 2 Reading | "Carbon 3.42, silicon 2.1, manganese 0.35, phosphorus 0.04, sulphur 0.01." | Anomaly model | "Reading saved: carbon 3.42, silicon 2.1, manganese 0.35… Deviation HIGH. Chemistry is within grade." |
| 3 Correction | "Enna add pannanum?" (What should I add?) | Alloy model + RL strategy optimizer + mechanical-property models | "Balanced plan: add 1 kilo recarburiser, 3 kilo FeSi 75, 4 kilo FeMn. Predicted UTS about 490 MPa, within grade. Approve the tap?" |
| 4 Tap | "Kural, yes, tap it." | Tap approval + audit | Heat saved, WhatsApp heat report, Excel heat sheet |

The answers above illustrate the demo flow. The app displays the results returned by the running models.

- **Safety:**
  - A HOLD heat can never be started by voice; a WARN heat needs a spoken "yes".
  - Every reading is read back aloud; an impossible value ("carbon 34.2") is not saved, and Kural asks again.
  - The tap needs a spoken "yes" after the plan, and voice never approves it when the chemistry stays outside grade or the predicted properties fail.
- **Corrections by voice:** "Illa, silicon rendu point naalu" ("No, silicon 2.4").
- **"Why?"** is explained from the models' own outputs and the grade ranges, in the operator's language, with no chat LLM.

## Record the live demo

On Windows, run `powershell -File tools/check-round2.ps1` after Compose starts. It checks the Voice Heat Sheet, backend, model service, and Agent speech status. The live run below checks microphone permission, transcription, and the report.

Keep the video under three minutes. Start on the Voice Heat Sheet with a clean demo heat. Show the active microphone and live transcript. Speak the charge, dictate carbon as "three point forty-two", show the parsed 3.42 and readback, then ask for the correction. Say "Kural, yes, tap it" and open the report. If the gate returns WARN, say "Kural, yes" to acknowledge it before proceeding. If it returns HOLD, show that it blocks the start and reset the demo before recording the approved path.

## How it works

```
Browser                                    docker compose
  start mic -> browser recognition, or WAV -> agent :8001 -> local Whisper / optional Wispr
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

- **Speech dependencies.** Browser recognition may use the browser vendor's speech service. Local Whisper needs an initial model download. Wispr requires an optional key.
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

- **Wispr quality:** Tamil, Tanglish and Hindi quality on Wispr has not yet been measured on real foundry audio. Accepted chemistry is shown on screen and read back. Out-of-range values are flagged for a repeat.
- **Voice availability:** Tamil and Hindi replies use voices installed on the computer. Without one, the screen says so and the reply is shown as text. On Windows: Settings → Time & language → Speech → Add voices.
- **Reference data:** demo readings are generated from grade specifications; model outputs are estimates for decision support. Do not connect this prototype to a live furnace.

**Team:** Nethra Venkat and Manish Raghul S J, Sri Eshwar College of Engineering, Coimbatore.

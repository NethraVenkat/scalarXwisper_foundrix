"""Wispr Flow speech-to-text: the only outside API this app uses.

Docs: https://api-docs.wisprflow.ai/rest_api_transcribe
POST https://platform-api.wisprflow.ai/api/v1/dash/api
  Authorization: Bearer <WISPR_API_KEY>
  {"audio": "<base64 16 kHz WAV>", "language": ["ta", "en"], "context": {...}}
  -> {"text": "...", "detected_language": "ta", ...}

The key is read from the environment on the server only. Without a key the
app still starts; transcription answers "Wispr key not set".
"""
import base64
import io
import os
import wave
from typing import Dict, List, Optional

import requests

WISPR_URL = os.getenv("WISPR_API_URL", "https://platform-api.wisprflow.ai/api/v1/dash/api")
MAX_BYTES = 25 * 1024 * 1024
TIMEOUT_S = float(os.getenv("WISPR_TIMEOUT_S", "20"))
KEY_NOT_SET = "Wispr key not set: add WISPR_API_KEY to enable speech. The sample heat works without it."

# Words Wispr should expect on a foundry floor (sent as dictionary_context).
FOUNDRY_WORDS = [
    "heat", "SG iron", "grey iron", "pig iron", "steel scrap", "returns", "DRI", "FeSi", "FeSi 75", "FeMn",
    "recarburiser", "carbon", "silicon", "manganese", "phosphorus", "sulphur", "spectrometer", "kilo", "tonne",
    "aama", "illa", "enna add pannanum", "tap", "GO", "HOLD", "WARN",
]
LANGUAGES = {"ta": ["ta"], "hi": ["hi"], "en": ["en"], "tanglish": ["ta", "en"], "hinglish": ["hi", "en"]}
# What the operator is expected to say at each heat-sheet step (sent as content_text),
# so Wispr reads "moonu point naalu rendu" as chemistry and "aama" as a yes.
STEP_CONTEXT = {
    "heat:charge": "Foundry operator says a heat number, grade and charge in kilos: heat 1051, SG iron, pig iron 400, returns 500, steel scrap 100.",
    "heat:confirmStart": "Foundry operator answers yes or no: aama, illa, haan, nahi, yes, no.",
    "heat:chemistry": "Foundry operator reads spectrometer chemistry in percent: carbon 3.42, silicon 2.1, manganese 0.35, phosphorus 0.04, sulphur 0.01.",
    "heat:advice": "Foundry operator asks what to add (enna add pannanum, kya add karna hai) or asks why.",
    "heat:confirm": "Foundry operator approves or refuses the tap: aama, illa, haan, nahi, yes, no.",
}
MIN_SECONDS = 0.3  # shorter than this is an accidental tap: not sent, not billed
RETRY_STATUS = {500, 502, 503, 504}


def api_key() -> str:
    return (os.getenv("WISPR_API_KEY") or "").strip()


def configured() -> bool:
    return bool(api_key())


def language_list(language: Optional[str]) -> Optional[List[str]]:
    if not language:
        return None
    code = str(language).strip().lower()
    if code in LANGUAGES:
        return LANGUAGES[code]
    return [code.split("-")[0][:2]]


def check_wav(audio: bytes) -> None:
    """Wispr needs 16 kHz WAV (max 25 MB / 6 min); the browser records exactly that."""
    if len(audio) > MAX_BYTES:
        raise ValueError("audio_too_large")
    try:
        with wave.open(io.BytesIO(audio)) as w:
            if w.getframerate() != 16000:
                raise ValueError("audio_must_be_16khz_wav")
            seconds = w.getnframes() / 16000
    except wave.Error as exc:
        raise ValueError("audio_must_be_16khz_wav") from exc
    if seconds < MIN_SECONDS:
        raise ValueError("audio_too_short")
    if seconds > 360:
        raise ValueError("audio_too_long")


def build_request(audio: bytes, language: Optional[str] = None, purpose: Optional[str] = None) -> Dict:
    context: Dict = {"app": {"name": "MetalliSense Kural voice heat sheet", "type": "other"}, "dictionary_context": FOUNDRY_WORDS}
    if purpose in STEP_CONTEXT:
        context["content_text"] = STEP_CONTEXT[purpose]
    body: Dict = {"audio": base64.b64encode(audio).decode("ascii"), "context": context}
    langs = language_list(language)
    if langs:
        body["language"] = langs
    return body


def transcribe(audio: bytes, language: Optional[str] = None, session=None, purpose: Optional[str] = None) -> Dict:
    """Return the same shape the frontend already reads: text, language, success, error.

    One retry on a timeout, a dropped connection or a 5xx (factory Wi-Fi is patchy);
    never on 4xx, which a retry cannot fix.
    """
    if not configured():
        return {"text": "", "language": language or "", "success": False, "error": "key_not_set"}
    check_wav(audio)
    http = session or requests
    body = build_request(audio, language, purpose)
    response = None
    for attempt in range(2):
        try:
            response = http.post(WISPR_URL, json=body, headers={"Authorization": f"Bearer {api_key()}"}, timeout=TIMEOUT_S)
        except requests.RequestException:
            response = None
            continue
        if response.status_code not in RETRY_STATUS:
            break
    if response is None:
        return {"text": "", "language": language or "", "success": False, "error": "wispr_unreachable"}
    if response.status_code != 200:
        # Never echo the key or the request body; only the provider's status.
        return {"text": "", "language": language or "", "success": False, "error": f"wispr_http_{response.status_code}"}
    data = response.json() or {}
    return {
        "text": (data.get("text") or "").strip(),
        "language": data.get("detected_language") or (language or ""),
        "detected_language_code": data.get("detected_language"),
        "success": True,
    }


def status() -> Dict:
    return {"stt_provider": "wispr", "stt_available": configured(), "message": None if configured() else KEY_NOT_SET}

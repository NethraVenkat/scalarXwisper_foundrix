"""Offline speech-to-text: an open Whisper model running inside this container.

Used only when no Wispr key is set, so the microphone still works with no
outside API. The model (faster-whisper "small", multilingual) is downloaded
once on first start and cached in the `speech-models` volume; after that it
runs fully offline on the CPU.

LOCAL_STT=auto (default) uses it when WISPR_API_KEY is empty; LOCAL_STT=off
turns it off. LOCAL_STT_MODEL picks the size (tiny, base, small, medium).
"""
import io
import os
import threading
import wave
from typing import Dict, Optional

import numpy as np

from .wispr_client import FOUNDRY_WORDS, STEP_CONTEXT, check_wav

# Whisper takes one language; Tanglish and Hinglish are transcribed as their base language.
WHISPER_LANG = {"ta": "ta", "tanglish": "ta", "hi": "hi", "hinglish": "hi", "en": "en"}

_state = {"status": "off", "error": None}
_model = None
_lock = threading.Lock()


def model_name() -> str:
    return os.getenv("LOCAL_STT_MODEL", "small").strip() or "small"


def threads() -> int:
    # 4 threads: on Docker Desktop for Windows, more threads than real cores slows it down a lot
    # (measured: 28 s with 4 threads, 40-250 s with 12). LOCAL_STT_THREADS overrides.
    return int(os.getenv("LOCAL_STT_THREADS") or 0) or min(4, os.cpu_count() or 4)


def enabled() -> bool:
    return os.getenv("LOCAL_STT", "auto").strip().lower() not in {"off", "false", "0", "no"}


def _load() -> None:
    global _model
    try:
        from faster_whisper import WhisperModel  # imported here: the Agent starts even without it
        _model = WhisperModel(model_name(), device="cpu", compute_type="int8", cpu_threads=threads(),
                              download_root=os.getenv("LOCAL_STT_CACHE") or None)
        # Warm-up on one second of silence: the first real turn is then as fast as the rest.
        try:
            list(_model.transcribe(np.zeros(16000, dtype=np.float32), language="en", beam_size=1, without_timestamps=True)[0])
        except Exception:
            pass
        _state.update(status="ready", error=None)
    except Exception as exc:  # no network on first start, missing package, bad model name
        _state.update(status="error", error=f"{type(exc).__name__}: {exc}"[:200])


def start_loading() -> None:
    """Load the model in the background (first start downloads it)."""
    with _lock:
        if not enabled() or _state["status"] in {"loading", "ready"}:
            return
        _state.update(status="loading", error=None)
    threading.Thread(target=_load, name="local-stt-load", daemon=True).start()


def status() -> Dict:
    ready = _state["status"] == "ready"
    messages = {
        "ready": f"Offline speech model ready (Whisper {model_name()}, runs on this computer).",
        "loading": f"Offline speech model loading. The first start downloads Whisper {model_name()} (about 0.5 GB); wait a minute.",
        "error": "Offline speech model could not load. Check the internet connection for the first download, then restart the agent.",
        "off": "Offline speech model is off.",
    }
    return {"local_stt": _state["status"], "local_model": model_name(), "local_available": ready,
            "local_message": messages[_state["status"]], "local_error": _state["error"]}


def _samples(audio: bytes) -> np.ndarray:
    with wave.open(io.BytesIO(audio)) as w:
        frames, width, channels = w.readframes(w.getnframes()), w.getsampwidth(), w.getnchannels()
    if width != 2:
        raise ValueError("audio_must_be_16bit_wav")
    pcm = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
    return pcm.reshape(-1, channels).mean(axis=1) if channels > 1 else pcm


def prompt_for(purpose: Optional[str]) -> str:
    """Bias Whisper toward foundry words and the answer expected at this step."""
    hint = STEP_CONTEXT.get(purpose or "", "")
    return (hint + " " + ", ".join(FOUNDRY_WORDS[:30])).strip()


def transcribe(audio: bytes, language: Optional[str] = None, purpose: Optional[str] = None, model=None) -> Dict:
    """Same result shape as the Wispr client: text, language, success, error."""
    lang = (language or "en").lower()
    check_wav(audio)
    m = model or _model
    if m is None:
        start_loading()
        return {"text": "", "language": lang, "success": False, "error": f"local_stt_{_state['status']}"}
    # Greedy decoding without timestamps: one short spoken turn, so speed matters more than beam search.
    segments, _info = m.transcribe(_samples(audio), language=WHISPER_LANG.get(lang, "en"), beam_size=1,
                                   initial_prompt=prompt_for(purpose), condition_on_previous_text=False,
                                   without_timestamps=True, vad_filter=True, temperature=0.0)
    text = " ".join(seg.text.strip() for seg in segments).strip()
    return {"text": text, "language": lang, "success": bool(text), "error": None if text else "no_speech", "provider": "local"}

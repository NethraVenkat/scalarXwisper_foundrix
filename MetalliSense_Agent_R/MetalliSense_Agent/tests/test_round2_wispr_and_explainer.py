"""Round 2: Wispr is the only outside API; explanations come from local models."""
import base64
import io
import wave

import pytest

from app.copilot import wispr_client
from app.copilot.local_explainer import LocalExplainer


def wav(rate=16000, seconds=0.5):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes(b"\x00\x00" * int(rate * seconds))
    return buf.getvalue()


class FakeResponse:
    def __init__(self, status, body=None):
        self.status_code, self._body = status, body or {}

    def json(self):
        return self._body


class FakeSession:
    """Answers with `response`, or with each item of a list in turn (an exception is raised)."""
    def __init__(self, response):
        self.responses = list(response) if isinstance(response, list) else None
        self.response, self.calls = response, []

    def post(self, url, json, headers, timeout):
        self.calls.append({"url": url, "json": json, "headers": headers, "timeout": timeout})
        r = self.responses.pop(0) if self.responses is not None else self.response
        if isinstance(r, Exception):
            raise r
        return r


def test_without_key_reports_key_not_set_and_makes_no_call(monkeypatch):
    monkeypatch.delenv("WISPR_API_KEY", raising=False)
    session = FakeSession(FakeResponse(200, {"text": "should not be called"}))
    result = wispr_client.transcribe(wav(), "ta", session=session)
    assert result == {"text": "", "language": "ta", "success": False, "error": "key_not_set"}
    assert session.calls == []
    assert wispr_client.status()["stt_available"] is False
    assert "Wispr key not set" in wispr_client.status()["message"]


def test_request_matches_wispr_rest_api(monkeypatch):
    monkeypatch.setenv("WISPR_API_KEY", "test-key-123")
    session = FakeSession(FakeResponse(200, {"text": " Carbon 3.42, silicon 2.1 ", "detected_language": "ta"}))
    audio = wav()
    result = wispr_client.transcribe(audio, "tanglish", session=session)
    call = session.calls[0]
    assert call["url"] == "https://platform-api.wisprflow.ai/api/v1/dash/api"
    assert call["headers"] == {"Authorization": "Bearer test-key-123"}
    assert base64.b64decode(call["json"]["audio"]) == audio
    assert call["json"]["language"] == ["ta", "en"]
    assert "FeSi 75" in call["json"]["context"]["dictionary_context"]
    assert result == {"text": "Carbon 3.42, silicon 2.1", "language": "ta", "detected_language_code": "ta", "success": True}


def test_provider_errors_never_leak_the_key(monkeypatch):
    monkeypatch.setenv("WISPR_API_KEY", "secret-key-xyz")
    result = wispr_client.transcribe(wav(), "en", session=FakeSession(FakeResponse(401, {"detail": "bad key secret-key-xyz"})))
    assert result["success"] is False and result["error"] == "wispr_http_401"
    assert "secret-key-xyz" not in str(result)


def test_only_16khz_wav_is_sent(monkeypatch):
    monkeypatch.setenv("WISPR_API_KEY", "k")
    with pytest.raises(ValueError, match="16khz"):
        wispr_client.transcribe(wav(rate=44100), "en", session=FakeSession(FakeResponse(200)))
    with pytest.raises(ValueError, match="16khz"):
        wispr_client.transcribe(b"not audio", "en", session=FakeSession(FakeResponse(200)))


def test_local_explainer_names_low_silicon_and_the_alloy():
    out = LocalExplainer().explain_analysis(
        {"Fe": 94.1, "C": 3.42, "Si": 1.5, "Mn": 0.35, "P": 0.04, "S": 0.01}, "SG-IRON",
        {"anomaly_score": 0.78, "severity": "HIGH", "confidence": 0.6},
        {"recommended_additions": {"Si": 0.4, "Mn": 0.0}, "confidence": 0.55})
    assert "Silicon is 1.5%, below the minimum of 1.8% for SG-IRON." in out["explanation"]
    assert out["action_items"] == ["Raise silicon by about 0.40% with FeSi 75."]
    assert out["risk_level"] == "HIGH"
    assert set(out) >= {"explanation", "summary", "action_items", "risk_level", "confidence", "context", "timestamp"}


def test_no_outside_api_packages_are_required():
    reqs = open("requirements.txt", encoding="utf-8").read().lower()
    for pkg in ("groq", "gtts", "anthropic", "google-genai", "openai", "elevenlabs"):
        assert pkg not in reqs


def test_step_context_and_short_taps(monkeypatch):
    monkeypatch.setenv("WISPR_API_KEY", "k")
    session = FakeSession(FakeResponse(200, {"text": "carbon 3.42"}))
    wispr_client.transcribe(wav(), "tanglish", session=session, purpose="heat:chemistry")
    assert "spectrometer chemistry" in session.calls[0]["json"]["context"]["content_text"]
    wispr_client.transcribe(wav(), "en", session=session, purpose="command")
    assert "content_text" not in session.calls[1]["json"]["context"]
    with pytest.raises(ValueError, match="audio_too_short"):
        wispr_client.transcribe(wav(seconds=0.1), "en", session=session)
    assert len(session.calls) == 2


def test_retries_once_on_5xx_or_timeout_but_not_on_4xx(monkeypatch):
    import requests
    monkeypatch.setenv("WISPR_API_KEY", "k")
    ok = FakeResponse(200, {"text": "aama"})
    for first in (FakeResponse(503), requests.Timeout("slow")):
        session = FakeSession([first, ok])
        assert wispr_client.transcribe(wav(), "ta", session=session)["text"] == "aama"
        assert len(session.calls) == 2
    session = FakeSession([FakeResponse(400, {"detail": "No audio data provided!"}), ok])
    assert wispr_client.transcribe(wav(), "ta", session=session)["error"] == "wispr_http_400"
    assert len(session.calls) == 1
    session = FakeSession([requests.ConnectionError("down"), requests.ConnectionError("down")])
    assert wispr_client.transcribe(wav(), "ta", session=session)["error"] == "wispr_unreachable"

"""Voice service: speech-to-text through Wispr Flow only.

There is no server text-to-speech: Kural's replies are spoken by the
computer's own built-in voice in the browser, so no outside service is used.
"""
from pathlib import Path
from typing import Dict, Optional, Union

from . import wispr_client


class VoiceService:
    def __init__(self):
        self.stt_provider = "wispr"
        self.tts_provider = "none"
        self.last_provider_used = None
        self.last_error = None
        self.last_media_type = None

    def transcribe_audio(self, audio_file: Union[str, Path, bytes], language: Optional[str] = None, *, purpose: str = "command") -> Dict:
        if isinstance(audio_file, (str, Path)):
            audio = Path(audio_file).read_bytes()
        elif isinstance(audio_file, (bytes, bytearray)):
            audio = bytes(audio_file)
        else:
            audio = audio_file.read()
        try:
            result = wispr_client.transcribe(audio, language, purpose=purpose)
        except ValueError as exc:
            result = {"text": "", "language": language or "", "success": False, "error": str(exc)}
        self.last_error = result.get("error")
        self.last_provider_used = "wispr" if result.get("success") else None
        return result

    def text_to_speech(self, *args, **kwargs) -> bytes:
        self.last_error = "server_tts_removed"
        return b""

    def status(self) -> Dict:
        return {**wispr_client.status(), "tts_provider": "browser built-in voice", "last_error": self.last_error}

    def get_supported_languages(self) -> Dict[str, str]:
        return {"ta": "Tamil", "hi": "Hindi", "en": "English", "tanglish": "Tamil + English", "hinglish": "Hindi + English"}


_voice_service_instance = None


def get_voice_service() -> VoiceService:
    global _voice_service_instance
    if _voice_service_instance is None:
        _voice_service_instance = VoiceService()
    return _voice_service_instance

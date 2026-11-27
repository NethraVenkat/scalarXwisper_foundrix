"""
Copilot package (Round 2).

Explanations come from the app's own models (local_explainer, no LLM).
Speech-to-text goes to Wispr Flow only (wispr_client). No other outside API.
"""
from .local_explainer import LocalExplainer, get_local_explainer
from .voice_service import VoiceService, get_voice_service


def get_copilot():
    return get_local_explainer()


__all__ = ['LocalExplainer', 'get_copilot', 'VoiceService', 'get_voice_service']

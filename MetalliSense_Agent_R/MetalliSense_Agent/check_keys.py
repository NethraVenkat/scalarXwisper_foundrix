"""Check the one optional key this app uses: WISPR_API_KEY (Wispr Flow speech-to-text).

Usage: python check_keys.py   (reads .env if present)
Sends one second of silence to Wispr and reports whether the key works.
"""
import io
import os
import sys
import wave

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "app"))
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

from copilot import wispr_client  # noqa: E402


def silent_wav(seconds=1.0):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)
        w.writeframes(b"\x00\x00" * int(16000 * seconds))
    return buf.getvalue()


if __name__ == "__main__":
    if not wispr_client.configured():
        print("WISPR_API_KEY: not set. The app still starts; speech shows 'Wispr key not set'.")
        sys.exit(0)
    result = wispr_client.transcribe(silent_wav(), "en")
    print("WISPR_API_KEY:", "works" if result["success"] else f"failed ({result.get('error')})")

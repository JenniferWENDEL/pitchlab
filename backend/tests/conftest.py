"""Shared fixtures for backend tests."""
import os
import base64
import io
import numpy as np
import pytest
import requests
import soundfile as sf
from pathlib import Path
from dotenv import load_dotenv

# Load env so EXPO_PUBLIC_BACKEND_URL etc. is available
ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / "frontend" / ".env")
load_dotenv(ROOT / "backend" / ".env")

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    raise RuntimeError("EXPO_PUBLIC_BACKEND_URL not set")


@pytest.fixture(scope="session")
def base_url():
    return BASE_URL


@pytest.fixture(scope="session")
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def _make_beat_wav(duration: float = 15.0, sr: int = 22050, bpm: int = 120) -> bytes:
    """Generate a synthetic ~15s WAV with a periodic beat so librosa can detect BPM."""
    t = np.linspace(0, duration, int(sr * duration), endpoint=False)
    # Carrier noise (brown-ish via cumulative sum of white noise)
    rng = np.random.default_rng(42)
    noise = rng.standard_normal(t.size).cumsum()
    noise = noise / np.max(np.abs(noise)) * 0.2

    # Kick beat at given bpm
    beat_period = 60.0 / bpm
    kick = np.zeros_like(t)
    for i in range(int(duration / beat_period)):
        start = int(i * beat_period * sr)
        end = min(start + int(0.08 * sr), kick.size)
        env = np.exp(-np.linspace(0, 8, end - start))
        tone = np.sin(2 * np.pi * 80 * np.linspace(0, 0.08, end - start))
        kick[start:end] += env * tone * 0.9

    sig = (noise + kick).astype(np.float32)
    sig = sig / np.max(np.abs(sig))

    buf = io.BytesIO()
    sf.write(buf, sig, sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


@pytest.fixture(scope="session")
def beat_wav_b64():
    return base64.b64encode(_make_beat_wav()).decode("ascii")


@pytest.fixture(scope="session")
def tiny_audio_b64():
    return base64.b64encode(b"\x00" * 100).decode("ascii")

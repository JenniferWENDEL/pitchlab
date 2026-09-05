"""Quick regression test using pure requests (no numpy/soundfile)."""
import os
import base64
import wave
import struct
import math
import io
import tempfile
import requests
import pytest

BASE_URL = "https://genre-finder-3.preview.emergentagent.com"


def _synth_wav_bytes(seconds: int = 6, sr: int = 22050, bpm: float = 120.0) -> bytes:
    """Generate a small WAV in-memory with click track + tone (no numpy)."""
    total_frames = sr * seconds
    beat_interval = int(sr * 60.0 / bpm)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        frames = bytearray()
        for i in range(total_frames):
            t = i / sr
            # Sine tone at 220Hz + a decaying click every beat
            v = 0.15 * math.sin(2 * math.pi * 220.0 * t)
            pos_in_beat = i % beat_interval
            if pos_in_beat < 800:
                v += 0.7 * math.exp(-pos_in_beat / 200.0) * math.sin(2 * math.pi * 80.0 * t)
            s = max(-1.0, min(1.0, v))
            frames += struct.pack("<h", int(s * 32767))
        wf.writeframes(bytes(frames))
    return buf.getvalue()


@pytest.fixture(scope="module")
def wav_b64():
    return base64.b64encode(_synth_wav_bytes()).decode()


class TestNoRegression:
    def test_health(self):
        r = requests.get(f"{BASE_URL}/api/", timeout=15)
        assert r.status_code == 200
        assert r.json().get("status") == "ok"

    def test_history_no_id_leak(self):
        r = requests.get(f"{BASE_URL}/api/history", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        if data:
            for item in data:
                assert "_id" not in item
                assert "id" in item

    def test_analyze_audio_with_record_prefix(self, wav_b64):
        payload = {"filename": "record-1234567890.wav", "audio_base64": wav_b64}
        r = requests.post(f"{BASE_URL}/api/analyze/audio", json=payload, timeout=90)
        assert r.status_code == 200, r.text[:300]
        data = r.json()
        assert data["bpm_source"] == "librosa"
        assert data["source"] == "microphone"
        assert data["bpm"] > 0
        assert data["key"]
        assert data["id"]
        # Cleanup
        requests.delete(f"{BASE_URL}/api/analysis/{data['id']}", timeout=15)

    def test_get_by_id_404(self):
        r = requests.get(f"{BASE_URL}/api/analysis/nonexistent-xyz", timeout=15)
        assert r.status_code == 404

    def test_analyze_audio_rejects_small_payload(self):
        tiny = base64.b64encode(b"\x00" * 100).decode()
        r = requests.post(
            f"{BASE_URL}/api/analyze/audio",
            json={"filename": "tiny.wav", "audio_base64": tiny},
            timeout=30,
        )
        assert r.status_code == 400

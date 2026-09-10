"""TestFlight bug-fix sanity tests.

Covers the 3 user-reported regressions after switching to expo-file-system/legacy
and introducing the apiFetch() wrapper. Verifies that the backend endpoints the
mobile app depends on still return 200 for valid payloads and enforce device_id.
"""
import base64
import io
import time

import numpy as np
import pytest
import requests
import soundfile as sf


DEVICE_ID = "TEST_tf_bugfix_device_1234567890"
SPOTIFY_TRACK = "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b"  # Blinding Lights


def _make_m4a_like_wav_bytes(duration_s: float = 3.0, sr: int = 22050) -> bytes:
    """Generate a synthetic sine-wave audio buffer, encoded as WAV.
    Server transcodes via ffmpeg so extension .m4a is fine even for WAV bytes."""
    t = np.linspace(0, duration_s, int(sr * duration_s), endpoint=False)
    y = 0.3 * np.sin(2 * np.pi * 440.0 * t) + 0.2 * np.sin(2 * np.pi * 660.0 * t)
    buf = io.BytesIO()
    sf.write(buf, y.astype(np.float32), sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


# ---------------- Analyze audio (base64) ----------------
class TestAnalyzeAudio:
    """POST /api/analyze/audio with base64 + device_id must return 200."""

    def test_analyze_audio_returns_200(self, base_url, api_client):
        audio_bytes = _make_m4a_like_wav_bytes()
        payload = {
            "filename": "record-testflight.m4a",
            "audio_base64": base64.b64encode(audio_bytes).decode("ascii"),
            "language": "en",
            "device_id": DEVICE_ID,
        }
        r = api_client.post(f"{base_url}/api/analyze/audio", json=payload, timeout=120)
        assert r.status_code == 200, f"Body: {r.text[:400]}"
        data = r.json()
        assert data["source"] == "microphone"  # filename contains 'record'
        assert data["device_id"] == DEVICE_ID
        assert data["bpm_source"] == "librosa"
        assert isinstance(data["bpm"], (int, float)) and data["bpm"] >= 0
        assert "id" in data and data["id"]
        # Cleanup
        api_client.delete(
            f"{base_url}/api/analysis/{data['id']}?device_id={DEVICE_ID}", timeout=15
        )

    def test_analyze_audio_rejects_missing_device_id(self, base_url, api_client):
        payload = {
            "filename": "record.m4a",
            "audio_base64": base64.b64encode(_make_m4a_like_wav_bytes(1.0)).decode("ascii"),
            "language": "en",
            "device_id": "",
        }
        r = api_client.post(f"{base_url}/api/analyze/audio", json=payload, timeout=30)
        assert r.status_code == 400


# ---------------- Analyze spotify ----------------
class TestAnalyzeSpotify:
    """POST /api/analyze/spotify with a valid track URL must return 200."""

    def test_analyze_spotify_returns_200(self, base_url, api_client):
        payload = {"url": SPOTIFY_TRACK, "language": "en", "device_id": DEVICE_ID}
        r = api_client.post(f"{base_url}/api/analyze/spotify", json=payload, timeout=180)
        assert r.status_code == 200, f"Body: {r.text[:400]}"
        data = r.json()
        assert data["source"] == "spotify"
        assert data["device_id"] == DEVICE_ID
        assert data["title"]
        assert data["genre"]
        assert data["pitch_concept"]
        assert data["pitch_suno"]
        # Cleanup
        api_client.delete(
            f"{base_url}/api/analysis/{data['id']}?device_id={DEVICE_ID}", timeout=15
        )

    def test_analyze_spotify_rejects_invalid_url(self, base_url, api_client):
        payload = {"url": "https://example.com/notspotify", "language": "en", "device_id": DEVICE_ID}
        r = api_client.post(f"{base_url}/api/analyze/spotify", json=payload, timeout=30)
        assert r.status_code == 400


# ---------------- History ----------------
class TestHistory:
    """GET /api/history?device_id= must return 200 with device isolation."""

    def test_history_returns_200_and_isolates_by_device(self, base_url, api_client):
        # Create one analysis for our device
        payload = {"url": SPOTIFY_TRACK, "language": "en", "device_id": DEVICE_ID}
        cr = api_client.post(f"{base_url}/api/analyze/spotify", json=payload, timeout=180)
        assert cr.status_code == 200
        created_id = cr.json()["id"]

        try:
            r = api_client.get(f"{base_url}/api/history?device_id={DEVICE_ID}", timeout=30)
            assert r.status_code == 200
            items = r.json()
            assert isinstance(items, list)
            ids = [it["id"] for it in items]
            assert created_id in ids
            # every returned item must belong to our device
            for it in items:
                assert it["device_id"] == DEVICE_ID
                assert "_id" not in it  # Mongo _id must be stripped

            # Different device sees NONE of our items
            other = "TEST_other_device_9876543210"
            r2 = api_client.get(f"{base_url}/api/history?device_id={other}", timeout=30)
            assert r2.status_code == 200
            for it in r2.json():
                assert it["id"] != created_id
        finally:
            api_client.delete(
                f"{base_url}/api/analysis/{created_id}?device_id={DEVICE_ID}", timeout=15
            )

    def test_history_rejects_missing_device_id(self, base_url, api_client):
        r = api_client.get(f"{base_url}/api/history", timeout=15)
        assert r.status_code == 400

"""Tests for POST /api/analyze/audio with m4a (AAC) and webm formats.

These formats are produced by expo-audio's RecordingPresets.HIGH_QUALITY:
- iOS/Android → .m4a (AAC codec)
- Web → .webm (opus codec)

The backend must transcode these to WAV via bundled imageio-ffmpeg BEFORE librosa.load.
"""
import base64
import io
import os
import subprocess
import tempfile
import numpy as np
import pytest
import requests
import soundfile as sf
import imageio_ffmpeg

TIMEOUT = 240
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def _synth_wav_bytes(duration: float = 15.0, sr: int = 22050, bpm: int = 120) -> bytes:
    """Generate a synthetic WAV with a periodic beat (BPM detectable by librosa)."""
    t = np.linspace(0, duration, int(sr * duration), endpoint=False)
    rng = np.random.default_rng(7)
    noise = rng.standard_normal(t.size).cumsum()
    noise = noise / np.max(np.abs(noise)) * 0.2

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


def _transcode(wav_bytes: bytes, out_ext: str, codec_args: list) -> bytes:
    """Transcode wav bytes to target format via bundled ffmpeg."""
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as fin:
        fin.write(wav_bytes)
        in_path = fin.name
    out_path = in_path + out_ext
    try:
        cmd = [FFMPEG, "-y", "-i", in_path] + codec_args + [out_path]
        proc = subprocess.run(cmd, capture_output=True, timeout=60)
        assert proc.returncode == 0, f"ffmpeg failed: {proc.stderr.decode('utf-8', 'ignore')[:500]}"
        with open(out_path, "rb") as f:
            return f.read()
    finally:
        for p in (in_path, out_path):
            try:
                os.unlink(p)
            except Exception:
                pass


@pytest.fixture(scope="module")
def m4a_b64():
    """m4a container with AAC codec, mono 44.1kHz (mimics expo-audio HIGH_QUALITY on mobile)."""
    wav = _synth_wav_bytes()
    m4a = _transcode(wav, ".m4a", ["-c:a", "aac", "-b:a", "128k", "-ac", "1", "-ar", "44100"])
    return base64.b64encode(m4a).decode("ascii")


@pytest.fixture(scope="module")
def webm_b64():
    """webm container with opus codec, mono 48kHz (mimics expo-audio on web)."""
    wav = _synth_wav_bytes()
    webm = _transcode(wav, ".webm", ["-c:a", "libopus", "-ac", "1", "-ar", "48000"])
    return base64.b64encode(webm).decode("ascii")


# ---------------- m4a (AAC) — main bug reproduction ----------------
@pytest.mark.timeout(240)
def test_audio_m4a_microphone_success(base_url, m4a_b64):
    """MAIN BUG: expo-audio mobile → .m4a (AAC). Must return 200 w/ bpm from librosa."""
    r = requests.post(
        f"{base_url}/api/analyze/audio",
        json={"filename": "record-test.m4a", "audio_base64": m4a_b64},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, f"Expected 200, got {r.status_code}: {r.text[:500]}"
    data = r.json()

    assert data.get("source") == "microphone"
    assert data.get("bpm_source") == "librosa"
    assert isinstance(data.get("bpm"), (int, float)) and data["bpm"] > 30
    assert data.get("duration_seconds", 0) > 10
    assert isinstance(data.get("key"), str) and ("Major" in data["key"] or "Minor" in data["key"])
    assert 0.0 <= data.get("energy", -1) <= 1.0
    assert "_id" not in data

    # AI fields present
    assert data.get("genre") and data.get("mood")
    assert data.get("pitch_concept") and data.get("pitch_marketing") and data.get("pitch_suno")

    # Cleanup
    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


# ---------------- webm (opus) ----------------
@pytest.mark.timeout(240)
def test_audio_webm_microphone_success(base_url, webm_b64):
    """expo-audio on web → .webm. Must return 200 w/ bpm from librosa."""
    r = requests.post(
        f"{base_url}/api/analyze/audio",
        json={"filename": "record-web-test.webm", "audio_base64": webm_b64},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, f"Expected 200, got {r.status_code}: {r.text[:500]}"
    data = r.json()

    assert data.get("source") == "microphone"
    assert data.get("bpm_source") == "librosa"
    assert isinstance(data.get("bpm"), (int, float)) and data["bpm"] > 30
    assert data.get("duration_seconds", 0) > 10
    assert "_id" not in data

    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


# ---------------- Regression: WAV still works ----------------
@pytest.mark.timeout(180)
def test_audio_wav_regression(base_url, beat_wav_b64):
    """Existing WAV path must not regress."""
    r = requests.post(
        f"{base_url}/api/analyze/audio",
        json={"filename": "TEST_upload_beat.wav", "audio_base64": beat_wav_b64},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data.get("bpm_source") == "librosa"
    assert data.get("source") == "upload"  # no "record" prefix
    assert data.get("bpm", 0) > 30
    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


# ---------------- Regression: history/CRUD/spotify ----------------
def test_history_endpoint_regression(base_url):
    r = requests.get(f"{base_url}/api/history", timeout=30)
    assert r.status_code == 200
    items = r.json()
    assert isinstance(items, list)
    for it in items:
        assert "_id" not in it


def test_analysis_404_regression(base_url):
    r = requests.get(f"{base_url}/api/analysis/nonexistent-uuid-xyz", timeout=30)
    assert r.status_code == 404


@pytest.mark.timeout(120)
def test_spotify_regression(base_url):
    """Verify Spotify endpoint still works (ai_estimate bpm)."""
    r = requests.post(
        f"{base_url}/api/analyze/spotify",
        json={"url": "https://open.spotify.com/track/4iV5W9uYEdYUVa79Axb7Rh"},
        timeout=180,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data.get("source") == "spotify"
    assert data.get("bpm_source") == "ai_estimate"
    assert data.get("bpm", 0) > 30
    assert "_id" not in data
    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)

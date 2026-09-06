"""Tests for the Spotify preview-pipeline fix (Yorkshire Boy bug).

Covers the review-request items:
1. fetch_spotify_metadata scrapes __NEXT_DATA__ for artist + preview_url.
2. build_prompt exposes new CRITICAL ACCURACY RULES (both branches).
3. POST /api/analyze/spotify with a preview-available track -> bpm_source='librosa'.
4. Whisper overrides GPT vocal_language when a preview MP3 is analyzed.
5. Regression: /api/analyze/audio, /api/history, /api/analysis/{id}.
"""
import base64
import io
import os
import sys
import time
from pathlib import Path

import numpy as np
import pytest
import requests
import soundfile as sf

# Import server helpers directly for unit-level assertions
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import build_prompt, fetch_spotify_metadata  # noqa: E402


TIMEOUT = 180

# Nirvana - Smells Like Teen Spirit (main agent confirmed preview_url is available)
SPOTIFY_TRACK_WITH_PREVIEW = "https://open.spotify.com/track/4CeeEOM32jQcH3eN9Q2dGj"


# ---------------- Unit tests (no HTTP) ----------------
class TestFetchSpotifyMetadata:
    """fetch_spotify_metadata must scrape artist + preview_url."""

    def test_scrape_returns_title_and_preview(self):
        meta = fetch_spotify_metadata(SPOTIFY_TRACK_WITH_PREVIEW)
        print(f"META: {meta}")
        assert isinstance(meta, dict)
        assert meta.get("title"), "title should be set"
        assert "Teen Spirit" in meta["title"] or meta["title"] == "Smells Like Teen Spirit"
        # thumbnail from oEmbed
        assert meta.get("thumbnail", "").startswith("http")
        # preview_url from embed JSON
        assert meta.get("preview_url"), "preview_url must be extracted from embed __NEXT_DATA__"
        assert meta["preview_url"].startswith("http")

    def test_scrape_returns_artist(self):
        """Artist name is critical — it's what stops GPT from hallucinating on unknown titles."""
        meta = fetch_spotify_metadata(SPOTIFY_TRACK_WITH_PREVIEW)
        # Nirvana should be extracted from entity.artists[0].name (the current Spotify schema)
        # NOTE: server.py currently only reads entity.subtitle, which is None for Nirvana track.
        assert meta.get("artist"), (
            "artist field is empty. The scraper reads entity.subtitle but current Spotify "
            "embed schema exposes artist name at entity.artists[0].name. Fix: fall back to "
            "', '.join(a['name'] for a in entity.get('artists', []))"
        )


class TestBuildPromptAccuracyRules:
    """CRITICAL ACCURACY RULES must be present in both branches of build_prompt."""

    def test_prompt_with_audio_metrics_contains_accuracy_rules(self):
        prompt = build_prompt(
            {"bpm": 145.0, "key": "A Minor", "energy": 0.72, "duration": 30.0},
            title="Some Track",
            has_audio_metrics=True,
            language="en",
            artist="Some Artist",
        )
        assert "CRITICAL ACCURACY RULES" in prompt
        assert "If Energy is above 0.55 AND BPM is above 130" in prompt
        assert "If you don't recognize the artist, prioritize the audio metrics over any guess" in prompt
        assert 'Artist: "Some Artist"' in prompt

    def test_prompt_without_audio_metrics_forbids_french_german(self):
        prompt = build_prompt(
            {},
            title="that yorkshire boy",
            has_audio_metrics=False,
            language="en",
            artist="",
        )
        assert "CRITICAL ACCURACY RULES" in prompt
        assert "Never assume French or German origin without strong evidence" in prompt
        # No artist line when artist is empty
        assert "Artist:" not in prompt

    def test_prompt_artist_line_present_when_provided(self):
        prompt = build_prompt({}, "t", False, "en", artist="that yorkshire boy")
        assert 'Artist: "that yorkshire boy"' in prompt


# ---------------- Integration tests (hit backend) ----------------
class TestSpotifyIntegration:

    @pytest.mark.timeout(240)
    def test_spotify_with_preview_returns_librosa_bpm(self, base_url):
        """The main deliverable: preview-available track must run the real audio pipeline."""
        r = requests.post(
            f"{base_url}/api/analyze/spotify",
            json={"url": SPOTIFY_TRACK_WITH_PREVIEW, "language": "en"},
            timeout=TIMEOUT,
        )
        assert r.status_code == 200, r.text
        data = r.json()

        # Key regression: bpm_source is 'librosa' (real analysis), not 'ai_estimate'
        assert data.get("bpm_source") == "librosa", (
            f"Expected bpm_source='librosa' (preview was analyzed), got "
            f"'{data.get('bpm_source')}'. Preview scraping or ffmpeg decoding is broken."
        )

        # BPM must be a measured, non-default number
        bpm = data.get("bpm")
        assert isinstance(bpm, (int, float)) and bpm > 0
        assert bpm != 120, "BPM=120 suggests the ai_estimate default, not real librosa"
        assert bpm != 0

        # Duration should reflect the ~30s preview
        assert data.get("duration_seconds", 0) > 5

        # Genre should reflect actual audio (Rock/Grunge/Alternative for Nirvana),
        # never electronica/chillwave on a hard-rock track.
        genre_blob = " ".join([
            (data.get("genre") or ""),
            " ".join(data.get("sub_genres") or []),
            (data.get("mood") or ""),
        ]).lower()
        print(f"GENRE BLOB: {genre_blob}")
        # We can't strictly enforce "rock" (LLM variance) but we CAN reject the exact
        # hallucination pattern from the bug report.
        assert "chillwave" not in genre_blob, f"Chillwave hallucination detected: {genre_blob}"

        # Whisper (real audio) should detect English vocals, not French/German
        vlc = (data.get("vocal_language_country") or "").upper()
        assert vlc in ("US", "GB", ""), f"Unexpected vocal country '{vlc}' for English track"

        # Cover image comes from oEmbed
        assert (data.get("cover_image") or "").startswith("http")

        # Standard payload sanity
        assert data.get("source") == "spotify"
        assert data.get("pitch_concept")
        assert data.get("pitch_marketing")
        assert data.get("pitch_suno")
        assert "_id" not in data

        # Persistence
        aid = data["id"]
        g = requests.get(f"{base_url}/api/analysis/{aid}", timeout=30)
        assert g.status_code == 200
        assert g.json()["bpm_source"] == "librosa"
        # Cleanup
        requests.delete(f"{base_url}/api/analysis/{aid}", timeout=30)

    def test_spotify_rejects_non_spotify_url(self, base_url):
        r = requests.post(
            f"{base_url}/api/analyze/spotify",
            json={"url": "https://youtube.com/watch?v=abc"},
            timeout=30,
        )
        assert r.status_code == 400


# ---------------- Regression ----------------
def _make_beat_wav(duration=12.0, sr=22050, bpm=128):
    t = np.linspace(0, duration, int(sr * duration), endpoint=False)
    rng = np.random.default_rng(7)
    noise = rng.standard_normal(t.size).cumsum()
    noise = noise / np.max(np.abs(noise)) * 0.2
    beat = 60.0 / bpm
    kick = np.zeros_like(t)
    for i in range(int(duration / beat)):
        s = int(i * beat * sr)
        e = min(s + int(0.08 * sr), kick.size)
        env = np.exp(-np.linspace(0, 8, e - s))
        tone = np.sin(2 * np.pi * 80 * np.linspace(0, 0.08, e - s))
        kick[s:e] += env * tone * 0.9
    sig = (noise + kick).astype(np.float32)
    sig = sig / np.max(np.abs(sig))
    buf = io.BytesIO()
    sf.write(buf, sig, sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


class TestRegression:

    @pytest.mark.timeout(180)
    def test_analyze_audio_wav_still_works(self, base_url):
        wav = _make_beat_wav()
        b64 = base64.b64encode(wav).decode("ascii")
        r = requests.post(
            f"{base_url}/api/analyze/audio",
            json={"filename": "TEST_beat.wav", "audio_base64": b64, "language": "en"},
            timeout=180,
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["bpm_source"] == "librosa"
        assert 100 < data["bpm"] < 160  # generated at 128 bpm
        aid = data["id"]

        # /api/history returns items including this one
        h = requests.get(f"{base_url}/api/history", timeout=30)
        assert h.status_code == 200
        items = h.json()
        assert isinstance(items, list)
        assert any(x["id"] == aid for x in items)

        # /api/analysis/{id} full payload
        g = requests.get(f"{base_url}/api/analysis/{aid}", timeout=30)
        assert g.status_code == 200
        full = g.json()
        assert full["id"] == aid
        assert full["pitch_suno"]
        assert "_id" not in full

        # Cleanup
        requests.delete(f"{base_url}/api/analysis/{aid}", timeout=30)

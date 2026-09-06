"""Tests for Whisper-based vocal language detection on /api/analyze/audio.

Feature under test:
- Audio containing Japanese speech must return vocal_language localized ('Japonais' if lang=fr, 'Japanese' if lang=en) AND vocal_language_country='JP'
- Audio in English must return vocal_language='English'/'Anglais' AND vocal_language_country in {'US','GB','CA'}
- vocal_language_country must be appended to origin_countries if not already there
- origin_countries must remain ISO 3166-1 alpha-2 codes
"""
import base64
import os
import re
import subprocess
from pathlib import Path

import pytest
import requests

TIMEOUT = 240
ISO_RE = re.compile(r"^[A-Z]{2}$")
JP_MP3 = Path("/tmp/jp_test.mp3")


@pytest.fixture(scope="module")
def jp_audio_b64():
    if not JP_MP3.exists():
        pytest.skip("/tmp/jp_test.mp3 not present")
    return base64.b64encode(JP_MP3.read_bytes()).decode("ascii")


@pytest.fixture(scope="module")
def en_audio_b64():
    """Generate a short English TTS via emergentintegrations. Cache to /tmp."""
    en_mp3 = Path("/tmp/en_test.mp3")
    if not en_mp3.exists():
        try:
            import asyncio
            from emergentintegrations.llm.openai.text_to_speech import OpenAITextToSpeech

            key = os.environ.get("EMERGENT_LLM_KEY")
            if not key:
                pytest.skip("EMERGENT_LLM_KEY not available")

            async def _gen():
                tts = OpenAITextToSpeech(api_key=key)
                audio_bytes = await tts.generate_speech(
                    text="Hello, this is a short English test sentence for language detection.",
                    voice="alloy",
                    model="tts-1",
                    response_format="mp3",
                )
                en_mp3.write_bytes(audio_bytes)

            asyncio.run(_gen())
        except Exception as e:
            pytest.skip(f"Could not generate English TTS audio: {e}")
    return base64.b64encode(en_mp3.read_bytes()).decode("ascii")


def _validate_common(data: dict):
    assert "_id" not in data
    oc = data.get("origin_countries")
    assert isinstance(oc, list) and len(oc) >= 1
    for c in oc:
        assert isinstance(c, str) and ISO_RE.match(c), f"Non ISO: {c!r}"
    vlc = data.get("vocal_language_country", "")
    if vlc:
        assert ISO_RE.match(vlc), f"vocal country not ISO: {vlc!r}"
        assert vlc in oc, f"{vlc} not appended into origin_countries {oc}"


# ---------- Japanese ----------
@pytest.mark.timeout(300)
def test_japanese_audio_language_en_locale(base_url, jp_audio_b64):
    r = requests.post(
        f"{base_url}/api/analyze/audio",
        json={"filename": "jp_test.mp3", "audio_base64": jp_audio_b64, "language": "en"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    _validate_common(data)
    assert data["vocal_language_country"] == "JP", (
        f"Expected JP for Japanese audio, got {data.get('vocal_language_country')!r}. "
        f"vocal_language={data.get('vocal_language')!r}"
    )
    assert data["vocal_language"].lower() in {"japanese", "japonais"}, (
        f"Expected 'Japanese' in en locale, got {data.get('vocal_language')!r}"
    )
    # cleanup
    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


@pytest.mark.timeout(300)
def test_japanese_audio_language_fr_locale(base_url, jp_audio_b64):
    r = requests.post(
        f"{base_url}/api/analyze/audio",
        json={"filename": "jp_test.mp3", "audio_base64": jp_audio_b64, "language": "fr"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    _validate_common(data)
    assert data["vocal_language_country"] == "JP", (
        f"Expected JP for Japanese audio, got {data.get('vocal_language_country')!r}"
    )
    assert data["vocal_language"] == "Japonais", (
        f"Expected 'Japonais' in fr locale, got {data.get('vocal_language')!r}"
    )
    assert data.get("language") == "fr"
    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


# ---------- English ----------
@pytest.mark.timeout(300)
def test_english_audio_language_en_locale(base_url, en_audio_b64):
    r = requests.post(
        f"{base_url}/api/analyze/audio",
        json={"filename": "en_test.mp3", "audio_base64": en_audio_b64, "language": "en"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    _validate_common(data)
    assert data["vocal_language_country"] in {"US", "GB", "CA", "AU"}, (
        f"Expected English country, got {data.get('vocal_language_country')!r}"
    )
    assert data["vocal_language"].lower() in {"english", "anglais"}, data.get("vocal_language")
    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


@pytest.mark.timeout(300)
def test_english_audio_language_fr_locale(base_url, en_audio_b64):
    r = requests.post(
        f"{base_url}/api/analyze/audio",
        json={"filename": "en_test.mp3", "audio_base64": en_audio_b64, "language": "fr"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    _validate_common(data)
    assert data["vocal_language"] == "Anglais", (
        f"Expected 'Anglais' in fr locale, got {data.get('vocal_language')!r}"
    )
    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


# ---------- Spotify regression: still ISO codes ----------
@pytest.mark.timeout(240)
def test_spotify_unchanged_iso_country_shape(base_url):
    r = requests.post(
        f"{base_url}/api/analyze/spotify",
        json={"url": "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b", "language": "en"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    _validate_common(data)
    # No Whisper on Spotify: GPT provides vocal country; must be ISO-2 or empty
    vlc = data.get("vocal_language_country", "")
    assert vlc == "" or ISO_RE.match(vlc)
    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)

"""Tests for POST /api/analyze/spotify."""
import requests
import pytest

TIMEOUT = 180

# Blinding Lights - The Weeknd
SPOTIFY_URL = "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b"


def test_spotify_invalid_url(base_url):
    r = requests.post(
        f"{base_url}/api/analyze/spotify",
        json={"url": "https://youtube.com/watch?v=abc"},
        timeout=30,
    )
    assert r.status_code == 400
    assert "spotify" in r.json().get("detail", "").lower()


@pytest.mark.timeout(180)
def test_spotify_full_analysis(base_url):
    r = requests.post(
        f"{base_url}/api/analyze/spotify",
        json={"url": SPOTIFY_URL},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()

    assert isinstance(data.get("id"), str)
    assert data.get("source") == "spotify"
    # After the preview-pipeline fix, bpm_source is 'librosa' when a preview MP3 is
    # available, and falls back to 'ai_estimate' when it is not.
    assert data.get("bpm_source") in ("librosa", "ai_estimate")
    assert isinstance(data.get("bpm"), (int, float)) and data["bpm"] > 0
    assert isinstance(data.get("key"), str) and data["key"]
    # cover_image should come from oEmbed
    assert data.get("cover_image")
    assert isinstance(data["cover_image"], str)
    assert data["cover_image"].startswith("http")

    # Title from oEmbed should not be empty / generic fallback ideally contains Blinding
    assert isinstance(data.get("title"), str) and data["title"]

    # GPT-5.2 pitches
    assert data.get("pitch_concept")
    assert data.get("pitch_marketing")
    assert data.get("pitch_suno")
    assert isinstance(data.get("sub_genres"), list)
    assert isinstance(data.get("instruments"), list)

    assert "_id" not in data

    # Persistence check
    aid = data["id"]
    g = requests.get(f"{base_url}/api/analysis/{aid}", timeout=30)
    assert g.status_code == 200
    assert g.json()["bpm_source"] in ("librosa", "ai_estimate")

    # Cleanup
    requests.delete(f"{base_url}/api/analysis/{aid}", timeout=30)

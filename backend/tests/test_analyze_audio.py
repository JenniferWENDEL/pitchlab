"""Tests for POST /api/analyze/audio - librosa + GPT-5.2 pipeline."""
import requests
import pytest

TIMEOUT = 180


def test_audio_invalid_base64(base_url):
    r = requests.post(
        f"{base_url}/api/analyze/audio",
        json={"filename": "test.wav", "audio_base64": "!!!not_base64!!!"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 400
    assert "base64" in r.json().get("detail", "").lower()


def test_audio_too_small(base_url, tiny_audio_b64):
    r = requests.post(
        f"{base_url}/api/analyze/audio",
        json={"filename": "tiny.wav", "audio_base64": tiny_audio_b64},
        timeout=TIMEOUT,
    )
    assert r.status_code == 400
    assert "too small" in r.json().get("detail", "").lower()


@pytest.mark.timeout(180)
def test_audio_full_analysis(base_url, beat_wav_b64):
    r = requests.post(
        f"{base_url}/api/analyze/audio",
        json={"filename": "TEST_record_beat.wav", "audio_base64": beat_wav_b64},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()

    # Identity / persistence basics
    assert isinstance(data.get("id"), str) and len(data["id"]) > 10
    assert data.get("title") == "TEST_record_beat"
    assert data.get("source") == "microphone"

    # Librosa-derived numeric metrics
    assert data.get("bpm_source") == "librosa"
    assert isinstance(data.get("bpm"), (int, float)) and data["bpm"] > 30
    assert isinstance(data.get("key"), str) and ("Major" in data["key"] or "Minor" in data["key"])
    assert 0.0 <= data.get("energy", -1) <= 1.0
    assert data.get("duration_seconds", 0) > 10  # we sent ~15s

    # GPT-5.2 derived
    assert isinstance(data.get("genre"), str) and data["genre"]
    assert isinstance(data.get("sub_genres"), list)
    assert isinstance(data.get("mood"), str) and data["mood"]
    assert isinstance(data.get("instruments"), list)
    assert data.get("pitch_concept")
    assert data.get("pitch_marketing")
    assert data.get("pitch_suno")
    assert data.get("tempo_description")
    assert data.get("energy_description")

    # Should NOT leak MongoDB _id
    assert "_id" not in data

    analysis_id = data["id"]

    # Verify persistence via GET /api/analysis/{id}
    g = requests.get(f"{base_url}/api/analysis/{analysis_id}", timeout=30)
    assert g.status_code == 200, g.text
    g_data = g.json()
    assert g_data["id"] == analysis_id
    assert g_data["bpm_source"] == "librosa"
    assert "_id" not in g_data

    # Cleanup
    d = requests.delete(f"{base_url}/api/analysis/{analysis_id}", timeout=30)
    assert d.status_code == 200
    assert d.json().get("deleted") == 1

    # Confirm deletion
    g2 = requests.get(f"{base_url}/api/analysis/{analysis_id}", timeout=30)
    assert g2.status_code == 404

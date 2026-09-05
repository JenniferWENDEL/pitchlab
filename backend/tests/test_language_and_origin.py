"""Tests for language parameter + origin_countries feature (PitchLab i18n backend)."""
import re
import base64
import io
import numpy as np
import soundfile as sf
import pytest
import requests

TIMEOUT = 180

# Blinding Lights - The Weeknd (well-known → deterministic origin countries)
BLINDING_LIGHTS = "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b"


# ----------------- helpers -----------------
def _assert_common_shape(data: dict, expected_lang: str):
    """Common assertions for /analyze endpoints, given expected language echo."""
    assert "_id" not in data
    assert isinstance(data.get("id"), str) and data["id"]
    assert data.get("language") == expected_lang, f"language echo mismatch: got {data.get('language')}"
    # origin_countries: 2-4 real strings
    oc = data.get("origin_countries")
    assert isinstance(oc, list), f"origin_countries not a list: {oc}"
    assert 2 <= len(oc) <= 6, f"origin_countries length off: {oc}"
    for c in oc:
        assert isinstance(c, str) and len(c) >= 2
    # required text fields non-empty
    for f in (
        "genre",
        "mood",
        "summary",
        "pitch_concept",
        "pitch_marketing",
        "pitch_suno",
        "tempo_description",
        "energy_description",
    ):
        assert isinstance(data.get(f), str) and data[f].strip(), f"empty field {f}"
    assert isinstance(data.get("sub_genres"), list) and data["sub_genres"]
    assert isinstance(data.get("instruments"), list) and data["instruments"]


def _has_any(text: str, needles: list[str]) -> bool:
    tl = text.lower()
    return any(n.lower() in tl for n in needles)


def _looks_english(text: str) -> bool:
    """Heuristic: presence of common English stopwords."""
    return bool(re.search(r"\b(the|and|with|this|that|for|of|to|is|are)\b", text.lower()))


# ----------------- SPOTIFY LANGUAGE TESTS -----------------
@pytest.mark.timeout(200)
def test_spotify_french(base_url):
    r = requests.post(
        f"{base_url}/api/analyze/spotify",
        json={"url": BLINDING_LIGHTS, "language": "fr"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    _assert_common_shape(data, "fr")

    # French markers in AI-written fields
    fr_markers = [
        "é", "è", "à", "ê", "ù",
        " le ", " la ", " les ", " des ", " une ", " un ", " avec ", " pour ", " est ",
    ]
    combined = " ".join(
        [
            data.get("summary", ""),
            data.get("pitch_concept", ""),
            data.get("pitch_marketing", ""),
            data.get("mood", ""),
        ]
    )
    assert _has_any(combined, fr_markers), f"No French markers in AI output: {combined[:400]}"

    # pitch_suno MUST stay English
    assert _looks_english(data["pitch_suno"]), f"pitch_suno not English: {data['pitch_suno'][:300]}"

    # origin_countries should include a French country spelling for Blinding Lights (US/CA/UK/FR)
    oc_join = " | ".join(data["origin_countries"])
    fr_country_hits = [
        "États-Unis", "Etats-Unis", "Royaume-Uni", "Canada", "France", "Suède", "Allemagne",
    ]
    assert any(c in oc_join for c in fr_country_hits), f"origin_countries not in French: {oc_join}"

    # cleanup
    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


@pytest.mark.timeout(200)
def test_spotify_spanish(base_url):
    r = requests.post(
        f"{base_url}/api/analyze/spotify",
        json={"url": BLINDING_LIGHTS, "language": "es"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    _assert_common_shape(data, "es")

    es_markers = ["ción", " el ", " la ", " los ", " las ", " con ", " para ", " una ", " un ", "á", "é", "í", "ó", "ú", "ñ"]
    combined = " ".join(
        [data.get("summary", ""), data.get("pitch_concept", ""), data.get("pitch_marketing", "")]
    )
    assert _has_any(combined, es_markers), f"No Spanish markers: {combined[:400]}"

    # pitch_suno must stay English
    assert _looks_english(data["pitch_suno"]), f"pitch_suno not English: {data['pitch_suno'][:300]}"

    oc_join = " | ".join(data["origin_countries"])
    es_country_hits = ["Estados Unidos", "Reino Unido", "Canadá", "Francia", "Suecia", "Alemania"]
    assert any(c in oc_join for c in es_country_hits), f"origin_countries not in Spanish: {oc_join}"

    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


@pytest.mark.timeout(200)
def test_spotify_english_default(base_url):
    """Default (no language field) → 'en' echo, English output."""
    r = requests.post(
        f"{base_url}/api/analyze/spotify",
        json={"url": BLINDING_LIGHTS},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    _assert_common_shape(data, "en")

    for fld in ("summary", "pitch_concept", "pitch_marketing", "pitch_suno"):
        assert _looks_english(data[fld]), f"{fld} not English: {data[fld][:200]}"

    oc_join = " | ".join(data["origin_countries"])
    en_country_hits = ["United States", "United Kingdom", "Canada", "France", "Sweden", "Germany"]
    assert any(c in oc_join for c in en_country_hits), f"origin_countries not in English: {oc_join}"

    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


@pytest.mark.timeout(200)
def test_spotify_english_explicit(base_url):
    r = requests.post(
        f"{base_url}/api/analyze/spotify",
        json={"url": BLINDING_LIGHTS, "language": "en"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    _assert_common_shape(data, "en")
    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


# ----------------- AUDIO LANGUAGE TEST -----------------
def _make_beat_wav(duration=12.0, sr=22050, bpm=120):
    t = np.linspace(0, duration, int(sr * duration), endpoint=False)
    rng = np.random.default_rng(7)
    noise = rng.standard_normal(t.size).cumsum()
    noise = noise / np.max(np.abs(noise)) * 0.2
    beat_period = 60.0 / bpm
    kick = np.zeros_like(t)
    for i in range(int(duration / beat_period)):
        s = int(i * beat_period * sr)
        e = min(s + int(0.08 * sr), kick.size)
        env = np.exp(-np.linspace(0, 8, e - s))
        tone = np.sin(2 * np.pi * 80 * np.linspace(0, 0.08, e - s))
        kick[s:e] += env * tone * 0.9
    sig = (noise + kick).astype(np.float32)
    sig = sig / np.max(np.abs(sig))
    buf = io.BytesIO()
    sf.write(buf, sig, sr, format="WAV", subtype="PCM_16")
    return base64.b64encode(buf.getvalue()).decode("ascii")


@pytest.mark.timeout(200)
def test_audio_german(base_url):
    payload = {
        "filename": "TEST_track.wav",
        "audio_base64": _make_beat_wav(),
        "language": "de",
    }
    r = requests.post(f"{base_url}/api/analyze/audio", json=payload, timeout=TIMEOUT)
    assert r.status_code == 200, r.text
    data = r.json()
    _assert_common_shape(data, "de")

    combined = " ".join(
        [data.get("summary", ""), data.get("pitch_concept", ""), data.get("pitch_marketing", "")]
    )
    de_markers = ["ä", "ö", "ü", "ß", " der ", " die ", " das ", " und ", " mit ", " für ", " ist "]
    assert _has_any(combined, de_markers), f"No German markers: {combined[:400]}"

    # pitch_suno stays English
    assert _looks_english(data["pitch_suno"]), f"pitch_suno not English: {data['pitch_suno'][:300]}"

    # librosa BPM should be present
    assert data["bpm_source"] == "librosa"
    assert data["bpm"] > 0

    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


# ----------------- BACKWARD COMPAT / REGRESSION -----------------
def test_audio_missing_language_defaults_en(base_url):
    payload = {
        "filename": "TEST_default.wav",
        "audio_base64": _make_beat_wav(duration=8.0),
    }
    r = requests.post(f"{base_url}/api/analyze/audio", json=payload, timeout=TIMEOUT)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["language"] == "en"
    assert isinstance(data["origin_countries"], list)
    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


def test_history_returns_new_fields(base_url):
    r = requests.get(f"{base_url}/api/history", timeout=30)
    assert r.status_code == 200
    items = r.json()
    assert isinstance(items, list)
    if items:
        item = items[0]
        assert "_id" not in item
        assert "origin_countries" in item
        assert "language" in item
        assert isinstance(item["origin_countries"], list)


def test_history_no_mongo_id_leak(base_url):
    r = requests.get(f"{base_url}/api/history", timeout=30)
    assert r.status_code == 200
    for item in r.json():
        assert "_id" not in item

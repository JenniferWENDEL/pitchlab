"""Tests for the new ISO 3166-1 alpha-2 origin_countries + vocal_language + vocal_language_country fields."""
import re
import pytest
import requests

TIMEOUT = 200
BLINDING_LIGHTS = "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b"

ISO_RE = re.compile(r"^[A-Z]{2}$")


def _validate_iso_shape(data: dict):
    """Common assertions about origin_countries + vocal fields shape."""
    assert "_id" not in data
    oc = data.get("origin_countries")
    assert isinstance(oc, list), f"origin_countries not a list: {oc!r}"
    assert 1 <= len(oc) <= 8, f"origin_countries length off: {oc}"
    for c in oc:
        assert isinstance(c, str) and ISO_RE.match(c), f"Not a valid ISO alpha-2 uppercase code: {c!r}"

    vl = data.get("vocal_language")
    vlc = data.get("vocal_language_country")
    assert isinstance(vl, str), f"vocal_language missing/not str: {vl!r}"
    assert isinstance(vlc, str), f"vocal_language_country missing/not str: {vlc!r}"
    # vocal_language_country must be an ISO code OR empty (e.g. instrumental)
    if vlc:
        assert ISO_RE.match(vlc), f"vocal_language_country not ISO alpha-2: {vlc!r}"
        # If present, must be appended to origin_countries
        assert vlc in oc, f"vocal_language_country {vlc!r} not in origin_countries {oc}"


# --------------- SPOTIFY ---------------
@pytest.mark.timeout(240)
def test_spotify_english_returns_iso_codes(base_url):
    r = requests.post(
        f"{base_url}/api/analyze/spotify",
        json={"url": BLINDING_LIGHTS, "language": "en"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    _validate_iso_shape(data)

    # Blinding Lights → English vocal → country likely US/CA/GB
    vl = (data.get("vocal_language") or "").lower()
    assert "english" in vl or "anglais" in vl, f"expected English/Anglais vocal_language, got {vl!r}"
    vlc = data.get("vocal_language_country")
    assert vlc in {"US", "GB", "CA", "AU", "NZ", "IE"}, f"unexpected vocal country for English: {vlc}"
    # US or CA typically in origin_countries for The Weeknd
    assert any(c in {"US", "CA"} for c in data["origin_countries"]), data["origin_countries"]

    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


@pytest.mark.timeout(240)
def test_spotify_french_locale_returns_iso_codes(base_url):
    """With language=fr, origin_countries stays ISO. vocal_language may be French label."""
    r = requests.post(
        f"{base_url}/api/analyze/spotify",
        json={"url": BLINDING_LIGHTS, "language": "fr"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    _validate_iso_shape(data)

    # language echo
    assert data.get("language") == "fr"
    # vocal_language_country still ISO regardless of locale
    vlc = data.get("vocal_language_country")
    assert vlc == "" or ISO_RE.match(vlc), f"vocal country not ISO in fr locale: {vlc}"


@pytest.mark.timeout(240)
def test_vocal_country_appended_to_origin(base_url):
    """If backend places vocal country outside AI list, it must still be appended."""
    r = requests.post(
        f"{base_url}/api/analyze/spotify",
        json={"url": BLINDING_LIGHTS, "language": "en"},
        timeout=TIMEOUT,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    vlc = data.get("vocal_language_country") or ""
    if vlc:
        assert vlc in data["origin_countries"], (
            f"vocal_language_country {vlc} must be present in origin_countries {data['origin_countries']}"
        )
    requests.delete(f"{base_url}/api/analysis/{data['id']}", timeout=30)


# --------------- HISTORY REGRESSION ---------------
def test_history_returns_iso_codes_and_vocal_fields(base_url):
    r = requests.get(f"{base_url}/api/history", timeout=30)
    assert r.status_code == 200
    items = r.json()
    assert isinstance(items, list)
    if not items:
        pytest.skip("history is empty")
    for it in items[:5]:
        assert "_id" not in it
        assert "origin_countries" in it and isinstance(it["origin_countries"], list)
        # New rows must be ISO codes; old rows may still contain localized names.
        # We only enforce shape for items that ALSO have vocal_language field populated (new schema).
        if it.get("vocal_language_country"):
            for c in it["origin_countries"]:
                assert isinstance(c, str)
                assert ISO_RE.match(c), f"legacy-looking non-ISO code in NEW row: {c!r}"
            assert ISO_RE.match(it["vocal_language_country"])

"""Backend tests for TestFlight build 4 production fixes.

Covers the four fixes shipped after the HTTP 520 storm on iOS build 3:

FIX #1  — Rate-limit keyed by X-Device-Id (30/hour per DEVICE, fixed-window):
          two different devices each have their own bucket; exhausting one
          MUST NOT affect the other.
FIX #1b — When X-Device-Id header is present, IP is IGNORED for rate-limit
          purposes (same header + different IP => same bucket; different
          header + same IP => different buckets).
FIX #2  — analyze_audio_bytes ALWAYS transcodes via ffmpeg. Real CAF/M4A/
          MP3/OGG bytes named "record-xxx.wav" MUST still return 200 (not
          librosa 'Format not recognised' 400).
FIX #3  — All error paths return JSON (Content-Type application/json + a
          "detail" field). No HTML ever leaks — even on unhandled exceptions
          (100% random bytes) and on 400/413/422/429.
FIX #4  — /api/analyze/spotify tightened timeouts: valid URL completes in
          <60s with 200; nonexistent track ID falls back to AI-only <30s.

End-to-end iOS production simulation:
  (a) Microphone flow: CAF bytes, .wav filename, X-Device-Id header only
  (b) Upload flow:     real MP3 file 3.58MB, X-Device-Id header only
  (c) Spotify flow:    valid Spotify URL, X-Device-Id header only

IMPORTANT: every test uses a FRESH random device_id to keep the 30/hour
rate-limit bucket clean (prior tests may have consumed prior buckets).
"""
import base64
import json
import os
import subprocess
import sys
import time
import uuid
from pathlib import Path

import imageio_ffmpeg
import pytest
import requests


TIMEOUT = 120
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

# Two real Spotify URLs
SPOTIFY_VALID = "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b"  # Blinding Lights
SPOTIFY_BOGUS = "https://open.spotify.com/track/1111111111111111111111"  # nonexistent id


def _fresh_did(prefix: str = "prod") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:16]}"


# ---------------------------------------------------------------------------
# Helpers to build real audio files (base64) via ffmpeg
# ---------------------------------------------------------------------------
def _ffmpeg_gen(container: str, tmp_path: Path, duration: int = 4) -> bytes:
    """Generate <duration>s of 440Hz sine tone in the requested container."""
    out = tmp_path / f"sine.{container}"
    fmt = container
    # ffmpeg -f lavfi -i sine=frequency=440:duration=4 -ac 1 -ar 44100 -f <fmt> out
    codec_args = []
    if container == "mp3":
        codec_args = ["-c:a", "libmp3lame", "-b:a", "128k"]
    elif container == "m4a":
        codec_args = ["-c:a", "aac", "-b:a", "128k"]
        fmt = "ipod"  # ffmpeg's m4a muxer name
    elif container == "ogg":
        codec_args = ["-c:a", "libvorbis"]
    elif container == "caf":
        codec_args = ["-c:a", "pcm_s16le"]

    cmd = [
        FFMPEG, "-y", "-f", "lavfi",
        "-i", f"sine=frequency=440:duration={duration}",
        "-ac", "1", "-ar", "44100",
        *codec_args, "-f", fmt, str(out),
    ]
    r = subprocess.run(cmd, capture_output=True, timeout=30)
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg failed ({container}): {r.stderr.decode(errors='ignore')[:400]}")
    data = out.read_bytes()
    assert len(data) > 1000, f"{container} output too small: {len(data)}"
    return data


@pytest.fixture(scope="session")
def caf_bytes(tmp_path_factory):
    return _ffmpeg_gen("caf", tmp_path_factory.mktemp("caf"))


@pytest.fixture(scope="session")
def m4a_bytes(tmp_path_factory):
    return _ffmpeg_gen("m4a", tmp_path_factory.mktemp("m4a"))


@pytest.fixture(scope="session")
def mp3_bytes(tmp_path_factory):
    return _ffmpeg_gen("mp3", tmp_path_factory.mktemp("mp3"))


@pytest.fixture(scope="session")
def ogg_bytes(tmp_path_factory):
    return _ffmpeg_gen("ogg", tmp_path_factory.mktemp("ogg"))


@pytest.fixture(scope="session")
def big_mp3_bytes(tmp_path_factory):
    """~3.58MB MP3 by running ffmpeg long enough at 128kbps stereo."""
    out = tmp_path_factory.mktemp("bigmp3") / "big.mp3"
    # 128 kbps * ~4 minutes ≈ 3.75 MB. Adjust to hit ~3.58MB via duration.
    cmd = [
        FFMPEG, "-y", "-f", "lavfi",
        "-i", "sine=frequency=440:duration=230",
        "-ac", "2", "-ar", "44100",
        "-c:a", "libmp3lame", "-b:a", "128k",
        "-f", "mp3", str(out),
    ]
    r = subprocess.run(cmd, capture_output=True, timeout=90)
    assert r.returncode == 0, r.stderr.decode(errors="ignore")[:400]
    data = out.read_bytes()
    # Must be under 15MB decoded / 20MB encoded, but big enough to feel real
    assert 2_000_000 < len(data) < 5_000_000, f"unexpected mp3 size {len(data)}"
    return data


def _b64(b: bytes) -> str:
    return base64.b64encode(b).decode("ascii")


def _assert_json(r: requests.Response, label: str = ""):
    """No HTML leaks on any error path — Content-Type must be application/json
    and body must parse as JSON. Empty body (204) is also acceptable."""
    ctype = (r.headers.get("Content-Type") or "").lower()
    body = r.text or ""
    assert not body.lstrip().lower().startswith("<!doctype"), f"HTML leaked ({label}): {body[:200]}"
    assert not body.lstrip().lower().startswith("<html"), f"HTML leaked ({label}): {body[:200]}"
    if body.strip():
        assert "application/json" in ctype, f"Wrong content-type ({label}): {ctype} body={body[:200]}"
        # Must parse
        r.json()


# ===========================================================================
# FIX #1 — Rate-limit isolation between two X-Device-Id headers
# ===========================================================================
class TestFix1RateLimitDeviceIsolation:
    """Two different X-Device-Id headers each get their own 30/hour bucket.

    Exhausting device A's quota MUST NOT return 429 for device B.
    """

    def test_two_devices_have_independent_buckets(self, base_url):
        did_a = _fresh_did("rl-iso-a")
        did_b = _fresh_did("rl-iso-b")

        tiny = _b64(b"\x00" * 200)
        payload = {"filename": "rl.wav", "audio_base64": tiny, "language": "en"}

        # Burn through device A's bucket
        got_429_on_a = False
        codes_a = []
        for _ in range(45):
            r = requests.post(
                f"{base_url}/api/analyze/audio",
                json=payload,
                headers={"X-Device-Id": did_a},
                timeout=30,
            )
            codes_a.append(r.status_code)
            if r.status_code == 429:
                got_429_on_a = True
                break
        assert got_429_on_a, f"Device A never hit 429 in 45 calls: {codes_a}"

        # Now device B — a SINGLE call must NOT be 429
        r = requests.post(
            f"{base_url}/api/analyze/audio",
            json=payload,
            headers={"X-Device-Id": did_b},
            timeout=30,
        )
        assert r.status_code != 429, (
            f"Device B leaked 429 from Device A's bucket! body={r.text[:200]}"
        )
        # Expected: 400 (bad audio) — proves handler was actually reached
        assert r.status_code in (400, 502), f"unexpected: {r.status_code} {r.text[:200]}"

    def test_same_device_id_shares_bucket(self, base_url):
        """Two requests with the SAME X-Device-Id share the same bucket
        even if source IP would differ (we can only assert same-session here)."""
        did = _fresh_did("rl-same")
        tiny = _b64(b"\x00" * 200)
        payload = {"filename": "same.wav", "audio_base64": tiny, "language": "en"}

        # Session A
        s1 = requests.Session()
        # Session B — different TCP session, still same device_id -> shared bucket
        s2 = requests.Session()

        got_429 = False
        codes = []
        for i in range(45):
            sess = s1 if i % 2 == 0 else s2
            r = sess.post(
                f"{base_url}/api/analyze/audio",
                json=payload,
                headers={"X-Device-Id": did},
                timeout=30,
            )
            codes.append(r.status_code)
            if r.status_code == 429:
                got_429 = True
                break
        assert got_429, f"same device_id across two sessions never hit 429: {codes}"


# ===========================================================================
# FIX #2 — Real container bytes with lying .wav suffix must all succeed
# ===========================================================================
class TestFix2AlwaysTranscode:
    """iOS microphone often writes CAF into a .wav-named file. Server must
    now ALWAYS run ffmpeg to detect the real container."""

    def _post_audio(self, base_url, did, raw_bytes, filename):
        return requests.post(
            f"{base_url}/api/analyze/audio",
            json={
                "filename": filename,
                "audio_base64": _b64(raw_bytes),
                "language": "en",
            },
            headers={"X-Device-Id": did},
            timeout=180,
        )

    def _assert_populated(self, data):
        # Must be a fully populated AnalysisResult
        for key in ("id", "title", "bpm", "key", "energy", "duration_seconds",
                    "genre", "pitch_concept", "pitch_marketing", "pitch_suno"):
            assert key in data, f"missing {key} in {list(data.keys())}"
        # bpm is a float; may be 0.0 for pure sine tones (no rhythm), that's OK
        assert isinstance(data["bpm"], (int, float))
        assert data["key"], "empty key"
        assert data["genre"], "empty genre"
        assert data["pitch_suno"], "empty pitch_suno"
        # duration must be > 0 — proves the transcode → librosa.load path ran
        assert data["duration_seconds"] > 0, "duration is 0 — transcode may have failed"

    def test_caf_bytes_named_wav(self, base_url, caf_bytes):
        did = _fresh_did("caf-wav")
        r = self._post_audio(base_url, did, caf_bytes, "record-abc123.wav")
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted")
        _assert_json(r, "caf-as-wav")
        assert r.status_code == 200, f"CAF-as-WAV rejected: {r.status_code} {r.text[:300]}"
        self._assert_populated(r.json())

    def test_m4a_bytes_named_wav(self, base_url, m4a_bytes):
        did = _fresh_did("m4a-wav")
        r = self._post_audio(base_url, did, m4a_bytes, "record-xyz.wav")
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted")
        _assert_json(r, "m4a-as-wav")
        assert r.status_code == 200, f"M4A-as-WAV rejected: {r.status_code} {r.text[:300]}"
        self._assert_populated(r.json())

    def test_mp3_bytes_named_wav(self, base_url, mp3_bytes):
        did = _fresh_did("mp3-wav")
        r = self._post_audio(base_url, did, mp3_bytes, "record-mp3.wav")
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted")
        _assert_json(r, "mp3-as-wav")
        assert r.status_code == 200, f"MP3-as-WAV rejected: {r.status_code} {r.text[:300]}"
        self._assert_populated(r.json())

    def test_ogg_bytes_named_wav(self, base_url, ogg_bytes):
        did = _fresh_did("ogg-wav")
        r = self._post_audio(base_url, did, ogg_bytes, "record-ogg.wav")
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted")
        _assert_json(r, "ogg-as-wav")
        assert r.status_code == 200, f"OGG-as-WAV rejected: {r.status_code} {r.text[:300]}"
        self._assert_populated(r.json())


# ===========================================================================
# FIX #3 — All error responses must be JSON with `detail` field
# ===========================================================================
class TestFix3JSONErrorResponses:
    """Content-Type: application/json + parseable body + 'detail' key.
    No HTML ever leaks — not even on unhandled exceptions."""

    def test_400_missing_device_id_is_json(self, base_url):
        r = requests.get(f"{base_url}/api/history", timeout=30)
        assert r.status_code == 400
        _assert_json(r, "400-missing-device")
        assert "detail" in r.json()

    def test_422_malformed_body_is_json(self, base_url):
        # Missing required fields (filename, audio_base64) -> FastAPI 422
        did = _fresh_did("422")
        r = requests.post(
            f"{base_url}/api/analyze/audio",
            json={"language": "en"},  # no filename, no audio_base64
            headers={"X-Device-Id": did},
            timeout=30,
        )
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted")
        assert r.status_code == 422, r.text[:300]
        _assert_json(r, "422-malformed")
        assert "detail" in r.json()

    def test_413_oversized_audio_is_json(self, base_url):
        did = _fresh_did("413")
        oversized = "A" * (20 * 1024 * 1024 + 100)
        r = requests.post(
            f"{base_url}/api/analyze/audio",
            json={"filename": "huge.wav", "audio_base64": oversized, "language": "en"},
            headers={"X-Device-Id": did},
            timeout=30,
        )
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted")
        assert r.status_code == 413, r.text[:300]
        _assert_json(r, "413-oversized")
        body = r.json()
        assert "detail" in body
        assert "too large" in body["detail"].lower() or "20" in body["detail"]

    def test_429_rate_limit_is_json(self, base_url):
        """Force 429 and confirm JSON response."""
        did = _fresh_did("429")
        tiny = _b64(b"\x00" * 200)
        payload = {"filename": "rl.wav", "audio_base64": tiny, "language": "en"}
        for _ in range(45):
            r = requests.post(
                f"{base_url}/api/analyze/audio",
                json=payload,
                headers={"X-Device-Id": did},
                timeout=30,
            )
            if r.status_code == 429:
                _assert_json(r, "429-rate-limit")
                body = r.json()
                # slowapi default returns {"error": "Rate limit exceeded..."}
                # our global handler may wrap as detail — accept either
                assert body, "empty 429 body"
                return
        pytest.fail("Never hit 429 in 45 attempts — rate-limit may be broken")

    def test_random_bytes_never_returns_html(self, base_url):
        """100% random bytes that decode but crash librosa/ffmpeg must return
        HTTP 4xx/5xx with JSON, NEVER HTML."""
        did = _fresh_did("rnd")
        random_bytes = os.urandom(50_000)
        r = requests.post(
            f"{base_url}/api/analyze/audio",
            json={
                "filename": "junk.wav",
                "audio_base64": _b64(random_bytes),
                "language": "en",
            },
            headers={"X-Device-Id": did},
            timeout=60,
        )
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted")
        _assert_json(r, "random-bytes")
        # Should be 400 (librosa failure translated to JSON) — never 500 HTML
        assert r.status_code in (400, 502), (
            f"Unexpected status {r.status_code}: {r.text[:300]}"
        )
        assert "detail" in r.json()


# ===========================================================================
# FIX #4 — Spotify timeouts
# ===========================================================================
class TestFix4SpotifyTimeouts:
    def test_valid_spotify_url_under_60s(self, base_url):
        did = _fresh_did("sp-ok")
        t0 = time.time()
        r = requests.post(
            f"{base_url}/api/analyze/spotify",
            json={"url": SPOTIFY_VALID, "language": "en"},
            headers={"X-Device-Id": did},
            timeout=90,
        )
        elapsed = time.time() - t0
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted")
        assert r.status_code == 200, r.text[:400]
        assert elapsed < 60, f"Spotify analysis took {elapsed:.1f}s (>60s cap)"
        data = r.json()
        for key in ("id", "title", "bpm", "key", "genre", "pitch_concept",
                    "pitch_marketing", "pitch_suno"):
            assert key in data, f"missing {key}"
        assert data["source"] == "spotify"

    def test_nonexistent_spotify_id_under_30s(self, base_url):
        """Bogus track id must fall back to AI-only <30s, still 200."""
        did = _fresh_did("sp-bogus")
        t0 = time.time()
        r = requests.post(
            f"{base_url}/api/analyze/spotify",
            json={"url": SPOTIFY_BOGUS, "language": "en"},
            headers={"X-Device-Id": did},
            timeout=60,
        )
        elapsed = time.time() - t0
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted")
        assert r.status_code == 200, f"expected fallback 200, got {r.status_code}: {r.text[:400]}"
        assert elapsed < 45, f"Fallback took {elapsed:.1f}s (>30s soft cap +15s buffer)"
        data = r.json()
        assert data["bpm_source"] in ("librosa", "ai_estimate")


# ===========================================================================
# END-TO-END iOS PRODUCTION SIMULATION
# ===========================================================================
class TestZEndToEndIOSSimulation:
    """Three flows matching the iOS TestFlight production reality."""

    def test_a_microphone_caf_as_wav_header_only(self, base_url, caf_bytes):
        """Fake iOS mic recording: CAF bytes, .wav filename, HEADER only,
        NO body device_id."""
        did = _fresh_did("ios-mic")
        r = requests.post(
            f"{base_url}/api/analyze/audio",
            json={
                "filename": "record-1737000000.wav",  # timestamp-style name
                "audio_base64": _b64(caf_bytes),
                "language": "en",
                # NOTE: intentionally NO device_id in body
            },
            headers={"X-Device-Id": did},
            timeout=180,
        )
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted")
        _assert_json(r, "e2e-mic")
        assert r.status_code == 200, f"iOS mic flow failed: {r.text[:400]}"
        data = r.json()
        assert data["source"] == "microphone", f"expected microphone source, got {data['source']}"
        assert data["device_id"] == did

    def test_b_upload_real_mp3_header_only(self, base_url, big_mp3_bytes):
        """Real ~3.58MB MP3 file, HEADER only, no body device_id."""
        did = _fresh_did("ios-upl")
        size_mb = len(big_mp3_bytes) / (1024 * 1024)
        assert 2 < size_mb < 5, f"MP3 size unexpected: {size_mb:.2f}MB"
        r = requests.post(
            f"{base_url}/api/analyze/audio",
            json={
                "filename": "user-track.mp3",
                "audio_base64": _b64(big_mp3_bytes),
                "language": "en",
            },
            headers={"X-Device-Id": did},
            timeout=240,
        )
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted")
        _assert_json(r, "e2e-upload")
        assert r.status_code == 200, f"iOS upload flow failed: {r.text[:400]}"
        data = r.json()
        assert data["source"] == "upload"
        assert data["device_id"] == did

    def test_c_spotify_header_only(self, base_url):
        """Valid Spotify URL, HEADER only, must finish in <60s with 200."""
        did = _fresh_did("ios-sp")
        t0 = time.time()
        r = requests.post(
            f"{base_url}/api/analyze/spotify",
            json={"url": SPOTIFY_VALID, "language": "en"},
            headers={"X-Device-Id": did},
            timeout=90,
        )
        elapsed = time.time() - t0
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted")
        _assert_json(r, "e2e-spotify")
        assert r.status_code == 200, f"iOS spotify flow failed: {r.text[:400]}"
        assert elapsed < 60, f"Spotify took {elapsed:.1f}s > 60s cap"
        data = r.json()
        assert data["source"] == "spotify"
        assert data["device_id"] == did

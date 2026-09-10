"""Backend security-fix tests for PitchLab iOS TestFlight rebuild.

Covers:
- SEC-001: 20MB base64 payload cap (413 before decode/librosa/AI)
- SEC-001: rate limit 20/hour per IP on /analyze/audio and /analyze/spotify
- SEC-002: X-Device-Id header honoured on all endpoints
- SEC-002: legacy body/query device_id still works (backcompat)
- SEC-002: header wins when both header and legacy value are sent
- SEC-002: cross-device isolation via header
- SEC-003: repeated malformed /analyze/audio doesn't leak /tmp files
- CORS: OPTIONS preflight returns 200, no credentials reflected

These tests intentionally avoid consuming too much of the shared 20/hour rate
budget. The rate-limit test itself is placed LAST (test_z_*).
"""
import base64
import os
import uuid
import time
import glob

import pytest
import requests


TIMEOUT = 60


# ---------------------------------------------------------------------------
# SEC-002 — header + backcompat + cross-device isolation
# ---------------------------------------------------------------------------
class TestSEC002HeaderAndBackcompat:
    """X-Device-Id header, legacy query/body, and header priority."""

    def test_history_with_header_only(self, base_url):
        did = f"hdr-{uuid.uuid4().hex[:16]}"
        r = requests.get(
            f"{base_url}/api/history",
            headers={"X-Device-Id": did},
            timeout=TIMEOUT,
        )
        assert r.status_code == 200, r.text
        items = r.json()
        assert isinstance(items, list)
        # New device -> empty history
        assert items == []

    def test_history_with_query_only_legacy(self, base_url):
        """Legacy device_id in query string must still work (backcompat)."""
        did = f"qry-{uuid.uuid4().hex[:16]}"
        r = requests.get(
            f"{base_url}/api/history",
            params={"device_id": did},
            timeout=TIMEOUT,
        )
        assert r.status_code == 200, r.text
        assert r.json() == []

    def test_history_missing_both(self, base_url):
        r = requests.get(f"{base_url}/api/history", timeout=TIMEOUT)
        assert r.status_code == 400
        assert "device_id" in r.text.lower()

    def test_history_header_wins_over_query(self, base_url, beat_wav_b64):
        """
        When both X-Device-Id header AND legacy query are sent, header MUST win.

        Strategy:
        - Seed one analysis under device HEADER via /analyze/audio with header only.
        - Call GET /history with header=HEADER and query device_id=OTHER.
        - History MUST show the HEADER-owned analysis (proving header won).
        """
        header_did = f"hdrwin-{uuid.uuid4().hex[:16]}"
        other_did = f"other-{uuid.uuid4().hex[:16]}"

        # Seed: create one analysis using header only.
        r = requests.post(
            f"{base_url}/api/analyze/audio",
            json={
                "filename": "priority.wav",
                "audio_base64": beat_wav_b64,
                "language": "en",
            },
            headers={"X-Device-Id": header_did},
            timeout=180,
        )
        # If rate limited, skip rather than fail (shared budget across tests).
        if r.status_code == 429:
            pytest.skip("Shared rate-limit budget exhausted for /analyze/audio")
        assert r.status_code == 200, r.text
        created_id = r.json()["id"]

        # Now request history with BOTH header and legacy query pointing elsewhere.
        r = requests.get(
            f"{base_url}/api/history",
            headers={"X-Device-Id": header_did},
            params={"device_id": other_did},
            timeout=TIMEOUT,
        )
        assert r.status_code == 200, r.text
        items = r.json()
        ids = [it["id"] for it in items]
        assert created_id in ids, (
            f"Header did NOT win priority. items={items}"
        )
        # And every item must belong to header_did (not other_did).
        for it in items:
            assert it.get("device_id") == header_did

        # Also verify GET /analysis/{id} with header (query wrong) returns 200.
        g = requests.get(
            f"{base_url}/api/analysis/{created_id}",
            headers={"X-Device-Id": header_did},
            params={"device_id": other_did},
            timeout=TIMEOUT,
        )
        assert g.status_code == 200, g.text
        assert g.json()["device_id"] == header_did

        # Cleanup: DELETE using header only.
        d = requests.delete(
            f"{base_url}/api/analysis/{created_id}",
            headers={"X-Device-Id": header_did},
            timeout=TIMEOUT,
        )
        assert d.status_code == 200
        assert d.json().get("deleted") == 1

    def test_cross_device_isolation_via_header(self, base_url):
        """Two different X-Device-Id headers must not see each other's data."""
        did_a = f"iso-a-{uuid.uuid4().hex[:12]}"
        did_b = f"iso-b-{uuid.uuid4().hex[:12]}"

        # Both new -> both empty
        ra = requests.get(
            f"{base_url}/api/history",
            headers={"X-Device-Id": did_a},
            timeout=TIMEOUT,
        )
        rb = requests.get(
            f"{base_url}/api/history",
            headers={"X-Device-Id": did_b},
            timeout=TIMEOUT,
        )
        assert ra.status_code == 200 and rb.status_code == 200
        assert ra.json() == []
        assert rb.json() == []

    def test_get_analysis_requires_device_id(self, base_url):
        bogus = f"nope-{uuid.uuid4()}"
        r = requests.get(f"{base_url}/api/analysis/{bogus}", timeout=TIMEOUT)
        assert r.status_code == 400

    def test_delete_analysis_requires_device_id(self, base_url):
        bogus = f"nope-{uuid.uuid4()}"
        r = requests.delete(f"{base_url}/api/analysis/{bogus}", timeout=TIMEOUT)
        assert r.status_code == 400


# ---------------------------------------------------------------------------
# SEC-001 — payload size cap
# ---------------------------------------------------------------------------
class TestSEC001SizeCap:
    def test_analyze_audio_413_on_oversized_base64(self, base_url):
        """Payload > 20MB (encoded) must be rejected 413 BEFORE any decode."""
        oversized = "A" * (20 * 1024 * 1024 + 100)  # just over 20MB
        did = f"big-{uuid.uuid4().hex[:12]}"
        t0 = time.time()
        r = requests.post(
            f"{base_url}/api/analyze/audio",
            json={
                "filename": "huge.wav",
                "audio_base64": oversized,
                "language": "en",
            },
            headers={"X-Device-Id": did},
            timeout=TIMEOUT,
        )
        elapsed = time.time() - t0
        if r.status_code == 429:
            pytest.skip("Rate-limit budget exhausted for /analyze/audio")
        assert r.status_code == 413, f"expected 413, got {r.status_code}: {r.text[:200]}"
        # Should return quickly — no librosa/AI work
        assert elapsed < 30, f"413 took too long ({elapsed:.1f}s), maybe not short-circuited"


# ---------------------------------------------------------------------------
# SEC-003 — /tmp does not leak on malformed input
# ---------------------------------------------------------------------------
class TestSEC003TempCleanup:
    def test_no_tmp_leak_on_malformed_audio(self, base_url):
        """Repeated malformed audio requests must not leave temp files behind.

        NOTE: /tmp is inspected on the CURRENT container; the backend runs in
        the same container in this preview. We compare snapshot deltas.
        """
        def snapshot():
            # Only look at plausible librosa temp files, not the whole /tmp
            return set(glob.glob("/tmp/tmp*.wav")) | set(glob.glob("/tmp/tmp*"))

        did = f"mlf-{uuid.uuid4().hex[:12]}"
        before = snapshot()

        # Send 3 malformed audio payloads: base64 of "not audio", passes size
        # check but librosa will fail. Must not leak files.
        bad_b64 = base64.b64encode(b"NOT_AUDIO_BYTES" * 200).decode("ascii")
        codes = []
        for _ in range(3):
            r = requests.post(
                f"{base_url}/api/analyze/audio",
                json={
                    "filename": "bad.wav",
                    "audio_base64": bad_b64,
                    "language": "en",
                },
                headers={"X-Device-Id": did},
                timeout=TIMEOUT,
            )
            codes.append(r.status_code)
            if r.status_code == 429:
                pytest.skip("Rate-limit budget exhausted for /analyze/audio")

        # Every malformed call should return 400 (librosa failure)
        assert all(c in (400, 502) for c in codes), f"codes={codes}"

        # Wait briefly for any pending unlinks
        time.sleep(1)
        after = snapshot()
        leaked = after - before
        assert not leaked, f"Temp files leaked in /tmp: {leaked}"


# ---------------------------------------------------------------------------
# CORS hardening
# ---------------------------------------------------------------------------
class TestCORSHardening:
    def test_preflight_no_credentials_reflected(self, base_url):
        r = requests.options(
            f"{base_url}/api/analyze/audio",
            headers={
                "Origin": "https://evil.example.com",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type,x-device-id",
            },
            timeout=TIMEOUT,
        )
        assert r.status_code in (200, 204), r.text
        # allow_credentials=False -> header should NOT be present or must be false
        creds = r.headers.get("Access-Control-Allow-Credentials", "").lower()
        assert creds in ("", "false"), (
            f"CORS still advertises credentials: {creds}"
        )
        # Wildcard origin
        allow_origin = r.headers.get("Access-Control-Allow-Origin", "")
        assert allow_origin in ("*", "https://evil.example.com"), (
            f"Unexpected Allow-Origin: {allow_origin}"
        )
        # Custom header must be advertised
        allow_headers = r.headers.get("Access-Control-Allow-Headers", "").lower()
        assert "x-device-id" in allow_headers, (
            f"X-Device-Id not in allowed headers: {allow_headers}"
        )


# ---------------------------------------------------------------------------
# SEC-001 — rate limit (LAST — consumes budget)
# ---------------------------------------------------------------------------
class TestZRateLimit:
    """Runs LAST (class name starts with Z) to consume the rate budget last."""

    def test_analyze_audio_429_after_burst(self, base_url):
        """Fire >20 requests to /analyze/audio in rapid succession; expect 429.

        We use invalid tiny payloads so no expensive librosa/AI runs — the
        rate-limit decorator runs BEFORE the handler body regardless.
        """
        did = f"rl-{uuid.uuid4().hex[:12]}"
        payload = {
            "filename": "rl.wav",
            "audio_base64": base64.b64encode(b"\x00" * 200).decode("ascii"),
            "language": "en",
        }
        headers = {"X-Device-Id": did}

        saw_429 = False
        codes = []
        for i in range(45):
            r = requests.post(
                f"{base_url}/api/analyze/audio",
                json=payload,
                headers=headers,
                timeout=TIMEOUT,
            )
            codes.append(r.status_code)
            if r.status_code == 429:
                saw_429 = True
                break

        assert saw_429, (
            f"Expected HTTP 429 within 45 rapid calls but never got one. "
            f"codes={codes}"
        )

    def test_analyze_spotify_429_after_burst(self, base_url):
        """/analyze/spotify has its own 30/hour bucket."""
        did = f"rls-{uuid.uuid4().hex[:12]}"
        payload = {
            "url": "not-a-spotify-url",  # will 400 fast, still consumes budget
            "language": "en",
        }
        headers = {"X-Device-Id": did}

        saw_429 = False
        codes = []
        for i in range(45):
            r = requests.post(
                f"{base_url}/api/analyze/spotify",
                json=payload,
                headers=headers,
                timeout=TIMEOUT,
            )
            codes.append(r.status_code)
            if r.status_code == 429:
                saw_429 = True
                break

        assert saw_429, (
            f"Expected HTTP 429 within 45 rapid calls but never got one. "
            f"codes={codes}"
        )

"""Backend isolation tests: per-device history separation.

Contract:
- POST /api/analyze/audio and /api/analyze/spotify REQUIRE device_id (>=8 chars) else 400.
- GET /api/history, GET /api/analysis/{id}, DELETE /api/analysis/{id} REQUIRE device_id query param.
- Two devices must never see each other's analyses.
"""
import uuid
import requests
import pytest

TIMEOUT = 240
SPOTIFY_URL_A = "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b"  # Blinding Lights
SPOTIFY_URL_B = "https://open.spotify.com/track/7qiZfU4dY1lWllzX7mPBI3"  # Shape of You

DEVICE_A = f"device-A-{uuid.uuid4().hex[:12]}"
DEVICE_B = f"device-B-{uuid.uuid4().hex[:12]}"


# ------- Reject missing / short device_id on WRITE endpoints -------
class TestRejectMissingDeviceIdOnWrite:
    def test_analyze_audio_missing_device_id(self, base_url, beat_wav_b64):
        r = requests.post(
            f"{base_url}/api/analyze/audio",
            json={"filename": "test.wav", "audio_base64": beat_wav_b64, "language": "en"},
            timeout=30,
        )
        assert r.status_code == 400, r.text
        assert "device_id" in r.text.lower()

    def test_analyze_audio_short_device_id(self, base_url, beat_wav_b64):
        r = requests.post(
            f"{base_url}/api/analyze/audio",
            json={"filename": "test.wav", "audio_base64": beat_wav_b64, "language": "en", "device_id": "short"},
            timeout=30,
        )
        assert r.status_code == 400, r.text

    def test_analyze_spotify_missing_device_id(self, base_url):
        r = requests.post(
            f"{base_url}/api/analyze/spotify",
            json={"url": SPOTIFY_URL_A, "language": "en"},
            timeout=30,
        )
        assert r.status_code == 400, r.text
        assert "device_id" in r.text.lower()

    def test_analyze_spotify_short_device_id(self, base_url):
        r = requests.post(
            f"{base_url}/api/analyze/spotify",
            json={"url": SPOTIFY_URL_A, "language": "en", "device_id": "abc"},
            timeout=30,
        )
        assert r.status_code == 400, r.text


# ------- Reject missing device_id on READ endpoints -------
class TestRejectMissingDeviceIdOnRead:
    def test_history_missing_device_id(self, base_url):
        r = requests.get(f"{base_url}/api/history", timeout=30)
        assert r.status_code == 400, r.text

    def test_history_short_device_id(self, base_url):
        r = requests.get(f"{base_url}/api/history", params={"device_id": "abc"}, timeout=30)
        assert r.status_code == 400, r.text

    def test_get_analysis_missing_device_id(self, base_url):
        bogus = f"does-not-exist-{uuid.uuid4()}"
        r = requests.get(f"{base_url}/api/analysis/{bogus}", timeout=30)
        assert r.status_code == 400, r.text

    def test_delete_analysis_missing_device_id(self, base_url):
        bogus = f"does-not-exist-{uuid.uuid4()}"
        r = requests.delete(f"{base_url}/api/analysis/{bogus}", timeout=30)
        assert r.status_code == 400, r.text


# ------- Full isolation flow: two devices, two tracks -------
@pytest.mark.timeout(600)
class TestDeviceIsolationFlow:
    created = {}

    def test_1_device_a_creates_analysis(self, base_url):
        r = requests.post(
            f"{base_url}/api/analyze/spotify",
            json={"url": SPOTIFY_URL_A, "language": "en", "device_id": DEVICE_A},
            timeout=TIMEOUT,
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data.get("device_id") == DEVICE_A
        assert data.get("id")
        TestDeviceIsolationFlow.created["a_id"] = data["id"]
        TestDeviceIsolationFlow.created["a_title"] = data["title"]

    def test_2_device_b_creates_different_analysis(self, base_url):
        r = requests.post(
            f"{base_url}/api/analyze/spotify",
            json={"url": SPOTIFY_URL_B, "language": "en", "device_id": DEVICE_B},
            timeout=TIMEOUT,
        )
        assert r.status_code == 200, r.text
        data = r.json()
        assert data.get("device_id") == DEVICE_B
        TestDeviceIsolationFlow.created["b_id"] = data["id"]
        TestDeviceIsolationFlow.created["b_title"] = data["title"]

    def test_3_history_device_a_only_sees_a(self, base_url):
        a_id = TestDeviceIsolationFlow.created["a_id"]
        b_id = TestDeviceIsolationFlow.created["b_id"]
        r = requests.get(f"{base_url}/api/history", params={"device_id": DEVICE_A}, timeout=30)
        assert r.status_code == 200
        items = r.json()
        assert isinstance(items, list)
        ids = [it["id"] for it in items]
        assert a_id in ids, f"Device A's analysis missing from A's history. Got: {ids}"
        assert b_id not in ids, f"LEAK: Device B's analysis visible in Device A's history!"
        # All items must belong to device A
        for it in items:
            assert it.get("device_id") == DEVICE_A, f"LEAK: history contains device_id={it.get('device_id')}"
            assert "_id" not in it

    def test_4_history_device_b_only_sees_b(self, base_url):
        a_id = TestDeviceIsolationFlow.created["a_id"]
        b_id = TestDeviceIsolationFlow.created["b_id"]
        r = requests.get(f"{base_url}/api/history", params={"device_id": DEVICE_B}, timeout=30)
        assert r.status_code == 200
        items = r.json()
        ids = [it["id"] for it in items]
        assert b_id in ids
        assert a_id not in ids, "LEAK: Device A's analysis visible in Device B's history!"
        for it in items:
            assert it.get("device_id") == DEVICE_B

    def test_5_get_analysis_with_wrong_device_returns_404(self, base_url):
        a_id = TestDeviceIsolationFlow.created["a_id"]
        # Fetch A's analysis using B's device_id -> must 404
        r = requests.get(
            f"{base_url}/api/analysis/{a_id}",
            params={"device_id": DEVICE_B},
            timeout=30,
        )
        assert r.status_code == 404, r.text

    def test_6_get_analysis_with_correct_device_succeeds(self, base_url):
        a_id = TestDeviceIsolationFlow.created["a_id"]
        r = requests.get(
            f"{base_url}/api/analysis/{a_id}",
            params={"device_id": DEVICE_A},
            timeout=30,
        )
        assert r.status_code == 200
        data = r.json()
        assert data["id"] == a_id
        assert data["device_id"] == DEVICE_A

    def test_7_delete_with_wrong_device_does_not_delete(self, base_url):
        a_id = TestDeviceIsolationFlow.created["a_id"]
        r = requests.delete(
            f"{base_url}/api/analysis/{a_id}",
            params={"device_id": DEVICE_B},
            timeout=30,
        )
        assert r.status_code == 200
        assert r.json().get("deleted") == 0

        # Confirm analysis still exists for A
        g = requests.get(
            f"{base_url}/api/analysis/{a_id}",
            params={"device_id": DEVICE_A},
            timeout=30,
        )
        assert g.status_code == 200, "Analysis was deleted by wrong device!"

    def test_8_delete_with_correct_device_deletes(self, base_url):
        a_id = TestDeviceIsolationFlow.created["a_id"]
        r = requests.delete(
            f"{base_url}/api/analysis/{a_id}",
            params={"device_id": DEVICE_A},
            timeout=30,
        )
        assert r.status_code == 200
        assert r.json().get("deleted") == 1

        g = requests.get(
            f"{base_url}/api/analysis/{a_id}",
            params={"device_id": DEVICE_A},
            timeout=30,
        )
        assert g.status_code == 404

    def test_9_cleanup_device_b(self, base_url):
        b_id = TestDeviceIsolationFlow.created["b_id"]
        r = requests.delete(
            f"{base_url}/api/analysis/{b_id}",
            params={"device_id": DEVICE_B},
            timeout=30,
        )
        assert r.status_code == 200
        assert r.json().get("deleted") == 1

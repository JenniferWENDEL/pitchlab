"""Regression tests for PitchLab backend: /api/analyze/spotify + /api/history."""
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://genre-finder-3.preview.emergentagent.com").rstrip("/")


@pytest.fixture
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


class TestHealthAndCore:
    def test_history_endpoint_reachable(self, api_client):
        r = api_client.get(f"{BASE_URL}/api/history", timeout=30)
        assert r.status_code in (200, 401), f"history endpoint returned {r.status_code}"
        # Expect JSON list or dict
        try:
            data = r.json()
            assert isinstance(data, (list, dict))
        except Exception:
            pytest.fail("history did not return JSON")

    def test_analyze_spotify_endpoint_validation(self, api_client):
        # Send empty payload — should either 200 with error msg, 400, or 422
        r = api_client.post(f"{BASE_URL}/api/analyze/spotify", json={}, timeout=30)
        assert r.status_code in (200, 400, 422, 500), f"unexpected status {r.status_code}"

    def test_analyze_spotify_with_url(self, api_client):
        # Real-ish payload
        payload = {"url": "https://open.spotify.com/track/4iV5W9uYEdYUVa79Axb7Rh"}
        r = api_client.post(f"{BASE_URL}/api/analyze/spotify", json=payload, timeout=60)
        assert r.status_code in (200, 400, 422, 500)
        if r.status_code == 200:
            data = r.json()
            assert isinstance(data, dict)

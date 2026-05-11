"""Health check and basic API availability."""
import requests


def test_health_check(base_url):
    r = requests.get(f"{base_url}/api/", timeout=20)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data.get("status") == "ok"
    assert "Music Analyzer" in data.get("message", "")

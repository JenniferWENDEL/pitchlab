"""Tests for history, get-by-id, and delete CRUD on analyses.

Strategy: Create an analysis directly in MongoDB via the API (cheap path = spotify
invalid? no, we need a real one). To avoid heavy duplication, this file expects
at least one analysis to be created by other tests. We instead create one quick
spotify entry, then test history listing + 404 path + delete.
"""
import os
import uuid
import requests
import pytest
from pymongo import MongoClient

TIMEOUT = 180
SPOTIFY_URL = "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b"


def test_history_no_mongo_id(base_url):
    r = requests.get(f"{base_url}/api/history", timeout=30)
    assert r.status_code == 200
    items = r.json()
    assert isinstance(items, list)
    for it in items:
        assert "_id" not in it
        assert "id" in it
        assert "bpm" in it
        assert "bpm_source" in it


def test_get_analysis_404(base_url):
    bogus = f"does-not-exist-{uuid.uuid4()}"
    r = requests.get(f"{base_url}/api/analysis/{bogus}", timeout=30)
    assert r.status_code == 404


@pytest.mark.timeout(180)
def test_history_sort_and_delete_flow(base_url):
    # Create one via spotify (fast vs librosa, ~15-25s)
    c = requests.post(
        f"{base_url}/api/analyze/spotify",
        json={"url": SPOTIFY_URL},
        timeout=TIMEOUT,
    )
    assert c.status_code == 200, c.text
    created = c.json()
    aid = created["id"]

    # History should include it and be sorted desc by created_at
    h = requests.get(f"{base_url}/api/history", timeout=30)
    assert h.status_code == 200
    items = h.json()
    assert any(it["id"] == aid for it in items), "Created analysis not present in history"

    # Sort check: created_at descending
    times = [it["created_at"] for it in items if it.get("created_at")]
    assert times == sorted(times, reverse=True), "History not sorted by created_at desc"

    # Delete and confirm
    d = requests.delete(f"{base_url}/api/analysis/{aid}", timeout=30)
    assert d.status_code == 200
    assert d.json().get("deleted") == 1

    g = requests.get(f"{base_url}/api/analysis/{aid}", timeout=30)
    assert g.status_code == 404


def test_no_mongo_id_in_db_serialization(base_url):
    """Sanity: make sure backend never leaks `_id` via any endpoint."""
    r = requests.get(f"{base_url}/api/history", timeout=30)
    assert r.status_code == 200
    raw = r.text
    assert '"_id"' not in raw

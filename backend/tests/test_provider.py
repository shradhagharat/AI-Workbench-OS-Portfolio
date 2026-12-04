import json
import os
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

from gemini import DEFAULT_MODEL
from main import create_app
from test_documents import request

SETTINGS_PATH = "/api/settings/provider"


async def provider_request(app, method, path=SETTINGS_PATH, **data):
    return await request(app, method, path, json.dumps(data).encode(), [(b"content-type", b"application/json")])


class ProviderTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.db_path = Path(temporary.name) / "provider.sqlite3"
        self.app = create_app(self.db_path)

    async def test_settings_survive_restart_and_never_return_key(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "synthetic-test-key"}):
            async with self.app.router.lifespan_context(self.app):
                status, body = await request(self.app, "GET", SETTINGS_PATH)
                self.assertEqual((status, body), (200, {
                    "provider": "gemini", "model": DEFAULT_MODEL, "key_configured": True,
                }))
                status, saved = await provider_request(self.app, "PUT", provider="gemini", model="gemini-3-flash")
                self.assertEqual(status, 200)
                self.assertEqual(saved["model"], "gemini-3-flash")
                self.assertNotIn("synthetic-test-key", json.dumps(saved))
            restarted = create_app(self.db_path)
            async with restarted.router.lifespan_context(restarted):
                self.assertEqual(await request(restarted, "GET", SETTINGS_PATH), (200, saved))

    async def test_validation_does_not_echo_sensitive_input(self):
        async with self.app.router.lifespan_context(self.app):
            for data in ({"model": "../wrong"}, {"model": DEFAULT_MODEL, "api_key": "synthetic-secret"}):
                status, body = await provider_request(self.app, "PUT", **data)
                self.assertEqual(status, 422)
                self.assertNotIn("synthetic-secret", json.dumps(body))

    async def test_missing_key_never_calls_provider(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": ""}), patch("gemini.urlopen") as upstream:
            async with self.app.router.lifespan_context(self.app):
                status, body = await provider_request(self.app, "POST", SETTINGS_PATH + "/test")
                self.assertEqual(status, 503)
                self.assertIn("backend/.env", body["detail"])
                upstream.assert_not_called()

    async def test_connection_sends_request_and_returns_only_status(self):
        response = BytesIO(b'{"candidates":[{"content":{"parts":[{"text":"OK"}]}}]}')
        with patch.dict(os.environ, {"GEMINI_API_KEY": "synthetic-test-key"}), patch("gemini.urlopen", return_value=response) as upstream:
            async with self.app.router.lifespan_context(self.app):
                result = await provider_request(self.app, "POST", SETTINGS_PATH + "/test", model=DEFAULT_MODEL)
                self.assertEqual(result, (200, {"connected": True}))
                outbound = upstream.call_args.args[0]
                self.assertEqual(outbound.get_header("X-goog-api-key"), "synthetic-test-key")
                self.assertNotIn("synthetic-test-key", outbound.full_url)
                self.assertTrue(outbound.full_url.endswith(f"/{DEFAULT_MODEL}:generateContent"))
                self.assertNotIn("synthetic-test-key", outbound.data.decode())

    async def test_upstream_failure_message_excludes_raw_response(self):
        failure = HTTPError("https://example.invalid", 403, "synthetic-secret", {}, BytesIO(b"synthetic-secret"))
        with patch.dict(os.environ, {"GEMINI_API_KEY": "synthetic-secret"}), patch("gemini.urlopen", side_effect=failure):
            async with self.app.router.lifespan_context(self.app):
                status, body = await provider_request(self.app, "POST", SETTINGS_PATH + "/test")
                self.assertEqual(status, 400)
                self.assertIn("denied access", body["detail"])
                self.assertNotIn("synthetic-secret", json.dumps(body))

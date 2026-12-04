import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from main import create_app
from gemini import GeminiError
from test_documents import request

DRAFTS = "/api/creator/drafts"


async def json_request(app, method, path, data):
    return await request(app, method, path, json.dumps(data).encode(), [(b"content-type", b"application/json")])


class CreatorTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "creator.sqlite3"
        self.app = create_app(self.path)

    async def test_retry_transient_failure_creates_exactly_one_draft(self):
        async with self.app.router.lifespan_context(self.app):
            temporary_error = GeminiError(502, "Temporary provider error.", retryable=True)
            with patch("gemini.generate_text", side_effect=[temporary_error, "# Draft"]) as model:
                status, draft = await json_request(
                    self.app, "POST", DRAFTS, {"topic": "Test", "content_type": "Blog article"},
                )
            self.assertEqual((status, model.call_count), (201, 2))
            self.assertEqual([item["id"] for item in (await request(self.app, "GET", DRAFTS))[1]], [draft["id"]])
            with patch("gemini.generate_text", side_effect=temporary_error) as model:
                status, _ = await json_request(
                    self.app, "POST", DRAFTS, {"topic": "Failed", "content_type": "Blog article"},
                )
            self.assertEqual((status, model.call_count), (502, 2))
            self.assertEqual(len((await request(self.app, "GET", DRAFTS))[1]), 1)

    async def test_generate_save_and_reload_all_formats(self):
        originals = []
        edited = "# Edited draft\n\nThe final line.\n"
        async with self.app.router.lifespan_context(self.app):
            for content_type in (
                "YouTube video script", "Social media caption", "Educational lesson plan", "Blog article", "Custom content",
            ):
                data = {"topic": "Paper gardens", "content_type": content_type, "instructions": "A short draft"}
                with patch("gemini.generate_text", return_value="# Initial draft") as model:
                    status, draft = await json_request(self.app, "POST", DRAFTS, data)
                self.assertEqual(status, 201)
                self.assertEqual(draft["content"], "# Initial draft")
                self.assertEqual(json.loads(model.call_args.args[0]), data)
                originals.append(draft)
            path = f"{DRAFTS}/{draft['id']}"
            status, saved = await json_request(self.app, "PUT", path, {"content": edited})
            self.assertEqual((status, saved["content"]), (200, edited))
        restarted = create_app(self.path)
        async with restarted.router.lifespan_context(restarted):
            status, items = await request(restarted, "GET", DRAFTS)
            self.assertEqual(status, 200)
            self.assertEqual(len(items), len(originals))
            self.assertEqual(items[0]["id"], draft["id"])
            self.assertNotIn("content", items[0])
            self.assertEqual(await request(restarted, "GET", path), (200, saved))

    async def test_validation_and_provider_failure_leave_no_drafts(self):
        async with self.app.router.lifespan_context(self.app):
            with patch("gemini.generate_text") as model:
                status, _ = await json_request(self.app, "POST", DRAFTS, {"topic": " ", "content_type": "unknown"})
                self.assertEqual(status, 422)
                model.assert_not_called()
            with patch("gemini.generate_text", side_effect=GeminiError(429, "Quota reached.")):
                self.assertEqual(
                    await json_request(self.app, "POST", DRAFTS, {"topic": "Paper", "content_type": "Blog article"}),
                    (429, {"detail": "Quota reached."}),
                )
            self.assertEqual(await request(self.app, "GET", DRAFTS), (200, []))

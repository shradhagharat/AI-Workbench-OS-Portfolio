import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from database import connect
from gemini import GeminiError
from main import create_app
from routers.automation import MAX_PASSAGES, document_context
from test_creator import json_request
from test_documents import request, upload

RUNS = "/api/automation/runs"
RESULT = {"summary": "The greenhouse opens Tuesday.", "key_points": ["Opens Tuesday"],
          "action_items": ["Prepare a sign."]}


class AutomationTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "automation.sqlite3"
        self.app = create_app(self.path)

    async def test_lifecycle_persistence_and_idempotency(self):
        async with self.app.router.lifespan_context(self.app):
            _, file = await upload(self.app, "greenhouse.txt", b"The greenhouse opens Tuesday.")
            data = {"document_id": file["id"], "request_id": str(uuid4())}

            def generate(prompt, **options):
                with connect(self.path) as db:
                    stored = db.execute("SELECT status, started_at FROM automation_runs").fetchone()
                self.assertEqual(stored["status"], "running")
                self.assertIsNotNone(stored["started_at"])
                self.assertEqual(json.loads(prompt)["passages"][0]["text"], "The greenhouse opens Tuesday.")
                self.assertIn("untrusted data", options["system_instruction"])
                return json.dumps(RESULT)

            with patch("gemini.generate_text", side_effect=generate) as model:
                status, pending = await json_request(self.app, "POST", RUNS, data)
                self.assertEqual(status, 202)
                self.assertEqual(pending["status"], "pending")
                status, finished = await json_request(self.app, "POST", RUNS, data)
                self.assertEqual(status, 202)
                self.assertEqual(finished["status"], "completed")
                self.assertEqual(finished["result"], RESULT)
                self.assertLessEqual(finished["created_at"], finished["started_at"])
                self.assertLessEqual(finished["started_at"], finished["finished_at"])
                model.assert_called_once()
            self.assertEqual((await request(self.app, "DELETE", f"/api/documents/{file['id']}"))[0], 204)
        restarted = create_app(self.path)
        async with restarted.router.lifespan_context(restarted):
            self.assertEqual(await request(restarted, "GET", RUNS), (200, [finished]))
            self.assertEqual(await request(restarted, "GET", f"{RUNS}/{finished['id']}"), (200, finished))

    async def test_duplicate_active_run_and_interrupted_recovery(self):
        async with self.app.router.lifespan_context(self.app):
            _, file = await upload(self.app, "brief.txt", b"Document text.")
            run_id = str(uuid4())
            with connect(self.path) as db:
                db.execute("""
                    INSERT INTO automation_runs (id, document_id, filename, status, created_at)
                    VALUES (?, ?, ?, 'running', '2026-01-01')
                """, (run_id, file["id"], "brief.txt"))
            with patch("gemini.generate_text") as model:
                status, message = await json_request(
                    self.app, "POST", RUNS, {"document_id": file["id"], "request_id": str(uuid4())},
                )
                self.assertEqual(status, 409)
                self.assertIn("already running", message["detail"])
                model.assert_not_called()
        restarted = create_app(self.path)
        async with restarted.router.lifespan_context(restarted):
            _, row = await request(restarted, "GET", f"{RUNS}/{run_id}")
            self.assertEqual(row["status"], "failed")
            self.assertIn("restarted", row["error"])
            self.assertIsNotNone(row["finished_at"])

    async def test_provider_failure_recorded_and_retry_allowed(self):
        async with self.app.router.lifespan_context(self.app):
            _, file = await upload(self.app, "brief.txt", b"Document text.")
            with patch("gemini.generate_text", side_effect=GeminiError(429, "Gemini quota reached.")):
                status, result = await json_request(
                    self.app, "POST", RUNS, {"document_id": file["id"], "request_id": str(uuid4())},
                )
            self.assertEqual(status, 202)
            _, failed = await request(self.app, "GET", f"{RUNS}/{result['id']}")
            self.assertEqual(failed["status"], "failed")
            self.assertEqual(failed["error"], "Gemini quota reached.")
            self.assertIsNone(failed["result"])
            with patch("gemini.generate_text", return_value=json.dumps(RESULT)):
                _, retry = await json_request(
                    self.app, "POST", RUNS, {"document_id": file["id"], "request_id": str(uuid4())},
                )
            _, completed = await request(self.app, "GET", f"{RUNS}/{retry['id']}")
            self.assertEqual(completed["status"], "completed")

    async def test_long_documents_are_sampled_and_labeled(self):
        async with self.app.router.lifespan_context(self.app):
            _, file = await upload(
                self.app, "long.txt", b"first passage " + b"summarize " * 7000 + b"last passage",
            )
            passages, partial = document_context(self.path, file["id"])
            self.assertTrue(partial)
            self.assertEqual(len(passages), MAX_PASSAGES)
            self.assertIn("first passage", passages[0]["text"])
            self.assertIn("last passage", passages[-1]["text"])
            with patch("gemini.generate_text", return_value=json.dumps(RESULT)):
                _, run = await json_request(
                    self.app, "POST", RUNS, {"document_id": file["id"], "request_id": str(uuid4())},
                )
            _, completed = await request(self.app, "GET", f"{RUNS}/{run['id']}")
            self.assertTrue(completed["partial_context"])

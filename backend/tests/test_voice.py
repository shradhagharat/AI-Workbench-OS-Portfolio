import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from database import connect
from gemini import GeminiError
from main import create_app
from test_creator import json_request
from test_documents import request

TURNS = "/api/voice/turns"


class VoiceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "voice.sqlite3"
        self.app = create_app(self.path)

    async def test_context_history_restart_and_clear(self):
        async with self.app.router.lifespan_context(self.app):
            with patch("gemini.generate_text", side_effect=["Hello, gardener.", "You said hello."]) as model:
                status, first = await json_request(self.app, "POST", TURNS, {"transcript": "  hello  "})
                self.assertEqual((status, first["transcript"]), (201, "hello"))
                status, second = await json_request(self.app, "POST", TURNS, {"transcript": "What did I say?"})
                self.assertEqual((status, second["reply"]), (201, "You said hello."))
                self.assertEqual(json.loads(model.call_args.args[0])["history"],
                                 [{"transcript": "hello", "reply": "Hello, gardener."}])
        restarted = create_app(self.path)
        async with restarted.router.lifespan_context(restarted):
            self.assertEqual(await request(restarted, "GET", TURNS), (200, [second, first]))
            self.assertEqual(await request(restarted, "DELETE", TURNS), (204, None))
            self.assertEqual(await request(restarted, "GET", TURNS), (200, []))

    async def test_validation_and_errors_do_not_save_a_turn(self):
        async with self.app.router.lifespan_context(self.app):
            with patch("gemini.generate_text", side_effect=GeminiError(429, "Quota reached.")) as model:
                self.assertEqual((await json_request(self.app, "POST", TURNS, {"transcript": " "}))[0], 422)
                model.assert_not_called()
                self.assertEqual(await json_request(self.app, "POST", TURNS, {"transcript": "hi"}),
                                 (429, {"detail": "Quota reached."}))
            self.assertEqual(await request(self.app, "GET", TURNS), (200, []))

    async def test_edited_transcript_is_the_model_message_and_saved_turn(self):
        edited = "Please meet Thursday at three, instead of Tuesday."
        async with self.app.router.lifespan_context(self.app):
            with patch("gemini.generate_text", return_value="Thursday works.") as model:
                status, turn = await json_request(self.app, "POST", TURNS, {"transcript": edited})
            self.assertEqual(status, 201)
            self.assertEqual(json.loads(model.call_args.args[0]), {"history": [], "message": edited})
            self.assertEqual(turn["transcript"], edited)
            self.assertEqual(await request(self.app, "GET", TURNS), (200, [turn]))

    async def test_clear_while_provider_is_running_wins(self):
        def clear_in_parallel(*args, **kwargs):
            with connect(self.path) as db:
                db.execute("UPDATE voice_state SET revision = revision + 1 WHERE id = 1")
                db.execute("DELETE FROM voice_turns")
            return "A late reply"

        async with self.app.router.lifespan_context(self.app):
            with patch("gemini.generate_text", side_effect=clear_in_parallel):
                self.assertEqual((await json_request(self.app, "POST", TURNS, {"transcript": "hello"}))[0], 409)
            self.assertEqual(await request(self.app, "GET", TURNS), (200, []))

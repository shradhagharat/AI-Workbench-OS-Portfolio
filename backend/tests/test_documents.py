import json
import tempfile
import unittest
from io import BytesIO
from pathlib import Path

from pypdf import PdfWriter
from pypdf.generic import DictionaryObject, DecodedStreamObject, NameObject

from database import connect
from main import create_app
from routers.documents import MAX_FILE_BYTES, MAX_REQUEST_BYTES


async def request(app, method, path, body=b"", headers=()):
    messages = []

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(message):
        messages.append(message)

    await app({
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1",
        "scheme": "http", "method": method, "path": path, "raw_path": path.encode(),
        "query_string": b"", "root_path": "", "headers": list(headers),
        "client": ("127.0.0.1", 50000), "server": ("127.0.0.1", 8000),
    }, receive, send)
    payload = b"".join(m.get("body", b"") for m in messages[1:])
    return messages[0]["status"], json.loads(payload) if payload else None


async def upload(app, filename, content, include_length=True):
    body = (
        b'--test-boundary\r\nContent-Disposition: form-data; name="file"; filename="'
        + filename.encode() + b'"\r\nContent-Type: application/octet-stream\r\n\r\n'
        + content + b"\r\n--test-boundary--\r\n"
    )
    headers = [(b"content-type", b"multipart/form-data; boundary=test-boundary")]
    if include_length:
        headers.append((b"content-length", str(len(body)).encode()))
    return await request(app, "POST", "/api/documents", body, headers)


def example_pdf(with_text):
    writer = PdfWriter()
    page = writer.add_blank_page(width=200, height=200)
    if with_text:
        page[NameObject("/Resources")] = DictionaryObject({
            NameObject("/Font"): DictionaryObject({
                NameObject("/F1"): DictionaryObject({
                    NameObject("/Type"): NameObject("/Font"),
                    NameObject("/Subtype"): NameObject("/Type1"),
                    NameObject("/BaseFont"): NameObject("/Helvetica"),
                })
            })
        })
        stream = DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 20 100 Td (Project note) Tj ET")
        page.replace_contents(stream)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


class DocumentTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db_path = Path(directory.name) / "data" / "test.sqlite3"
        self.app = create_app(self.db_path)

    async def test_restart_and_deletion(self):
        async with self.app.router.lifespan_context(self.app):
            status, document = await upload(self.app, "note.txt", b"Project note")
            self.assertEqual(status, 201)
            self.assertEqual(document["filename"], "note.txt")
            self.assertEqual(document["size_bytes"], 12)
            self.assertNotIn("content", document)
        restarted = create_app(self.db_path)
        async with restarted.router.lifespan_context(restarted):
            self.assertEqual(await request(restarted, "GET", "/api/documents"), (200, [document]))
            with connect(self.db_path) as connection:
                row = connection.execute("SELECT content FROM documents").fetchone()
                self.assertEqual(row[0], b"Project note")
            path = f"/api/documents/{document['id']}"
            self.assertEqual(await request(restarted, "DELETE", path), (204, None))
            self.assertEqual((await request(restarted, "DELETE", path))[0], 404)
            self.assertEqual(await request(restarted, "GET", "/api/documents"), (200, []))

    async def test_pdf_must_contain_selectable_text(self):
        async with self.app.router.lifespan_context(self.app):
            status, document = await upload(self.app, "report.PDF", example_pdf(with_text=True))
            self.assertEqual(status, 201, document)
            self.assertEqual(document["file_type"], "PDF Document")
            status, error = await upload(self.app, "scan.pdf", example_pdf(with_text=False))
            self.assertEqual(status, 400)
            self.assertIn("no selectable text", error["detail"])

    async def test_invalid_uploads_are_never_stored(self):
        invalid_files = (
            ("../secret.txt", b"hello"),
            ("CON.txt", b"hello"),
            ("image.png", b"hello"),
            ("empty.txt", b""),
            ("binary.txt", b"\xff\x00"),
            ("fake.pdf", b"plain text"),
            ("truncated.pdf", b"%PDF-1.5\n"),
        )
        async with self.app.router.lifespan_context(self.app):
            for filename, content in invalid_files:
                with self.subTest(filename=filename):
                    self.assertEqual((await upload(self.app, filename, content))[0], 400)
            self.assertEqual(await request(self.app, "GET", "/api/documents"), (200, []))

    async def test_file_and_multipart_request_limits(self):
        async with self.app.router.lifespan_context(self.app):
            for size, include_length in (
                (MAX_FILE_BYTES + 1, True),
                (MAX_REQUEST_BYTES + 1, True),
                (MAX_REQUEST_BYTES + 1, False),
            ):
                with self.subTest(size=size, include_length=include_length):
                    status, error = await upload(self.app, "large.txt", b"a" * size, include_length)
                    self.assertEqual(status, 413, error)

import ntpath
import unicodedata
from datetime import datetime, timezone
from pathlib import PureWindowsPath
from uuid import UUID, uuid4

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from pydantic import BaseModel
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from database import connect
from document_index import DocumentTextError, extract_passages, index_document

router = APIRouter()
MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_REQUEST_BYTES = MAX_FILE_BYTES + 64 * 1024
SIZE_ERROR = "Choose a file that is 10 MiB or smaller."
FILE_TYPES = {".pdf": "PDF Document", ".txt": "Text File"}
METADATA_COLUMNS = "id, filename, file_type, size_bytes, created_at"


class Document(BaseModel):
    id: UUID
    filename: str
    file_type: str
    size_bytes: int
    created_at: datetime


class UploadBodyLimit:
    """Limit the multipart request even when no Content-Length is supplied."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] != "POST" or scope["path"] != "/api/documents":
            await self.app(scope, receive, send)
            return

        received_bytes = 0
        parser_receive = Request(scope, receive)
        declared_length = parser_receive.headers.get("content-length")
        if declared_length and declared_length.isdigit() and int(declared_length) > MAX_REQUEST_BYTES:
            await JSONResponse({"detail": SIZE_ERROR}, status_code=413)(scope, receive, send)
            return

        async def limited_receive():
            nonlocal received_bytes
            message = await receive()
            received_bytes += len(message.get("body", b""))
            if received_bytes > MAX_REQUEST_BYTES:
                raise HTTPException(413, SIZE_ERROR)
            return message

        await self.app(scope, limited_receive, send)


def validate_filename(filename: str) -> str:
    if (
        not filename or len(filename) > 200 or filename != filename.strip()
        or filename.startswith(".") or any(char in filename for char in '<>:"/\\|?*')
        or any(unicodedata.category(char) in {"Cc", "Cf"} for char in filename)
        or ntpath.isreserved(filename)
    ):
        raise HTTPException(400, "Use a plain filename without paths or unsafe characters.")
    extension = PureWindowsPath(filename).suffix.lower()
    if extension not in FILE_TYPES:
        raise HTTPException(400, "Choose a .txt or .pdf file.")
    return extension



@router.post("/documents", response_model=Document, status_code=201)
def upload_document(request: Request, file: UploadFile = File(...)):
    filename = file.filename or ""
    extension = validate_filename(filename)
    content = file.file.read(MAX_FILE_BYTES + 1)
    if len(content) > MAX_FILE_BYTES:
        raise HTTPException(413, SIZE_ERROR)
    try:
        passages = extract_passages(content, extension)
    except DocumentTextError as error:
        raise HTTPException(400, str(error)) from None
    document = {
        "id": str(uuid4()),
        "filename": filename,
        "file_type": FILE_TYPES[extension],
        "size_bytes": len(content),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    with connect(request.app.state.database_path) as connection:
        connection.execute("""
            INSERT INTO documents (id, filename, file_type, size_bytes, created_at, content)
            VALUES (:id, :filename, :file_type, :size_bytes, :created_at, :content)
        """, {**document, "content": content})
        index_document(connection, document['id'], passages)
    return document


@router.get("/documents", response_model=list[Document])
def list_documents(request: Request):
    with connect(request.app.state.database_path) as connection:
        rows = connection.execute(
            f"SELECT {METADATA_COLUMNS} FROM documents ORDER BY created_at DESC, id"
        ).fetchall()
    return [dict(row) for row in rows]


@router.delete("/documents/{document_id}", status_code=204)
def delete_document(request: Request, document_id: UUID):
    with connect(request.app.state.database_path) as connection:
        result = connection.execute("DELETE FROM documents WHERE id = ?", (str(document_id),))
        if result.rowcount == 0:
            raise HTTPException(404, "This document no longer exists.")

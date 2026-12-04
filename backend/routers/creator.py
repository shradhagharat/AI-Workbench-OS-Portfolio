import json
from datetime import datetime, timezone
from time import sleep
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator
from typing import Literal

import gemini
from database import connect, selected_model

router = APIRouter(prefix="/creator/drafts")
ContentType = Literal[
    "YouTube video script", "Social media caption", "Educational lesson plan", "Blog article", "Custom content",
]
DRAFT_FIELDS = "id, topic, content_type, instructions, created_at, updated_at"
MAX_DRAFT_CHARS = 60000


class DraftRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    topic: str = Field(min_length=1, max_length=300)
    content_type: ContentType
    instructions: str = Field(default="", max_length=2000)


class DraftEdit(BaseModel):
    content: str = Field(min_length=1, max_length=MAX_DRAFT_CHARS)

    @field_validator("content")
    @classmethod
    def require_text(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Write some content before saving.")
        return value


@router.post("", status_code=201)
def generate(request: Request, data: DraftRequest):
    path = request.app.state.database_path
    options = {
        "model": selected_model(path),
        "system_instruction": (
            "Write a complete draft suited to the content type and topic. Follow the optional writing "
            "instructions where provided. Return only the draft in Markdown without an outer code fence. "
            "Avoid invented citations, statistics or claims of verification."
        ),
        "max_output_tokens": 4096,
    }
    prompt = json.dumps(data.model_dump(), ensure_ascii=False)
    try:
        content = gemini.generate_text(prompt, **options)
    except gemini.GeminiError as error:
        if not error.retryable:
            raise
        sleep(0.35)
        content = gemini.generate_text(prompt, **options)
    if len(content) > MAX_DRAFT_CHARS:
        raise gemini.GeminiError(502, "The generated draft was too long. Try a narrower topic.")
    now = datetime.now(timezone.utc).isoformat()
    draft = data.model_dump() | {
        "id": str(uuid4()), "content": content, "created_at": now, "updated_at": now,
    }
    with connect(path) as db:
        db.execute("""
            INSERT INTO creator_drafts (id, topic, content_type, instructions, content, created_at, updated_at)
            VALUES (:id, :topic, :content_type, :instructions, :content, :created_at, :updated_at)
        """, draft)
    return draft


@router.get("")
def list_drafts(request: Request):
    with connect(request.app.state.database_path) as db:
        rows = db.execute(f"SELECT {DRAFT_FIELDS} FROM creator_drafts ORDER BY updated_at DESC, id").fetchall()
    return [dict(row) for row in rows]


@router.get("/{draft_id}")
def get_draft(request: Request, draft_id: UUID):
    with connect(request.app.state.database_path) as db:
        row = db.execute(
            f"SELECT {DRAFT_FIELDS}, content FROM creator_drafts WHERE id = ?", (str(draft_id),)
        ).fetchone()
    if row is None:
        raise HTTPException(404, "This draft could not be found.")
    return dict(row)


@router.put("/{draft_id}")
def edit_draft(request: Request, draft_id: UUID, data: DraftEdit):
    with connect(request.app.state.database_path) as db:
        row = db.execute(f"""
            UPDATE creator_drafts SET content = ?, updated_at = ? WHERE id = ?
            RETURNING {DRAFT_FIELDS}, content
        """, (data.content, datetime.now(timezone.utc).isoformat(), str(draft_id))).fetchone()
        if row is None:
            raise HTTPException(404, "This draft could not be found.")
    return dict(row)

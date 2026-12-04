import json
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

import gemini
from database import connect, selected_model

router = APIRouter(prefix="/voice/turns")
CONTEXT_TURNS = 8


class Transcript(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    transcript: str = Field(min_length=1, max_length=3000)


@router.get("")
def history(request: Request):
    with connect(request.app.state.database_path) as db:
        rows = db.execute("SELECT * FROM voice_turns ORDER BY rowid DESC").fetchall()
    return [dict(row) for row in rows]


@router.post("", status_code=201)
def reply(request: Request, data: Transcript):
    path = request.app.state.database_path
    with connect(path) as db:
        db.execute("BEGIN")
        revision = db.execute("SELECT revision FROM voice_state WHERE id = 1").fetchone()[0]
        rows = db.execute(
            "SELECT transcript, reply FROM voice_turns ORDER BY rowid DESC LIMIT ?", (CONTEXT_TURNS,),
        ).fetchall()
    response = gemini.generate_text(
        json.dumps({"history": [dict(row) for row in reversed(rows)], "message": data.transcript}, ensure_ascii=False),
        model=selected_model(path),
        system_instruction=(
            "You are a conversational assistant. Respond to the latest user message, using prior turns "
            "as context. Use brief, natural plain text suitable for reading aloud. Do not claim to hear audio, "
            "access the workspace, or perform actions."
        ),
        max_output_tokens=1200,
    )
    turn = {"id": str(uuid4()), "transcript": data.transcript, "reply": response,
            "created_at": datetime.now(timezone.utc).isoformat()}
    with connect(path) as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT revision FROM voice_state WHERE id = 1").fetchone()[0] != revision:
            raise HTTPException(409, "Conversation history was cleared. Send the message again to start a new conversation.")
        db.execute("""
            INSERT INTO voice_turns (id, transcript, reply, created_at)
            VALUES (:id, :transcript, :reply, :created_at)
        """, turn)
    return turn


@router.delete("", status_code=204)
def clear_history(request: Request):
    with connect(request.app.state.database_path) as db:
        db.execute("UPDATE voice_state SET revision = revision + 1 WHERE id = 1")
        db.execute("DELETE FROM voice_turns")

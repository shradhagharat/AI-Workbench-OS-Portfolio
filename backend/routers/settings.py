from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

import gemini
from database import connect

router = APIRouter(prefix="/settings/provider")


class ProviderPreferences(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    provider: Literal["gemini"] = "gemini"
    model: str = Field(default=gemini.DEFAULT_MODEL, max_length=90, pattern=gemini.MODEL_PATTERN)


class ProviderStatus(ProviderPreferences):
    key_configured: bool


@router.get("", response_model=ProviderStatus)
def get_provider(request: Request):
    with connect(request.app.state.database_path) as connection:
        row = connection.execute("SELECT provider, model FROM provider_preferences WHERE id = 1").fetchone()
    preferences = ProviderPreferences(**dict(row)) if row else ProviderPreferences()
    return ProviderStatus(**preferences.model_dump(), key_configured=gemini.key_configured())


@router.put("", response_model=ProviderStatus)
def save_provider(request: Request, preferences: ProviderPreferences):
    with connect(request.app.state.database_path) as connection:
        connection.execute("""
            INSERT INTO provider_preferences (id, provider, model) VALUES (1, ?, ?)
            ON CONFLICT(id) DO UPDATE SET provider = excluded.provider, model = excluded.model
        """, (preferences.provider, preferences.model))
    return ProviderStatus(**preferences.model_dump(), key_configured=gemini.key_configured())


@router.post("/test")
def test_provider(preferences: ProviderPreferences):
    try:
        gemini.generate_text("Reply with the single word OK.", model=preferences.model, max_output_tokens=256)
    except gemini.GeminiError as error:
        raise HTTPException(error.status_code, str(error)) from None
    return {"connected": True}

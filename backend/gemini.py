import json
import os
import re
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

DEFAULT_MODEL = "gemini-3.1-flash-lite"
MODEL_PATTERN = r"^gemini-[a-z0-9][a-z0-9.-]{0,78}$"
API_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models"
UPSTREAM_ERRORS = {
    400: (400, "Gemini rejected the request. Check the API key and selected model."),
    401: (400, "Gemini could not authenticate. Check the backend API key."),
    403: (400, "Gemini denied access. Check the API key, project and model permissions."),
    404: (400, "Gemini could not find this model. Check the model ID and project access."),
    429: (429, "Gemini quota or rate limit reached. Check your project quota and try again."),
}


class GeminiError(Exception):
    def __init__(self, status_code: int, message: str, *, retryable: bool = False):
        super().__init__(message)
        self.status_code = status_code
        self.retryable = retryable


def key_configured() -> bool:
    return bool(os.environ.get("GEMINI_API_KEY", "").strip())


def generate_text(
    prompt: str,
    *,
    model: str = DEFAULT_MODEL,
    max_output_tokens: int = 1024,
    system_instruction: str | None = None,
    response_schema: dict | None = None,
    timeout: float = 20,
) -> str:
    generation_config = {"maxOutputTokens": max_output_tokens}
    if response_schema:
        generation_config.update(responseMimeType="application/json", responseJsonSchema=response_schema)
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": generation_config,
    }
    if system_instruction:
        payload["systemInstruction"] = {"parts": [{"text": system_instruction}]}
    candidate = request_candidate(payload, model=model, timeout=timeout)
    try:
        text = "".join(
            part["text"] for part in candidate["parts"] if "text" in part and not part.get("thought")
        ).strip()
    except (AttributeError, KeyError, TypeError):
        text = ""
    if not text:
        raise GeminiError(502, "Gemini returned no text. Check the selected model or try again.")
    return text


def request_candidate(payload: dict, *, model: str, timeout: float) -> dict:
    if not re.fullmatch(MODEL_PATTERN, model):
        raise GeminiError(400, "Enter a Gemini model ID such as gemini-3.1-flash-lite.")

    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        raise GeminiError(503, "Set GEMINI_API_KEY in backend/.env and restart FastAPI.")

    request = Request(
        f"{API_ENDPOINT}/{model}:generateContent",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    # Keep the key out of URLs and prevent urllib from forwarding it on redirects.
    request.add_unredirected_header("x-goog-api-key", key)

    try:
        with urlopen(request, timeout=timeout) as response:
            payload = json.load(response)
    except HTTPError as error:
        error.close()
        code, message = UPSTREAM_ERRORS.get(error.code, (502, "Gemini returned an upstream error. Try again shortly."))
        raise GeminiError(code, message, retryable=error.code in {500, 502, 503, 504}) from None
    except (URLError, TimeoutError, OSError):
        raise GeminiError(502, "Could not reach Gemini. Check your network and try again.", retryable=True) from None
    except ValueError:
        raise GeminiError(502, "Gemini returned an unreadable response. Try again.") from None

    try:
        content = payload["candidates"][0]["content"]
        if isinstance(content["parts"], list) and all(isinstance(part, dict) for part in content["parts"]):
            return content
    except (IndexError, KeyError, TypeError):
        pass
    raise GeminiError(502, "Gemini returned no usable response. Try again or check the selected model.")

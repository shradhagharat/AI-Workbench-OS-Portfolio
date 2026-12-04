from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import config
import gemini
from database import initialize
from document_index import backfill
from routers import agent, automation, creator, documents, knowledge, settings, voice


def create_app(database_path: Path = config.DATABASE_PATH) -> FastAPI:
    @asynccontextmanager
    async def lifespan(application: FastAPI):
        initialize(database_path)
        backfill(database_path)
        automation.recover_interrupted(database_path)
        agent.recover_interrupted(database_path)
        application.state.database_path = database_path
        yield

    application = FastAPI(
        title=config.APP_NAME,
        description="Backend API for AI Workbench OS",
        version=config.APP_VERSION,
        lifespan=lifespan,
    )
    application.add_middleware(documents.UploadBodyLimit)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=config.ALLOWED_ORIGINS,
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Content-Type"],
    )

    @application.get("/")
    def root():
        return {"message": "AI Workbench OS API is running"}

    @application.get("/api/health")
    def health_check():
        return {"status": "healthy", "service": "ai-workbench-os"}

    @application.exception_handler(RequestValidationError)
    async def handle_validation_error(request: Request, error: RequestValidationError):
        if request.url.path.startswith("/api/settings/provider"):
            return JSONResponse(
                {"detail": "Choose Gemini and enter a valid model ID, such as gemini-3.1-flash-lite."},
                status_code=422,
            )
        return await request_validation_exception_handler(request, error)

    @application.exception_handler(gemini.GeminiError)
    async def handle_gemini_error(request: Request, error: gemini.GeminiError):
        return JSONResponse({"detail": str(error)}, status_code=error.status_code)

    application.include_router(documents.router, prefix="/api")
    application.include_router(knowledge.router, prefix="/api")
    application.include_router(creator.router, prefix="/api")
    application.include_router(automation.router, prefix="/api")
    application.include_router(settings.router, prefix="/api")
    application.include_router(agent.router, prefix="/api")
    application.include_router(voice.router, prefix="/api")
    return application


app = create_app()

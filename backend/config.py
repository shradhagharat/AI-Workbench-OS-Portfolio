import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(BACKEND_DIR / ".env")

APP_NAME = "AI Workbench OS API"
APP_VERSION = "0.1.0"
DATABASE_PATH = Path(os.environ.get("WORKBENCH_DATABASE_PATH") or BACKEND_DIR / "data" / "workbench.sqlite3")
DEV_ORIGINS = [
    f"http://{host}:{port}"
    for host in ("localhost", "127.0.0.1")
    for port in (3000, 4173, 5173)
]
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.environ.get("WORKBENCH_ALLOWED_ORIGINS", ",".join(DEV_ORIGINS)).split(",")
    if origin.strip()
]

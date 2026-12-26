import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

BASE = Path(__file__).resolve().parents[1]


def _int(name: str, default: int) -> int:
    return int(os.getenv(name, default))


MAX_UPLOAD_BYTES = _int("MAX_UPLOAD_MB", 5) * 1024 * 1024
MAX_ROWS = _int("MAX_ROWS", 5000)
MAX_TEXT_CHARS = _int("MAX_TEXT_CHARS", 5000)
MAX_COMPARE = 5
RATE_LIMIT_PER_MINUTE = _int("RATE_LIMIT_PER_MINUTE", 60)
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{BASE / 'reviewshield.db'}")
DEFAULT_CORS_ORIGINS = "http://localhost:3000,https://reviewshield-ai-18rr.vercel.app"
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", DEFAULT_CORS_ORIGINS).split(",") if o.strip()]

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")


def path_setting(name, default):
    return ROOT / os.getenv(name, default)


@dataclass(frozen=True)
class Settings:
    db_path: Path = field(default_factory=lambda: path_setting("HAIRDB_DB_PATH", "hairdb.sqlite3"))
    upload_static: Path = field(default_factory=lambda: path_setting("HAIRDB_UPLOAD_STATIC", "static/approved"))
    lm_base_url: str = field(default_factory=lambda: os.getenv("LM_STUDIO_BASE_URL", "http://127.0.0.1:1234/v1").rstrip("/"))
    lm_model: str = field(default_factory=lambda: os.getenv("LM_STUDIO_MODEL", "").strip())
    lm_token: str = field(default_factory=lambda: os.getenv("LM_STUDIO_API_TOKEN", ""))
    lm_timeout: float = field(default_factory=lambda: float(os.getenv("LM_STUDIO_TIMEOUT_SEC", "120")))
    closed_input_per_million: float = field(default_factory=lambda: float(os.getenv("CLOSED_INPUT_RMB_PER_M", "5")))
    closed_output_per_million: float = field(default_factory=lambda: float(os.getenv("CLOSED_OUTPUT_RMB_PER_M", "20")))
    local_compute_per_hour: float = field(default_factory=lambda: float(os.getenv("LOCAL_COMPUTE_RMB_PER_HOUR", "1.5")))
    monthly_calls: int = field(default_factory=lambda: int(os.getenv("PROJECTED_MONTHLY_CALLS_PER_STORE", "1500")))

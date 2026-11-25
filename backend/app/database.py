import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from .seed_loader import load_seeds


def now():
    return datetime.now(timezone.utc)


def utc_stamp():
    return now().isoformat(timespec="seconds").replace("+00:00", "Z")


def new_id(prefix):
    return f"{prefix}-{now():%Y%m%d}-{uuid4().hex[:12].upper()}"


def dumps(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False)


class Database:
    def __init__(self, path):
        self.path = path

    def initialize(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        ddl = Path(__file__).with_name("schema.sql").read_text(encoding="utf-8")
        with self.connection() as conn:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.executescript("BEGIN IMMEDIATE;\n" + ddl)
            load_seeds(conn)

    @contextmanager
    def connection(self, write=False):
        conn = sqlite3.connect(self.path, timeout=10)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA foreign_keys=ON")
            if write:
                conn.execute("BEGIN IMMEDIATE")
            with conn:
                yield conn
        finally:
            conn.close()


def insert(conn, table, values, conflict_key=None):
    # Table/column identifiers are selected by internal code or checked-in seeds.
    columns = ", ".join(values)
    params = ", ".join("?" for _ in values)
    conflict = f" ON CONFLICT({conflict_key}) DO NOTHING" if conflict_key else ""
    conn.execute(f"INSERT INTO {table} ({columns}) VALUES ({params}){conflict}", tuple(values.values()))

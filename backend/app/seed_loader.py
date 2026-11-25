import json
from pathlib import Path

SEEDS = Path(__file__).resolve().parents[1] / "seed_data"
TABLES = (
    ("dye_brands", "dye_brand_dictionary", "code_id"),
    ("chemical_formulas", "chemical_formulas", "formula_id"),
    ("hair_cases", "hair_cases", "case_id"),
    ("customers", "customer_profiles", "customer_uid"),
    ("inventory", "inventory_items", "item_id"),
)


def load_seeds(connection):
    from .database import dumps, insert

    for filename, table, key in TABLES:
        rows = json.loads((SEEDS / f"{filename}.json").read_text(encoding="utf-8"))
        for row in rows:
            values = {name: dumps(value) if name.endswith("_json") and value is not None else value
                      for name, value in row.items()}
            insert(connection, table, values, conflict_key=key)

#!/usr/bin/env python3

"""Create the ChatCore database from the files in this repo."""

import pathlib
import sqlite3
import sys

HERE = pathlib.Path(__file__).resolve().parent
DB_PATH = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "chatcore.db"


def main():
    con = sqlite3.connect(DB_PATH)
    con.execute("PRAGMA foreign_keys = ON")
    con.execute(
        "CREATE TABLE IF NOT EXISTS schema_migrations ("
        " name TEXT PRIMARY KEY,"
        " applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    )
    done = {r[0] for r in con.execute("SELECT name FROM schema_migrations")}

    for f in sorted((HERE / "migrations").glob("*.sql")):
        if f.name in done:
            print(f"skip   {f.name} (already applied)")
            continue
        con.executescript(f.read_text())
        con.execute("INSERT INTO schema_migrations(name) VALUES (?)", (f.name,))
        con.commit()
        print(f"apply  {f.name}")

    con.executescript((HERE / "seed.sql").read_text())
    con.commit()
    con.close()
    print(f"database ready: {DB_PATH}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, sqlite3.Error) as e:
        print(f"error: {e}", file=sys.stderr)
        sys.exit(1)

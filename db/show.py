#!/usr/bin/env python3

"""Print the tables and a joined query, for the demo."""

import pathlib
import sqlite3
import sys

DB_PATH = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent / "chatcore.db"

if not DB_PATH.exists():
    sys.exit("chatcore.db not found. Run: make db")

con = sqlite3.connect(DB_PATH)

print("== tables and row counts ==")

tables = [r[0] for r in con.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]

for t in tables:
    print(f"{t:18} {con.execute(f'SELECT COUNT(*) FROM {t}').fetchone()[0]} rows")

print("\n== message history (joins messages + rooms + users) ==")

q = """SELECT r.name, u.username, m.body
       FROM messages m
       JOIN rooms r ON r.id = m.room_id
       JOIN users u ON u.id = m.sender_id
       ORDER BY m.id"""

for room, user, body in con.execute(q):
    print(f"[{room}] {user}: {body}")

con.close()

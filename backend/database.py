"""Postgres for hosted installations, SQLite for standalone local use."""
import os
import sqlite3
from contextlib import closing
from pathlib import Path

import click


def hosted():
    return bool(os.getenv("DATABASE_URL"))


def connect():
    if hosted():
        return Postgres()
    if os.getenv("VERCEL"):
        raise RuntimeError("DATABASE_URL is required on Vercel")
    import track
    from .schema import migrate
    db = sqlite3.connect(track.DATABASE)
    db.row_factory = sqlite3.Row
    migrate(db)
    db.execute("PRAGMA foreign_keys=ON")
    return db


class Row(dict):
    """Keep the named and positional access used by sqlite3.Row."""
    def __getitem__(self, key):
        return tuple(self.values())[key] if isinstance(key, int) else super().__getitem__(key)


def row_factory(cursor):
    names = [column.name for column in cursor.description or ()]
    return lambda values: Row(zip(names, values))


class Postgres:
    def __init__(self):
        import psycopg
        self.conn = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True,
                                    prepare_threshold=None, connect_timeout=8, row_factory=row_factory)

    def __enter__(self):
        self.tx = self.conn.transaction()
        self.tx.__enter__()
        return self

    def __exit__(self, *exc):
        return self.tx.__exit__(*exc)

    def close(self):
        self.conn.close()

    def execute(self, sql, params=()):
        return self.conn.execute(sql.replace("?", "%s"), params)


def serialize(db):
    """Serialize short read-modify-write sections across workers."""
    if isinstance(db, Postgres):
        db.execute("SELECT pg_advisory_xact_lock(505001)")
    else:
        db.execute("BEGIN IMMEDIATE")


def departure(db):
    return "(trip::jsonb ->> 'depart')" if isinstance(db, Postgres) else "json_extract(trip,'$.depart')"


@click.command("init-postgres")
def init_postgres():
    """Create tables once. Refuse to overwrite an existing database."""
    if not hosted():
        raise click.ClickException("Set DATABASE_URL first.")
    with closing(connect()) as db, db:
        serialize(db)
        if db.execute("SELECT 1 FROM pg_tables WHERE schemaname=current_schema() LIMIT 1").fetchone():
            raise click.ClickException("Use an empty PostgreSQL schema.")
        db.conn.execute(Path(__file__).with_name("postgres.sql").read_text())
    click.echo("Created Flight Tracker tables.")

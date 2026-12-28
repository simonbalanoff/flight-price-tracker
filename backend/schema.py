"""Upgrade the original SQLite database without assigning old data to guests."""
from threading import Lock

lock = Lock()
WATCHES = """CREATE TABLE watches(
    id INTEGER PRIMARY KEY AUTOINCREMENT, trip TEXT, flight TEXT, target INTEGER,
    details TEXT, market TEXT, checked INTEGER, status TEXT,
    owner INTEGER NOT NULL, UNIQUE(owner,trip,flight))"""


def legacy(db):
    with lock, db:
        if db.execute("PRAGMA user_version").fetchone()[0] >= 1:
            return
        db.execute("BEGIN IMMEDIATE")
        if db.execute("PRAGMA user_version").fetchone()[0] >= 1:
            return
        # Account 1 is reserved for the local owner, including pre-account data.
        if db.execute("PRAGMA table_info(watches)").fetchone():
            db.execute(WATCHES.replace("TABLE watches", "TABLE scoped_watches"))
            db.execute("""INSERT INTO scoped_watches SELECT id,trip,flight,target,details,
                           market,checked,status,1 FROM watches""")
            db.execute("DROP TABLE watches")
            db.execute("ALTER TABLE scoped_watches RENAME TO watches")
        else:
            db.execute(WATCHES)
        db.execute("""CREATE TABLE IF NOT EXISTS observations(
            watch INTEGER REFERENCES watches(id) ON DELETE CASCADE, stamp INTEGER, price INTEGER)""")
        db.execute("CREATE INDEX IF NOT EXISTS by_watch ON observations(watch)")
        db.execute("""CREATE TABLE users(id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL,
                    password TEXT NOT NULL, theme TEXT DEFAULT 'system', origin TEXT DEFAULT '',
                    cabin TEXT DEFAULT 'economy')""")
        db.execute("CREATE TABLE sessions(token TEXT PRIMARY KEY, user INTEGER REFERENCES users(id), expires INTEGER)")
        db.execute("CREATE TABLE invitations(token TEXT PRIMARY KEY, expires INTEGER, owner INTEGER)")
        db.execute("CREATE TABLE recent_searches(user INTEGER, url TEXT, label TEXT, dates TEXT, depart TEXT, UNIQUE(user,url))")
        db.execute("CREATE TABLE attempts(ip TEXT, stamp INTEGER)")
        db.execute("""CREATE TABLE IF NOT EXISTS fares (
                   checked_utc TEXT, search TEXT, airline TEXT, usd INTEGER)""")
        db.execute("ALTER TABLE fares ADD COLUMN owner INTEGER NOT NULL DEFAULT 1")
        db.execute("CREATE INDEX fare_owner ON fares(owner, search, airline)")
        db.execute("PRAGMA user_version=1")


def email_schema(db):
    legacy(db)
    with lock, db:
        if db.execute("PRAGMA user_version").fetchone()[0] >= 2:
            return
        db.execute("BEGIN IMMEDIATE")
        if db.execute("PRAGMA user_version").fetchone()[0] >= 2:
            return
        db.execute("ALTER TABLE users ADD COLUMN verified INTEGER DEFAULT 0")
        db.execute("ALTER TABLE users ADD COLUMN paused INTEGER DEFAULT 0")
        db.execute("ALTER TABLE watches ADD COLUMN last_summary INTEGER DEFAULT 0")
        db.execute("""CREATE TABLE mail_rules(owner INTEGER, watch INTEGER, hours INTEGER,
                   crossing INTEGER, percent INTEGER, changed INTEGER, PRIMARY KEY(owner,watch))""")
        db.execute("""CREATE TABLE mail_queue(id INTEGER PRIMARY KEY AUTOINCREMENT,
                   watch INTEGER REFERENCES watches(id) ON DELETE CASCADE, subject TEXT,
                   body TEXT, due INTEGER, tries INTEGER DEFAULT 0)""")
        db.execute("""CREATE TABLE mail_verify(user INTEGER PRIMARY KEY,
                   token TEXT, stamp INTEGER, tries INTEGER)""")
        db.execute("""CREATE TRIGGER remove_rule AFTER DELETE ON watches BEGIN
                   DELETE FROM mail_rules WHERE watch=OLD.id AND owner=OLD.owner; END""")
        db.execute("PRAGMA user_version=2")


def preferences_schema(db):
    email_schema(db)
    with lock, db:
        if db.execute("PRAGMA user_version").fetchone()[0] >= 3:
            return
        db.execute("BEGIN IMMEDIATE")
        if db.execute("PRAGMA user_version").fetchone()[0] < 3:
            db.execute("ALTER TABLE users ADD COLUMN max_stops INTEGER")
            db.execute("PRAGMA user_version=3")


def account_link_schema(db):
    preferences_schema(db)
    with lock, db:
        if db.execute("PRAGMA user_version").fetchone()[0] >= 4:
            return
        db.execute("BEGIN IMMEDIATE")
        if db.execute("PRAGMA user_version").fetchone()[0] < 4:
            db.execute("""CREATE TABLE account_links(token TEXT PRIMARY KEY, email TEXT UNIQUE,
                       purpose TEXT NOT NULL, created INTEGER, expires INTEGER)""")
            db.execute("DELETE FROM invitations WHERE owner=0")
            db.execute("PRAGMA user_version=4")


def migrate(db):
    account_link_schema(db)
    with lock, db:
        if db.execute("PRAGMA user_version").fetchone()[0] >= 5:
            return
        db.execute("BEGIN IMMEDIATE")
        if db.execute("PRAGMA user_version").fetchone()[0] < 5:
            db.execute("ALTER TABLE watches ADD COLUMN archived INTEGER NOT NULL DEFAULT 0")
            db.execute("PRAGMA user_version=5")

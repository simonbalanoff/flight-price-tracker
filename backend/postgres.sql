-- Fresh installations only. Apply as one transaction to an empty database.
CREATE TABLE users (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email text UNIQUE NOT NULL, password text NOT NULL,
    theme text DEFAULT 'system', origin text DEFAULT '', cabin text DEFAULT 'economy',
    verified integer DEFAULT 0, paused integer DEFAULT 0, max_stops integer
);
CREATE TABLE sessions (token text PRIMARY KEY, "user" bigint REFERENCES users, expires double precision);
CREATE TABLE invitations (token text PRIMARY KEY, expires bigint, owner integer);
CREATE TABLE account_links (token text PRIMARY KEY, email text UNIQUE, purpose text NOT NULL, created bigint, expires bigint);
CREATE TABLE attempts (ip text, stamp double precision, rowid bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY);
CREATE TABLE recent_searches (
    "user" bigint REFERENCES users, url text, label text, dates text, depart text,
    rowid bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY
);
CREATE INDEX recent_owner ON recent_searches ("user", rowid);
CREATE TABLE fares (
    checked_utc text, search text, airline text, usd integer, owner bigint REFERENCES users,
    rowid bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY
);
CREATE INDEX fare_owner ON fares(owner, search, airline, rowid);
CREATE TABLE watches (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    trip text, flight text, target integer, details text, market text, checked bigint, status text,
    owner bigint NOT NULL REFERENCES users, last_summary bigint DEFAULT 0, archived integer NOT NULL DEFAULT 0,
    UNIQUE(owner,trip,flight)
);
CREATE TABLE observations (
    watch bigint REFERENCES watches ON DELETE CASCADE, stamp bigint, price integer,
    rowid bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY
);
CREATE INDEX by_watch ON observations(watch, rowid);
CREATE TABLE mail_rules (
    owner bigint REFERENCES users, watch bigint, hours integer, crossing integer,
    percent integer, changed bigint, PRIMARY KEY(owner,watch)
);
CREATE TABLE mail_queue (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    watch bigint REFERENCES watches ON DELETE CASCADE, subject text, body text,
    due bigint, tries integer DEFAULT 0
);
CREATE TABLE mail_verify ("user" bigint PRIMARY KEY REFERENCES users, token text, stamp bigint, tries integer);
CREATE TABLE snapshots (
    token text, flight text, owner bigint NOT NULL, expires bigint NOT NULL,
    payload text NOT NULL, PRIMARY KEY(token,flight)
);
CREATE INDEX snapshot_expiry ON snapshots(expires);
CREATE TABLE scheduler (job text PRIMARY KEY, lease text NOT NULL, expires bigint NOT NULL);

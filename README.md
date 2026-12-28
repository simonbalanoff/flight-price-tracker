# Flight Tracker

A personal Google Flights tracker for friends and family. Search as a guest or sign in to save watches, fare history and preferences.

## Run locally

Start the app with `.venv/bin/python app.py` and open [Flight Tracker](http://127.0.0.1:5050). Keep the server running and the computer awake for six-hour fare checks. The browser can close.

For a fresh setup, use Python 3.12 and Node 24.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
```

Rebuild after frontend changes. For live editing, run `npm --prefix frontend run dev` alongside Flask.

## Accounts

For first-time setup, run `.venv/bin/python -m flask --app app owner-code` and enter the code under **Sign in** within 30 minutes. The owner inherits existing local watches and CLI history.

Use your profile to invite family members and set your home airport, cabin and stop limit. Invitations are single-use and expire after seven days. Keep the database private. This server runs on localhost.

## Email

Keep SMTP settings in the ignored `mail.toml` file at the project root. The required fields are `host`, `port`, `sender`, `username` and `password`. For Brevo, use the SMTP login and SMTP key. Port 465 uses implicit TLS. Other ports require STARTTLS.

Verify your address under **Watching → Email**. Choose a schedule, target crossings or percentage drops. Expand a watch to override the defaults. Stopping a watch deletes its history.

Google Flights can omit fares. Round-trip searches show starting prices until you select a return. Confirm the total and fare rules before booking.

## Offline checks

Run `.venv/bin/python -m unittest discover -s tests` and `node --test tests/filters.test.js`.

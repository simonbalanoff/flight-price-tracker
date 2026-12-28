# Flight Tracker

I built Flight Tracker to answer a question I kept coming back to while planning trips with friends and family. Has the price dropped on a flight I’d actually take?

Save a search with the airlines, travel times and stops that work for you. Flight Tracker checks Google Flights every six hours and can email you when a fare drops or hits your target. It runs on your own computer and doesn’t need a paid flight API or a browser extension.

![Watching dashboard with three trips from Chicago, their latest fares, price changes and targets](docs/images/watching.png)

*The screenshots use fictional trips and sample fares in US dollars.*

[Run locally](#run-locally) · [Set up email](#email-and-invitations) · [Development](#development)

## Watch a search

Say you want to fly nonstop from Chicago to Denver for $175 or less. Enter the airports and dates, choose **Nonstop** and set a **$175 target**. You’ll still see the $179 flight. A target highlights deals, while the price filter hides fares outside your budget.

Sort by price or travel time, narrow the list to flights you’d take, then choose **Watch search**. If a different flight becomes the cheapest match tomorrow, the watch picks it up.

![Nonstop Chicago to Denver results sorted by price, with a $162 United fare below the $175 target](docs/images/results.png)

You can share the results URL with someone else. Opening it runs the search again, so the fares may have changed. Your watches and settings stay in your account.

For a round trip, the outbound list shows starting prices. Choose a return to see the itinerary total. Google Flights can omit options, so confirm availability, baggage fees and fare rules before booking.

## Read the price history

Open a trip in **Watching** to see how the fare has changed. In this example, the cheapest matching flight is $162. That’s $13 below the target, even though the route price is lower still.

![Price chart with a solid blue watch line ending at $162, a dashed green route line at $149 and a dotted $175 target](docs/images/price-history.png)

| Line | What it measures |
| --- | --- |
| Solid blue | The lowest matching fare at each successful check since you started watching. |
| Dashed green | Google Flights’ route history, when available. It can include flights outside your filters and dates before you started watching. |
| Dotted target | Your budget, shown when it’s close to the plotted prices. |

Select a point to pin a date, or use the arrow keys to step through prices. A blank reading means there was no matching observation that day. Archive a watch to keep its history and stop checks. Deleting it removes the history too.

## Run locally

The app uses React, Flask and SQLite. These commands use Python 3.12 and Node.js 24 on macOS or Linux. Run them from the project root.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python app.py
```

Open [Flight Tracker](http://127.0.0.1:5050) to search as a guest. You can try a search before setting up an account or email.

### Create the first account

With the server running, open a second terminal in the project folder.

```sh
.venv/bin/python -m flask --app app owner-code
```

Choose **Sign in** and enter the private owner code within 30 minutes. The first account takes ownership of any existing local watches and command-line fare history. Set your home airport, cabin and stop limit in **Account → Search defaults**.

**Keep the computer awake and the server running for scheduled checks.** You can close the browser. The scheduler runs inside `app.py`, so starting only the frontend won’t check fares or send alerts.

## Email and invitations

Email is optional for personal tracking. To send alerts, invitations or password resets, create a private `mail.toml` beside `app.py`. Replace the example values with your SMTP provider’s settings.

```toml
host = "smtp.example.com"
port = 587
sender = "flights@example.com"
username = "your-smtp-login"
password = "your-smtp-key"
```

Port 465 uses implicit TLS. Other ports use STARTTLS. You can also set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SENDER`, `SMTP_USERNAME` and `SMTP_PASSWORD` in the server environment. These override the corresponding file values.

- **Account → Notifications** sets the schedule, minimum price drop and target alerts. Verify your address if prompted.
- **Watching → bell** lets a trip use the account defaults, use its own rules or stay muted. Turning off email for the whole account pauses all fare alerts while tracking continues.
- **Account → Invite someone** sends a single-use signup link valid for seven days. Only the owner can invite people. Password reset links expire after 30 minutes.

### Sharing with friends and family

By default, email links point to `127.0.0.1`, which only works on the computer running the app. Before inviting someone on another device, host the app at a reachable HTTPS address and set `TRACKER_URL` to that origin, such as `https://flights.example.com`. This setting alone won’t make the server reachable.

Keep the Flask development server local. For a hosted installation, arrange for one instance of the background scheduler to run. Importing the Flask app from a WSGI server doesn’t start it.

Keep `mail.toml`, `fares.sqlite3` and database backups private. The database contains account details and travel history. The repository ignores these local files.

## Development

Run `npm --prefix frontend run dev` alongside Flask for live frontend edits. Open the address Vite prints. Rebuild with `npm --prefix frontend run build` to serve the updated interface from Flask.

For a one-time fare check from the terminal, substitute a future departure date in the command below. The CLI compares each airline’s lowest fare with its previous observation. It doesn’t create a scheduled watch.

```sh
.venv/bin/python track.py ORD DEN 2027-02-12 --nonstop --target 175
```

Run the offline checks with temporary accounts and simulated email delivery.

```sh
.venv/bin/python -m unittest discover -s tests
node --test tests/filters.test.js
```

Flight Tracker is an independent project. It uses [fast-flights](https://pypi.org/project/fast-flights/) and reads fare data from Google Flights pages. Changes to those pages can interrupt searches or leave gaps in price history.

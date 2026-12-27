# Flight price tracker

Check Google Flights locally for one adult in economy, in USD. Each run makes
one search through [fast-flights](https://github.com/AWeirdDev/flights).
No API key, subscription, proxy service or cloud account is required.

## Run with Python 3.12 and Node 24

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
.venv/bin/python app.py
```

Open [the local tracker](http://127.0.0.1:5050). Type a city, airport name or code and select a suggestion. For a round trip, choose the departure and return in order. Search flights saves results to the same history as the CLI. Keep the terminal open while using the app. Press Ctrl+C to stop it.

For subsequent launches, run only `.venv/bin/python app.py`. Flask serves the built React interface and the API on the same port.

## Watching searches

Web searches include all airlines and economy tiers by default. Filter by airline on the results page. The URL stores the search and selected airline. Reopening it checks current fares. App links require access to a running instance.

For one-way fares, use **Booking options**. The United booking form is a manual fallback because its prefilled search can require a return date. Confirm fares and seat rules before booking.

Use **Flights** to narrow the list and **Trends** to compare the current matching fare with route-wide prices. Hover, tap or use the arrow keys on the chart to inspect observations. Switching tabs preserves the filters and updates the URL.

Choose **Watch search** from either tab. Confirm your route, dates and stop range, select all airlines or a subset of those returned, and optionally set a maximum price. Each check records the lowest available matching fare, even above your target. The app flags prices at or below the target. Different airline selections create separate watches. Reopen the same selection to update the price target or stop watching. Stopping deletes that watch and its samples. Existing individual-flight watches keep tracking their original flights.

The Python server checks saved searches every six hours while running, including after restarting when overdue. Keep the computer awake and connected for regular checks. The browser can close. Stop limits apply to the outbound and the return picker. Watches track the outbound estimate. Round-trip totals may change with the return options.

The chart for a watch uses successful observations in order. Missing results are flagged. Route charts use Google’s daily price series when available. Timing guidance uses [Google’s 2025 study](https://blog.google/products-and-platforms/products/search/holiday-travel-trends-2025/) for U.S.-origin round trips of 4–16 days. Neither series predicts the next price change.

## Booking options

Travelers need only a browser. **Booking options** opens the selected Google Flights itinerary. For a fresh United one-way result the backend first checks for a direct airline link. It requires one identifiable United seller option and matching flight numbers. If unavailable, choose the airline on Google Flights. For round trips, select **Choose return** beside an outbound flight. A follow-up search pins that flight and lists compatible returns with the price for the entire trip. Choosing a return opens Google Flights with both directions encoded. If Google cannot load the pairing, start a fresh search. The tracker never adds two independent one-way fares together. Always confirm the fare and terms before purchase.

The optional server lookup uses Playwright and Chrome on the server only, with a fresh browser session. Install the Python package with `.venv/bin/python -m pip install -r requirements-booking.txt` on a host with Chrome. The normal itinerary and airline search links work without this optional setup. No United redirect is saved.

## Development

With Flask running, use `npm --prefix frontend run dev` in another terminal for Vite live reload. Open the URL printed by Vite. It proxies /api to Flask. Rebuild after frontend changes to update port 5050.

- `frontend/src` contains the React form, airport suggestions and DayPicker calendar.
- `backend/api.py` exposes GET /api/airports, POST /api/search and GET /api/history.
- `track.py` handles Google Flights and local SQLite storage for both clients.

## Command line

```sh
.venv/bin/python track.py DEN LAX 2027-02-12 --return-date 2027-02-16 --nonstop --airline UA --airline AA --airline DL --airline WN --target 250
```

Replace the example airports and dates. Omit --return-date for one way,
--nonstop to include connections, or all --airline flags to include any carrier.
UA is United, AA American, DL Delta and WN Southwest.

Run the same command again to compare each airline's lowest returned fare
with its last observation. Changing the target preserves the comparison.
Target matches are flagged in the results. No background job is installed.
To automate, schedule the command with absolute paths on your own computer.
Keep checks infrequent and respect site terms and rate limits.

View recent history from the project directory with SQLite.

```sh
sqlite3 -header -column fares.sqlite3 'SELECT * FROM fares ORDER BY rowid DESC LIMIT 30'
```

## Limits

The unofficial parser reads a subset of Google Flights results. Missing airlines
or fares can reflect incomplete results, a blocked request or a site change.
Round-trip prices are displayed estimates associated with outbound options.
Confirm the return flight, fare class, baggage fees and final price using the
printed search link before booking. Failed or empty searches add no history.

For automatic email alerts on significant changes, turn on
[Google Flights price tracking](https://support.google.com/travel/answer/6235879).

Run offline tests with `.venv/bin/python -m unittest`.

# Flight price tracker

Check Google Flights locally in USD for up to nine travelers. Searches use [fast-flights](https://github.com/AWeirdDev/flights).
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

Choose adults, children and a cabin on the web form. At least one adult is required. Prices and targets apply to the whole party. Recent searches stay in this browser until cleared or displaced by six newer searches. Use the sun or moon in the header to switch themes.

## Before sharing

This is a single-user app. Run it on loopback only. Anyone with access to the server can see and change all saved searches and notification settings. Keep the SQLite database private. A public deployment would need authentication, per-user data separation, limits on requests to the fare provider and a production server with a single scheduled checker. Desktop notifications run on the computer running Python.

## Filtering and comparing

The **Flights** tab contains flight filters and sorting. **Explore** groups alternative dates, airports and bag quotes. **Trends** shows the route history and guidance. Use the arrow keys on the tab bar to switch views.

Successful outbound web results are cached in memory for five minutes. **Refresh fares** requests a new quote. Cached results and previews do not write additional history. Scheduled checks bypass the cache. If some explicitly requested airlines are missing, a full search can make one extra lookup for those carriers.

- **Month** scans one date at a time on request. Round trips keep the same length. Stop at any time and resume remaining dates. Two consecutive errors pause the scan.
- **Airports** lets you select alternatives within 100 miles of either endpoint. Distances are straight-line estimates and some airports have no scheduled flights.
- **Fare details** compares quotes for matching flight numbers with and without a bag request. Availability and prices can change between requests. Seat selection and refund rules still need airline confirmation.
- Bookmark two or more options to open **Compare** and see the flights side by side.

Open **Fare preferences & airlines** to request estimated bag fees, exclude basic economy or avoid self-transfers. Enter airline codes such as UA or AA to query those carriers directly through Google Flights if broad results are incomplete. Confirm bag fees, seat selection and refunds with the airline.

**Compare nearby dates** checks up to two days either side, shifting both dates together for round trips. The four extra searches run one at a time and previews stay out of history. Change filters to recompare without refetching. Select a date to open its results. Temporary connection failures get one retry.

Web searches start with all airlines and economy tiers. Combine airlines, a USD price range, elapsed travel time, local departure and arrival windows, same-day arrival, exact stops, connection airport and maximum time per layover. A time window ending earlier than it starts spans midnight. Flight durations include connections. Filters narrow the returned options within your original stop limits.

Use the sort menu and arrow to change the order. Bookmark flights and select **Shortlist** to compare them in any order. Shortlists are temporary. The results URL remembers outbound filters, sorting and the current tab. Reopening it uses the same cache policy. App links require access to a running instance.

Returns inherit the airlines, price range and sorting. Set return timing and connection filters separately. Prices in the return picker cover both directions.

## Watching searches

Use **Flights** to narrow the list and **Trends** to compare the current matching fare with route-wide prices. Hover, tap or use the arrow keys on the chart to inspect observations. Switching tabs preserves the filters and updates the URL.

Choose **Watch search** from either tab. Confirm your route, dates and stop range, select all airlines or a subset of those returned, and optionally set a target price. Watches use the outbound filters. A maximum price filter excludes more expensive offers. A target price keeps those observations and flags deals. The app flags prices at or below the target. Different airline selections create separate watches. Reopen the same selection to update the price target or stop watching. Stopping deletes that watch and its samples. Existing individual-flight watches keep tracking their original flights.

The Python server normally checks saved searches every six hours while running, including after restarting when overdue. Keep the computer awake and connected for regular checks. The browser can close. Stop limits apply to the outbound and the return picker. Whole-search watches track starting prices. Under **Choose return**, use the eye beside a return to watch that exact combination at its combined price. This uses the search target and requires an additional return lookup for each distinct outbound during a check. Missing flights or failed requests preserve the last confirmed price.

Open [Watching](http://127.0.0.1:5050/#watching) and search by route, airline, flight number or city. Expand a row for details. Edit or clear a target without resetting its history. Stopping a watch requires confirmation and removes its observations. **Alerts** opens the notification settings.

**Watching** groups active watches, price drops, target matches and checks needing attention. Expired watches move to **Archived** automatically and retain their history. Failed requests are retried after one hour. A successful search with no matching fares stays on the regular six-hour schedule.

**Mac alerts** use local macOS notifications through osascript while the Python server is running. They work with the browser closed. Allow Script Editor notifications in macOS if prompted. Alternatively, enable **Price alerts** in a supported desktop browser and keep a tab open. Both options are opt-in. Set **Drop ≥** to a whole percentage and leave the field to save. Zero includes any drop. Crossing a target always qualifies. Mac alerts compare consecutive successful checks. Browser alerts compare prices seen by the browser.

Booking suggestions compare the current price with the median of at least five previous successful watch checks. A target match or a price at least 10% below the median suggests considering booking. At least 10% above the median with more than three weeks left suggests waiting. After at least eight previous checks within 5% of today's price with a known next observation, the app reports a majority direction when available. If at least 65% rose, it suggests comparing now before suggesting a wait. Volatility is the standard deviation of percentage changes over up to 14 recent checks. Moderate trend confidence requires at least ten changes, at least 60% directional agreement and volatility below 5%. These labels describe historical consistency. They are heuristic and carry no guarantee about future prices. Closely spaced checks can reflect the same fare.

The chart for a watch uses successful observations in order. Missing results are flagged. Route charts use Google’s daily price series when available. Timing guidance uses [Google’s 2025 study](https://blog.google/products-and-platforms/products/search/holiday-travel-trends-2025/) for U.S.-origin round trips of 4–16 days. Neither series predicts the next price change.

## Booking options

Each flight has one **Google Flights** link. It opens the selected itinerary in a new tab. For round trips, the link opens Google Flights with the outbound selected. To select both flights in the tracker, click **Choose return** under the price and select a return. Prices in the picker include both flights. Confirm the itinerary and fare before purchase.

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

Run offline tests with `.venv/bin/python -m unittest` and `node --test frontend/*.test.js`.

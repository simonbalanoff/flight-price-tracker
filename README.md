# Flight Tracker

I built Flight Tracker for the trips I plan with friends and family. I wanted to know when the price dropped on a flight I’d actually take.

Save a search with the airlines, travel times and stops that work for you. Flight Tracker checks Google Flights every six hours and can email you when a fare drops or hits your target. It doesn’t need a paid flight API or a browser extension.

![Watching dashboard with three trips from Chicago, their latest fares, price changes and targets](docs/images/watching.png)

*The screenshots use fictional trips and sample fares in US dollars.*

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

## Email alerts

For the Denver trip, you might only want an email when the fare reaches $175. For a trip with flexible dates, a weekly update might be enough.

Choose a schedule, a minimum percentage drop or a target price alert in **Account → Notifications**. Each watch can follow those defaults, use its own rules or stay muted while it keeps collecting prices.

## Sharing with friends and family

Anyone can search as a guest. Friends and family join by email invitation and get their own watches, recent searches and notification settings. Each person can also save a home airport, preferred cabin and maximum number of stops.

---

Built with React, Flask and SQLite. Flight Tracker is an independent project that uses [fast-flights](https://pypi.org/project/fast-flights/) to read fare data from Google Flights.

// Only link to known airline domains. Airline sites can reset search fields.
// A text fragment asks browsers to highlight the number when it is displayed.
export function airlineLink(f, trip) {
  const { origin, destination, depart, back } = trip;
  const code = f.code === "multi" ? f.numbers[0].split(" ")[0] : f.code;
  const shortDate = (d) =>
    d.split("-").slice(1).join("/") + "/" + d.slice(0, 4);
  const slice = (orig, dest, date) => ({
    orig,
    dest,
    date,
    origNearby: false,
    destNearby: false,
  });
  let url;
  switch (code) {
    case "UA":
      // United sometimes interprets a one-way results URL as a round trip.
      if (!back)
        return {
          href: "https://www.united.com/en/us/book-flight/united-reservations",
          label: "United booking form",
        };

      url = new URL("https://www.united.com/en/us/fsr/choose-flights");
      url.search = new URLSearchParams({
        f: origin,
        t: destination,
        d: depart,
        r: back,
        tt: "1",
        sc: 7,
        px: 1,
        taxng: 1,
        clm: 7,
        st: "bestmatches",
      });
      break;
    case "WN":
      url = new URL("https://www.southwest.com/air/booking/select-depart.html");
      url.search = new URLSearchParams({
        originationAirportCode: origin,
        destinationAirportCode: destination,
        departureDate: depart,
        ...(back ? { returnDate: back } : {}),
        tripType: back ? "roundtrip" : "oneway",
        adultPassengersCount: 1,
        passengerType: "ADULT",
        fareType: "USD",
      });
      break;
    case "AA": {
      url = new URL("https://www.aa.com/booking/search");
      const slices = [slice(origin, destination, depart)];
      if (back) slices.push(slice(destination, origin, back));
      url.search = new URLSearchParams({
        slices: JSON.stringify(slices),
        type: back ? "RoundTrip" : "OneWay",
        passengers: 1,
        awardBooking: false,
      });
      break;
    }
    case "DL":
      url = new URL("https://www.delta.com/flight-search/book-a-flight");
      url.search = new URLSearchParams({
        tripType: back ? "ROUND_TRIP" : "ONE_WAY",
        originCity: origin,
        destinationCity: destination,
        departureDate: shortDate(depart),
        ...(back ? { returnDate: shortDate(back) } : {}),
        paxCount: 1,
      });
      break;
    default: {
      const sites = {
        F9: "flyfrontier.com",
        NK: "spirit.com",
        B6: "jetblue.com",
        AS: "alaskaair.com",
        SY: "suncountry.com",
        G4: "allegiantair.com",
        AC: "aircanada.com",
        BA: "britishairways.com",
        LH: "lufthansa.com",
        AF: "airfrance.com",
        KL: "klm.com",
        HA: "hawaiianairlines.com",
        MX: "flybreeze.com",
        XP: "aveloair.com",
      };
      return Object.hasOwn(sites, code)
        ? { href: "https://www." + sites[code] + "/", label: "Airline site" }
        : null;
    }
  }
  url.hash = ":~:text=" + encodeURIComponent(f.numbers[0]);
  return { href: url.href, label: "Airline search" };
}

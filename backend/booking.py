"""Resolve an airline handoff only on an explicit click, in a fresh browser."""
import re
from threading import BoundedSemaphore
from time import monotonic
from urllib.parse import parse_qs, urlsplit

# Do not spawn a pool of browsers for concurrent clicks.
browser_slot = BoundedSemaphore(1)


def united_destination(url):
    """Only accept the HTTPS itinerary handoff, never an arbitrary redirect."""
    if not url or any(c.isspace() or ord(c) < 32 or c == "\\" for c in url):
        return False
    try:
        parts = urlsplit(url)
    except ValueError:
        return False
    return (parts.scheme == "https" and parts.netloc == "www.united.com"
            and parts.path == "/en/us/uatravel"
            and bool(parse_qs(parts.query).get("encodedParameters")))


def matches_page(text, numbers):
    return bool(numbers) and all(
        re.fullmatch(r"UA [0-9]{1,4}", n) and
        re.search(r"\bUA\s*" + n[3:] + r"\b", text, re.I)
        for n in numbers
    )


def offer(page, numbers):
    if not matches_page(page.locator("body").inner_text(timeout=500), numbers):
        return None
    # Require a unique, visible seller card. Multiple fare tiers need human input.
    controls = page.locator('button:visible, a:visible, [role="button"]:visible').filter(
        has_text=re.compile(r"^\s*(Continue|Select)\s*$", re.I))
    candidates = []
    for button in controls.all():
        if button.evaluate("""button => {
          for (let el=button.parentElement; el && el!==document.body; el=el.parentElement) {
            const text=el.innerText
            if (text.length>750) break
            if (!/\\bBook with United(?: Airlines)?\\b/i.test(text)) continue
            const actions=[...el.querySelectorAll('button,a,[role=button]')]
              .filter(b=>b.getClientRects().length && /^(Continue|Select)$/i.test(b.innerText.trim()))
            return actions.length===1 && (text.match(/\\bBook with\\b/gi)||[]).length===1
              && !/operated by|separate tickets|travel agency|book through/i.test(text)
          }
          return false
        }""", timeout=500):
            candidates.append(button)
    return candidates[0] if len(candidates) == 1 else None


def resolve_page(context, item):
    destination = []
    selecting = False

    def navigation(route):
        req = route.request
        if not req.is_navigation_request():
            return route.continue_()
        if selecting and req.method == "GET" and united_destination(req.url):
            # Stop before the airline consumes a potentially single-use link.
            destination.append(req.url)
            return route.abort()
        parts = urlsplit(req.url)
        if parts.scheme == "https" and parts.netloc == "www.google.com":
            if selecting and parts.path == "/travel/clk/f":
                # Inspect the redirect before Chrome can automatically follow it.
                response = route.fetch(max_redirects=0, timeout=2500)
                if response.status in (301, 302, 303):
                    location = response.headers.get("location")
                    if united_destination(location):
                        destination.append(location)
                    return route.abort()
                if response.status == 200:
                    return route.fulfill(response=response)
            elif parts.path == "/travel/flights/booking":
                return route.continue_()
        return route.abort()

    context.route("**/*", navigation)
    page = context.new_page()
    page.set_default_timeout(800)
    page.goto(item["itinerary"], wait_until="domcontentloaded", timeout=4500)
    page.get_by_text(re.compile("Book with United", re.I)).first.wait_for(timeout=3000)
    if urlsplit(page.url).path != "/travel/flights/booking":
        return None
    button = offer(page, item["numbers"])
    if button is None:
        return None
    href = button.get_attribute("href")
    if united_destination(href):
        return href
    # Use the public seller selection once. Never submit an airline form.
    selecting = True
    button.click(no_wait_after=True)
    deadline = monotonic() + 3
    while not destination and monotonic() < deadline and not page.is_closed():
        page.wait_for_timeout(100)
    return destination[0] if len(set(destination)) == 1 else None


def resolve(item):
    if item.get("code") != "UA" or not item.get("numbers") or not all(
            re.fullmatch(r"UA [0-9]{1,4}", n) for n in item["numbers"]):
        return None
    url = urlsplit(item.get("itinerary", ""))
    if (url.scheme, url.netloc, url.path) != (
            "https", "www.google.com", "/travel/flights/booking"):
        return None
    if not browser_slot.acquire(blocking=False):
        return None
    try:
        from playwright.sync_api import Error, sync_playwright
        with sync_playwright() as playwright:
            try:
                browser = playwright.chromium.launch(channel="chrome", timeout=3500)
                return resolve_page(browser.new_context(service_workers="block"), item)
            except Error:
                return None
    except ImportError:
        return None
    finally:
        browser_slot.release()

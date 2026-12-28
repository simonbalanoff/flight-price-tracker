export function navigate(destination, replace = false) {
  history[replace ? "replaceState" : "pushState"](null, "", destination);
  window.dispatchEvent(new Event("appnavigate"));
  window.scrollTo(0, 0);
}

export function followLink(event) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  const link = event.target.closest("a[href]");
  if (
    !link ||
    link.target ||
    link.hasAttribute("download") ||
    link.origin !== location.origin ||
    !["/", "/results", "/profile"].includes(link.pathname)
  )
    return;
  event.preventDefault();
  navigate(link.href);
}

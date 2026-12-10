// Django REST Framework may return absolute URLs for its own host.
// Follow pagination through the same first-party proxy as every other API call.
export function firstPartyPagePath(next, origin = window.location.origin) {
  if (!next) return null;
  const page = new URL(next, origin + "/api/");
  const backend = new URL(process.env.REACT_APP_API_ORIGIN || "https://spoodlespace.herokuapp.com");
  const isFrontend = page.origin === origin;
  const isBackend = page.hostname === backend.hostname &&
    page.port === backend.port && ["http:", "https:"].includes(page.protocol);
  if (page.username || page.password || (!isFrontend && !isBackend)) {
    throw new Error("Unexpected pagination origin");
  }
  if (isFrontend && !page.pathname.startsWith("/api/")) {
    throw new Error("Unexpected pagination path");
  }
  const route = isFrontend ? page.pathname.slice(5) : page.pathname.replace(/^\//, "");
  return route + page.search;
}

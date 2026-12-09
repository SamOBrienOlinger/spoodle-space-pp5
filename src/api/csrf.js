// Keep CSRF tokens in request memory only. Never send them to an external URL.
export function createCsrfInterceptor(fetchToken) {
  let pending;
  return async config => {
    const method = (config.method || "get").toUpperCase();
    if (["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)) return config;
    const url = config.url;
    if (config.baseURL !== "/api/" || typeof url !== "string" ||
        /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url) || /[\\\s]/.test(url)) {
      throw new Error("Unsafe API request destination");
    }
    const resolved = new URL(url.replace(/^\/+/, ""), window.location.origin + "/api/");
    if (resolved.origin !== window.location.origin || !resolved.pathname.startsWith("/api/")) {
      throw new Error("Unsafe API request destination");
    }
    if (!pending) {
      pending = Promise.resolve().then(fetchToken).then(({data}) => {
        if (typeof data?.csrfToken !== "string" || !data.csrfToken) {
          throw new Error("CSRF token was not available");
        }
        return data.csrfToken;
      }).finally(() => { pending = null; });
    }
    const token = await pending;
    config.headers = config.headers || {};
    if (typeof config.headers.set === "function") config.headers.set("X-CSRFToken", token);
    else config.headers["X-CSRFToken"] = token;
    return config;
  };
}

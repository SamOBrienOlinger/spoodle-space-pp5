const fs = require("fs");
const http = require("http");
const https = require("https");
const path = require("path");

const defaultBuildDirectory = path.join(__dirname, "build");
const publicFrontendHosts = new Set([
  "spoodle-space-pp5.herokuapp.com",
  "spoodlespace.socialfabricsoftware.com",
]);
const contentTypes = {
  ".css": "text/css; charset=UTF-8",
  ".html": "text/html; charset=UTF-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "application/javascript; charset=UTF-8",
  ".json": "application/json; charset=UTF-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};
const hopByHop = new Set(["connection", "keep-alive", "proxy-authenticate",
  "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"]);
const filteredHeaders = (headers) => {
  const result = {};
  const nominated = String(headers.connection || "").toLowerCase().split(",").map(s => s.trim());
  for (const [key, value] of Object.entries(headers)) {
    if (!hopByHop.has(key) && !nominated.includes(key)) result[key] = value;
  }
  return result;
};

function resolveTarget(value) {
  const target = new URL(value);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(target.hostname);
  if ((target.protocol !== "https:" && !(local && target.protocol === "http:")) ||
      target.username || target.password || target.pathname !== "/" || target.search || target.hash) {
    throw new Error("API_TARGET must be an HTTPS origin (HTTP loopback is allowed for isolated tests).");
  }
  return target;
}

function sendError(response, status, detail) {
  if (response.headersSent) { response.destroy(); return; }
  response.writeHead(status, {
    "Content-Type": "application/json; charset=UTF-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify({ detail }));
}

function createServer({
  buildDirectory = defaultBuildDirectory,
  apiTarget = process.env.API_TARGET || "https://spoodlespace.herokuapp.com",
  proxyTimeout = 20000,
  enforceHerokuHttps = Boolean(process.env.DYNO),
} = {}) {
  const target = resolveTarget(apiTarget);
  const buildRoot = path.resolve(buildDirectory);

  function proxyApiRequest(request, response, requestUrl) {
    const unsafe = !["GET", "HEAD", "OPTIONS", "TRACE"].includes(request.method);
    const origin = request.headers.origin;
    const referer = request.headers.referer;
    function sameFrontend(value, originHeader) {
      try {
        if (typeof value !== "string" || /\s|\\/.test(value)) return false;
        const parsed = new URL(value);
        const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname);
        if (parsed.username || parsed.password || parsed.hash ||
            (parsed.protocol !== "https:" && !(loopback && parsed.protocol === "http:")) ||
            (originHeader && value !== parsed.origin)) return false;
        const expected = new URL(parsed.protocol + "//" + request.headers.host);
        return parsed.origin === expected.origin && expected.pathname === "/" &&
          !expected.username && !expected.password && !expected.search && !expected.hash;
      } catch { return false; }
    }
    const fetchSite = String(request.headers["sec-fetch-site"] || "").toLowerCase();
    if (unsafe && ((origin !== undefined && !sameFrontend(origin, true)) ||
        (referer !== undefined && !sameFrontend(referer, false)) ||
        ["cross-site", "same-site"].includes(fetchSite))) {
      request.resume();
      sendError(response, 403, "Cross-site API writes are not permitted.");
      return;
    }

    const targetPath = (requestUrl.pathname.slice(4) || "/") + requestUrl.search;
    const headers = { ...filteredHeaders(request.headers), host: target.host };
    // Do not trust forwarding headers supplied by the client.
    delete headers.forwarded;
    delete headers["x-forwarded-host"];
    delete headers["x-forwarded-proto"];
    delete headers["x-forwarded-port"];
    delete headers["x-forwarded-for"];
    // Translate only validated browser origin evidence to Django's upstream origin.
    // Never invent Origin/Referer for a request without either header; Django
    // independently requires a valid CSRF cookie/token for every REST write.
    if (unsafe && (origin !== undefined || referer !== undefined)) {
      headers.origin = target.origin;
      headers.referer = target.origin + "/";
    }
    const transport = target.protocol === "https:" ? https : http;
    const upstream = transport.request({
      protocol: target.protocol,
      hostname: target.hostname.replace(/^\[|\]$/g, ""),
      port: target.port || (target.protocol === "https:" ? 443 : 80),
      method: request.method,
      path: targetPath,
      headers,
    }, (upstreamResponse) => {
      const responseHeaders = filteredHeaders(upstreamResponse.headers);
      if (upstreamResponse.statusCode >= 300 && upstreamResponse.statusCode < 400 &&
          responseHeaders.location !== undefined) {
        // Django's slash redirects address the backend root. Keep the browser
        // on the first-party API path, including for relative/absolute targets.
        // Reject foreign redirects rather than replaying credentials or a 307
        // request body to a destination outside the configured API.
        try {
          const location = responseHeaders.location;
          if (typeof location !== "string" || /[\s\\]/.test(location)) throw new Error("Invalid redirect");
          const redirect = new URL(location, new URL(targetPath, target));
          if (redirect.origin !== target.origin || redirect.username || redirect.password) {
            throw new Error("Unexpected redirect origin");
          }
          responseHeaders.location = "/api" + redirect.pathname + redirect.search + redirect.hash;
        } catch {
          upstreamResponse.resume();
          sendError(response, 502, "API returned an unsafe redirect.");
          return;
        }
      }
      if (responseHeaders["set-cookie"]) {
        responseHeaders["set-cookie"] = responseHeaders["set-cookie"].map(
          cookie => cookie.replace(/;\s*Domain=[^;]+/ig, "")
        );
      }
      // Never permit a shared cache to store authenticated responses.
      responseHeaders["cache-control"] = "private, no-store";
      responseHeaders["x-content-type-options"] = "nosniff";
      response.writeHead(upstreamResponse.statusCode, responseHeaders);
      upstreamResponse.on("error", () => response.destroy());
      upstreamResponse.pipe(response);
    });
    upstream.setTimeout(proxyTimeout, () => {
      upstream.destroy();
      sendError(response, 504, "API response timed out.");
    });
    upstream.on("error", () => {
      if (!response.destroyed && !response.writableEnded) {
        sendError(response, 502, "API temporarily unavailable.");
      }
    });
    request.on("aborted", () => upstream.destroy());
    response.on("close", () => { if (!response.writableEnded) upstream.destroy(); });
    request.pipe(upstream);
  }

  function serveFrontend(request, response, requestUrl) {
    if (!["GET", "HEAD"].includes(request.method)) {
      sendError(response, 405, "Method not allowed.");
      return;
    }
    let decoded;
    try { decoded = decodeURIComponent(requestUrl.pathname); }
    catch { sendError(response, 400, "Invalid request path."); return; }
    if (decoded.includes("\0") || decoded.includes("\\") || decoded.split("/").includes("..")) {
      sendError(response, 400, "Invalid request path.");
      return;
    }
    const candidate = path.resolve(buildRoot, "." + decoded);
    const relative = path.relative(buildRoot, candidate);
    if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
      sendError(response, 400, "Invalid request path.");
      return;
    }
    fs.stat(candidate, (error, stats) => {
      const exists = !error && stats.isFile();
      if (!exists && path.extname(decoded)) {
        sendError(response, 404, "Asset not found.");
        return;
      }
      const filename = exists ? candidate : path.join(buildRoot, "index.html");
      fs.readFile(filename, (readError, contents) => {
        if (readError) {
          sendError(response, 503, "Unable to load SpoodleSpace.");
          return;
        }
        response.writeHead(200, {
          "Content-Type": contentTypes[path.extname(filename)] || "application/octet-stream",
          "Cache-Control": path.extname(filename) === ".html" ? "no-cache" : "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        });
        response.end(request.method === "HEAD" ? undefined : contents);
      });
    });
  }

  return http.createServer((request, response) => {
    if (!request.url || !request.url.startsWith("/") || request.url.startsWith("//") || /[\\\s]/.test(request.url)) {
      sendError(response, 400, "Invalid request target.");
      return;
    }
    let requestUrl;
    try { requestUrl = new URL(request.url, "http://localhost"); }
    catch { sendError(response, 400, "Invalid request URL."); return; }
    // Only Heroku's trusted router may supply the original connection scheme.
    // Exact known hosts keep both redirects and origin validation independent
    // of client-supplied forwarding headers or an injected Host value.
    if (enforceHerokuHttps) {
      const host = String(request.headers.host || "").toLowerCase();
      const protocol = request.headers["x-forwarded-proto"];
      if (!publicFrontendHosts.has(host) || !["http", "https"].includes(protocol)) {
        request.resume();
        sendError(response, 400, "Invalid public request routing.");
        return;
      }
      if (protocol === "http") {
        request.resume();
        response.writeHead(308, {
          Location: "https://" + host + requestUrl.pathname + requestUrl.search,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        response.end();
        return;
      }
    }
    if (requestUrl.pathname === "/api" || requestUrl.pathname.startsWith("/api/")) {
      proxyApiRequest(request, response, requestUrl);
    } else {
      serveFrontend(request, response, requestUrl);
    }
  });
}

module.exports = { createServer };

if (require.main === module) {
  const port = process.env.PORT || 3000;
  createServer().listen(port, () => console.log("SpoodleSpace frontend listening on port " + port));
}

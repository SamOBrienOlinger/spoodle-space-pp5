// Real HTTP requests through the actual Node proxy, with an isolated fake upstream.
// No production credentials, accounts or Cloudinary requests.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createServer } = require("../server");

const listen = server => new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const close = server => new Promise(resolve => { server.close(resolve); server.closeAllConnections?.(); });

test("first-party proxy forwards API queries, request bodies and cookies, rejects unsafe origins and serves deep links", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "spoodle-proxy-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>live build fixture</html>");
  let calls = 0;
  const backend = http.createServer(async (req, res) => {
    calls++;
    const body = [];
    for await (const chunk of req) body.push(chunk);
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Set-Cookie": ["my-app-auth=fixture; Domain=backend.test; Path=/; HttpOnly; Secure; SameSite=Lax"],
    });
    res.end(JSON.stringify({ path: req.url, body: Buffer.concat(body).toString(), cookie: req.headers.cookie || null, ...(req.method === "POST" ? {origin:req.headers.origin,referer:req.headers.referer,csrf:req.headers["x-csrftoken"]} : {}) }));
  });
  const port = await listen(backend);
  const frontend = createServer({ buildDirectory: root, apiTarget: "http://127.0.0.1:" + port, proxyTimeout: 2000 });
  const origin = "http://127.0.0.1:" + await listen(frontend);
  try {
    let response = await fetch(origin + "/api/posts/?page=2", { headers: { Cookie: "my-app-auth=fixture" } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { path: "/posts/?page=2", body: "", cookie: "my-app-auth=fixture" });
    assert.match(response.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Lax/);
    assert.doesNotMatch(response.headers.get("set-cookie"), /Domain=/i);
    assert.match(response.headers.get("cache-control"), /no-store/);
    response = await fetch(origin + "/api?check=1");
    assert.equal((await response.json()).path, "/?check=1");
    response = await fetch(origin + "/api/dj-rest-auth/login/", {
      method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "X-CSRFToken": "synthetic-token" }, body: '{"username":"isolated"}',
    });
    assert.equal(response.status, 200);
    const forwarded = await response.json();
    assert.equal(forwarded.body, '{"username":"isolated"}');
    assert.equal(forwarded.origin, "http://127.0.0.1:" + port);
    assert.equal(forwarded.referer, forwarded.origin + "/");
    assert.equal(forwarded.csrf, "synthetic-token");
    const before = calls;
    response = await fetch(origin + "/api/posts/", { method: "POST", headers: { Origin: "https://unrelated.example" }, body: "{}" });
    assert.equal(response.status, 403);
    assert.equal(calls, before);
    for (const headers of [{Origin:"null"}, {Origin:origin,Referer:"https://unrelated.example/"}, {"Sec-Fetch-Site":"same-site"}, {"Sec-Fetch-Site":"cross-site"}]) {
      response = await fetch(origin + "/api/posts/", {method:"POST",headers,body:"{}"});
      assert.equal(response.status,403);
      assert.equal(calls,before);
    }
    response = await fetch(origin + "/api/posts/", {method:"POST",headers:{Referer:origin+"/feed", "X-CSRFToken":"synthetic-token"},body:"{}"});
    assert.equal(response.status,200);
    assert.equal((await response.json()).origin,"http://127.0.0.1:" + port);
    response = await fetch(origin + "/signin");
    assert.equal(response.status, 200);
    assert.match(await response.text(), /live build fixture/);
    assert.equal((await fetch(origin + "/static/missing.js")).status, 404);
    assert.equal((await fetch(origin + "/%ZZ")).status, 400);
    assert.equal((await fetch(origin + "/%2e%2e%2fprivate.txt")).status, 400);
    assert.equal((await fetch(origin + "/signin", { method: "POST" })).status, 405);
    await close(backend);
    response = await fetch(origin + "/api/posts/");
    assert.equal(response.status, 502);
    assert.match(response.headers.get("content-type"), /application\/json/);
  } finally {
    await close(frontend);
    if (backend.listening) await close(backend);
    await fs.rm(root, { recursive: true, force: true });
  }
});
test("reject non-loopback HTTP or credential-bearing API targets", () => {
  assert.throws(() => createServer({ apiTarget: "http://example.test" }));
  assert.throws(() => createServer({ apiTarget: "https://user:password@example.test" }));
});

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

test("API redirects stay on the first-party proxy and reject foreign destinations", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "spoodle-redirect-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>frontend fallback must not be returned</html>");
  let upstreamOrigin;
  const backend = http.createServer(async (req, res) => {
    const url = new URL(req.url, upstreamOrigin);
    const routes = {
      "/posts": "/posts/?search=dog%20walk&page=2",
      "/absolute": upstreamOrigin + "/posts/?page=2#comments",
      "/relative/start": "../posts/?page=3",
      "/network": "//" + new URL(upstreamOrigin).host + "/posts/",
      "/foreign": "https://unrelated.example/posts/",
      "/foreign-network": "//unrelated.example/posts/",
      "/credentials": upstreamOrigin.replace("://", "://user:password@") + "/posts/",
      "/scheme": "javascript:alert(1)",
      "/backslash": "/\\unrelated.example/posts/",
      "/body-redirect": "/body-final/?retained=yes",
    };
    if (routes[url.pathname]) {
      res.writeHead(url.pathname === "/body-redirect" ? 307 : 301, {Location:routes[url.pathname]});
      res.end();
      return;
    }
    const body = [];
    for await (const chunk of req) body.push(chunk);
    res.writeHead(200, {"Content-Type":"application/json"});
    res.end(JSON.stringify({path:req.url,method:req.method,body:Buffer.concat(body).toString()}));
  });
  upstreamOrigin = "http://127.0.0.1:" + await listen(backend);
  const frontend = createServer({buildDirectory:root,apiTarget:upstreamOrigin});
  const origin = "http://127.0.0.1:" + await listen(frontend);
  try {
    for (const [route, destination] of [
      ["/posts", "/api/posts/?search=dog%20walk&page=2"],
      ["/absolute", "/api/posts/?page=2#comments"],
      ["/relative/start", "/api/posts/?page=3"],
      ["/network", "/api/posts/"],
    ]) {
      const redirect = await fetch(origin + "/api" + route, {redirect:"manual"});
      assert.equal(redirect.status,301);
      assert.equal(redirect.headers.get("location"),destination);
      assert.equal(redirect.headers.get("cache-control"),"private, no-store");
      const followed = await fetch(origin + "/api" + route);
      assert.equal(followed.status,200);
      assert.match(followed.headers.get("content-type"),/application\/json/);
      assert.equal((await followed.json()).path,destination.slice(4).split("#")[0]);
    }
    for (const route of ["foreign","foreign-network","credentials","scheme","backslash"]) {
      const response = await fetch(origin + "/api/" + route,{redirect:"manual"});
      assert.equal(response.status,502,route + " must fail closed");
      assert.equal(response.headers.get("location"),null);
      assert.match(response.headers.get("cache-control"),/no-store/);
      assert.match(response.headers.get("content-type"),/application\/json/);
      assert.equal((await response.json()).detail,"API returned an unsafe redirect.");
    }
    const retained = await fetch(origin + "/api/body-redirect", {
      method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:'{"synthetic":"retained"}',
    });
    assert.equal(retained.status,200);
    assert.deepEqual(await retained.json(),{path:"/body-final/?retained=yes",method:"POST",body:'{"synthetic":"retained"}'});
  } finally {
    await close(frontend);
    await close(backend);
    await fs.rm(root,{recursive:true,force:true});
  }
});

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

test("Heroku HTTP redirects only to exact public HTTPS hosts before serving or proxying", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "spoodle-https-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>live build fixture</html>");
  let upstreamCalls = 0;
  const backend = http.createServer((req, res) => {
    upstreamCalls++;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end("{}");
  });
  const backendPort = await listen(backend);
  const frontend = createServer({
    buildDirectory: root,
    apiTarget: "http://127.0.0.1:" + backendPort,
    enforceHerokuHttps: true,
  });
  const port = await listen(frontend);
  const probe = ({ host = "spoodle-space-pp5.herokuapp.com", protocol = "http", pathname = "/signin?from=%2Ffeed", method = "GET", headers = {}, body } = {}) =>
    new Promise((resolve, reject) => {
      const requestHeaders = { Host: host, ...headers };
      if (protocol !== null) requestHeaders["X-Forwarded-Proto"] = protocol;
      const req = http.request({ hostname: "127.0.0.1", port, path: pathname, method, headers: requestHeaders }, res => {
        const chunks = [];
        res.on("data", chunk => chunks.push(chunk));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
        res.on("error", reject);
      });
      req.on("error", reject);
      req.end(body);
    });
  try {
    for (const host of ["spoodle-space-pp5.herokuapp.com", "spoodlespace.socialfabricsoftware.com"]) {
      const response = await probe({ host, headers: { "X-Forwarded-Host": "attacker.example" } });
      assert.equal(response.status, 308);
      assert.equal(response.headers.location, "https://" + host + "/signin?from=%2Ffeed");
      assert.equal(response.headers["cache-control"], "no-store");
    }
    const login = await probe({ method: "POST", pathname: "/api/dj-rest-auth/login/", body: "synthetic-password=fixture" });
    assert.equal(login.status, 308);
    assert.equal(login.headers.location, "https://spoodle-space-pp5.herokuapp.com/api/dj-rest-auth/login/");
    assert.equal(upstreamCalls, 0, "Plain HTTP credentials must not reach the API");
    for (const host of ["attacker.example", "spoodle-space-pp5.herokuapp.com.attacker.example", "spoodle-space-pp5.herokuapp.com@attacker.example", "spoodle-space-pp5.herokuapp.com:80"]) {
      const response = await probe({ host });
      assert.equal(response.status, 400);
      assert.equal(response.headers.location, undefined);
    }
    for (const protocol of [null, "", "https,http", "http,https", "ftp"]) {
      const response = await probe({ protocol });
      assert.equal(response.status, 400);
      assert.equal(response.headers.location, undefined);
    }
    for (const pathname of ["//attacker.example/signin", "/\\attacker.example/signin"]) {
      const response = await probe({ pathname });
      assert.equal(response.status, 400);
      assert.equal(response.headers.location, undefined);
    }
    const secure = await probe({ protocol: "https" });
    assert.equal(secure.status, 200);
    assert.equal(secure.headers.location, undefined, "Trusted HTTPS must not redirect in a loop");
    assert.match(secure.body, /live build fixture/);
    const secureApi = await probe({ protocol: "https", pathname: "/api/posts/" });
    assert.equal(secureApi.status, 200);
    assert.equal(upstreamCalls, 1);
  } finally {
    await close(frontend);
    await close(backend);
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("local development ignores untrusted forwarding scheme headers", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "spoodle-local-https-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>local fixture</html>");
  const frontend = createServer({ buildDirectory: root, enforceHerokuHttps: false });
  const origin = "http://127.0.0.1:" + await listen(frontend);
  try {
    const response = await fetch(origin + "/signin", { headers: { "X-Forwarded-Proto": "http" }, redirect: "manual" });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("location"), null);
  } finally {
    await close(frontend);
    await fs.rm(root, { recursive: true, force: true });
  }
});

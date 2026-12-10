// Real browser + actual Node proxy + Django + isolated PostgreSQL.
// No API route fixtures or live production accounts. Images use local test storage.
const { chromium, firefox, webkit, request } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const origin = "http://127.0.0.1:4173";
const backendOrigin = "http://127.0.0.1:8000";
const password = "Isolated-Spoodle-Tests-Only-27!";
const runId = process.env.GITHUB_RUN_ID || "local";

async function expectStatus(response, expected, description) {
  assert(expected.includes(response.status()), description + ": HTTP " + response.status());
  return response;
}
async function json(response, expected, description) {
  await expectStatus(response, expected, description);
  assert.match(response.headers()["content-type"] || "", /application\/json/);
  return response.json();
}
// Use the same cookie jar for CSRF bootstrap and the subsequent API write.
async function write(client, method, path, options = {}) {
  const csrf = await json(await client.get("/api/csrf/"), [200], "CSRF bootstrap");
  assert(typeof csrf.csrfToken === "string" && csrf.csrfToken);
  const headers = {Origin:origin, "X-CSRFToken":csrf.csrfToken, ...options.headers};
  if (headers.Cookie) {
    const state = await client.storageState();
    const cookie = state.cookies.find(c => c.name === "csrftoken");
    assert(cookie, "CSRF cookie absent");
    headers.Cookie += "; csrftoken=" + cookie.value;
  }
  return client[method](path, {...options,headers});
}

async function register(username) {
  const client = await request.newContext({ baseURL: origin });
  try {
    await expectStatus(await write(client, "post", "/api/dj-rest-auth/registration/", {
      data: { username, password1: password, password2: password }
    }), [201], "Register isolated account");
    const user = await login(client, username);
    // The production model's Cloudinary public ID is not a filesystem path.
    // Upload a real synthetic PNG through the authenticated API so the isolated
    // storage and browser exercise an actual, valid profile media URL.
    const fixture = await fs.readFile("verification-artifacts/e2e-fixture.png");
    const profile = await json(await write(client, "patch", "/api/profiles/" + user.profile_id + "/", {
      multipart: { image: { name: "profile.png", mimeType: "image/png", buffer: fixture } }
    }), [200], "Upload isolated profile photo");
    const media = new URL(profile.image);
    assert.equal(media.origin, backendOrigin);
    assert(media.pathname.startsWith("/media/"), "Profile media must use the isolated media directory");
    const image = await client.get(media.href);
    await expectStatus(image, [200], "Read uploaded profile media");
    assert.match(image.headers()["content-type"] || "", /^image\/png/);
    assert.deepEqual(await image.body(), fixture);

  } finally { await client.dispose(); }
}
async function login(client, username) {
  await expectStatus(await write(client, "post", "/api/dj-rest-auth/login/", { data: { username, password } }), [200], "Login");
  const user = await json(await client.get("/api/dj-rest-auth/user/"), [200], "Current user");
  assert.equal(user.username, username);
  return user;
}

async function verify(engineName, browserType) {
  let stage = "synthetic account registration";
  console.log(engineName + ": " + stage);
  const ownerName = "E2E " + runId + " " + engineName + " owner";
  const memberName = "E2E " + runId + " " + engineName + " member";
  await register(ownerName);
  await register(memberName);
  stage = "browser initialization";
  const browser = await browserType.launch({ headless: true });
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 } });
  const member = await request.newContext({ baseURL: origin });
  const guest = await request.newContext({ baseURL: origin });
  let page;
  try {
    stage = "anonymous access and invalid credentials";
    await expectStatus(await write(guest, "post", "/api/dj-rest-auth/login/", { data: {username:ownerName,password:"invalid-fixture-password"} }), [400,401], "Invalid password rejected");
    await expectStatus(await write(guest, "post", "/api/dj-rest-auth/token/refresh/", {headers:{Cookie:"my-refresh-token=invalid-fixture-token"},data:{}}), [400,401,403], "Invalid refresh rejected");
    await expectStatus(await write(guest, "post", "/api/posts/", { data: { title: "Anonymous must fail" } }), [401, 403], "Guest write blocked");
    page = await context.newPage();
    const browserErrors = [];
    const directApiRequests = [];
    page.on("pageerror", error => browserErrors.push(error.stack || error.message));
    const isIsolatedMedia = req => {
      const url = new URL(req.url());
      return url.origin === backendOrigin && url.pathname.startsWith("/media/") &&
        ["GET", "HEAD"].includes(req.method()) && req.resourceType() === "image";
    };
    page.on("request", req => {
      if (new URL(req.url()).origin === backendOrigin && !isIsolatedMedia(req)) directApiRequests.push(req.url());
    });
    // The real first-party proxy remains the only API route. Allow only local
    // synthetic image reads from the isolated media directory, not API calls,
    // third-party network access or writes to the media server.
    await page.route("**/*", route => new URL(route.request().url()).origin === origin || isIsolatedMedia(route.request()) ? route.continue() : route.abort());
    stage = "privacy choice and sign-in";
    await page.goto("/signin");
    // Make the same explicit privacy-preserving choice as a first-time user.
    // Do not seed consent, force clicks, hide the banner with CSS or weaken
    // authentication assertions. Necessary account cookies remain available.
    const privacy = page.getByRole("region", { name: "Your cookie and privacy choices" });
    await privacy.waitFor({ state: "visible", timeout: 15000 });
    assert.equal(await page.evaluate(() => localStorage.getItem("spoodlespace:privacy:v1")), null);
    await privacy.getByRole("button", { name: "Reject optional", exact: true }).click();
    await privacy.waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("spoodlespace:privacy:v1")).drafts), false);
    await page.getByLabel("Username").fill(ownerName);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: /^Sign in$/i }).click();
    await page.waitForURL(/\/feed(?:$|[?#])/);
    assert.equal(await page.getByText("Design preview.", { exact: true }).count(), 0);
    const owner = await json(await context.request.get("/api/dj-rest-auth/user/"), [200], "Browser cookie session");
    assert.equal(owner.username, ownerName);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("spoodlespace:privacy:v1")).drafts), false, "Reject optional remains in effect after authentication");
    const cookies = await context.cookies();
    assert(cookies.some(c => c.name === "my-app-auth" && c.httpOnly));
    assert(cookies.some(c => c.name === "my-refresh-token" && c.httpOnly));
    assert(!await page.evaluate(() => document.cookie.includes("my-app-auth=")));
    stage = "authenticated ownership and engagement";
    // Real browser write exercises the Axios interceptor, not just APIRequestContext.
    await page.waitForLoadState("networkidle");
    await page.goto("/posts/create");
    const uiTitle = "Browser CSRF post " + engineName + " " + runId;
    await page.getByRole("textbox",{name:"Title",exact:true}).fill(uiTitle);
    await page.getByRole("textbox",{name:"Content",exact:true}).fill("Synthetic browser write");
    await page.getByRole("button",{name:"Post",exact:true}).click();
    await page.waitForURL(/\/posts\/\d+(?:$|[?#])/);
    await page.getByText(uiTitle,{exact:true}).first().waitFor();
    const blocked = await context.request.post("/api/posts/", {headers:{Origin:origin},data:{title:"Missing CSRF token"}});
    assert.equal(blocked.status(),403);
    assert.equal((await blocked.json()).code,"csrf_failed");
    const second = await login(member, memberName);
    const title = "Isolated text post " + engineName + " " + runId;
    const post = await json(await write(context.request, "post", "/api/posts/", { data: { title, content: "Test content" } }), [201], "Text post");
    assert.equal(post.owner, ownerName);
    const detailUrl = "/api/posts/" + post.id + "/";
    await expectStatus(await write(member, "patch", detailUrl, { data: { title: "Unauthorised edit" } }), [403], "Owner-only post update");
    await expectStatus(await write(member, "delete", detailUrl), [403], "Owner-only post deletion");
    await expectStatus(await write(context.request, "patch", detailUrl, { headers: { Origin: "https://unrelated.example" }, data: { title: "Cross-site edit" } }), [403], "Cross-origin write blocked");
    const like = await json(await write(member, "post", "/api/likes/", { data: { post: post.id } }), [201], "Like");
    const comment = await json(await write(member, "post", "/api/comments/", { data: { post: post.id, content: "Synthetic comment" } }), [201], "Comment");
    const follow = await json(await write(member, "post", "/api/followers/", { data: { followed: owner.pk } }), [201], "Follow");
    assert(like.id && comment.id && follow.id && second.pk !== owner.pk);
    const reloaded = await json(await context.request.get(detailUrl), [200], "Persisted engagement");
    assert.equal(reloaded.likes_count, 1);
    assert.equal(reloaded.comments_count, 1);
    await page.waitForLoadState("networkidle");
    await page.goto("/posts/" + post.id);
    await page.getByText(title, { exact: true }).first().waitFor({ timeout: 30000 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 4));

    stage = "dog records and media";
    const profile = await json(await context.request.get("/api/profiles/" + owner.profile_id + "/"), [200], "Profile");
    for (const [endpoint, id, fields] of [
      ["dogprofiles", profile.dog_profile, { dog_name: "Isolated dog", dog_age: "3" }],
      ["doghealth", profile.dog_health, { vet_name: "Synthetic vet", allergies: "None recorded" }],
      ["dogdanger", profile.dog_danger, { dangerously_cute: "Very" }],
    ]) {
      const record = id
        ? await json(await write(context.request, "patch", "/api/" + endpoint + "/" + id + "/", { data: fields }), [200], endpoint + " edit")
        : await json(await write(context.request, "post", "/api/" + endpoint + "/", { data: fields }), [201], endpoint + " create");
      assert(record.id);
      await expectStatus(await write(member, "patch", "/api/" + endpoint + "/" + record.id + "/", { data: fields }), [403], endpoint + " ownership");
      await expectStatus(await write(context.request, "post", "/api/" + endpoint + "/", { data: fields }), [400], endpoint + " duplicate");
    }
    const badPhoto = await write(context.request, "post", "/api/posts/", { multipart: {
      title: "Invalid photo", image: { name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not an image") }
    }});
    await expectStatus(badPhoto, [400], "Invalid image rejected");
    const png = await fs.readFile("verification-artifacts/e2e-fixture.png");
    const photo = await json(await write(context.request, "post", "/api/posts/", { multipart: {
      title: "Isolated photo " + engineName, image: { name: "fixture.png", mimeType: "image/png", buffer: png }
    }}), [201], "Local test image upload");
    assert(photo.image);
    const uploaded = new URL(photo.image);
    assert.equal(uploaded.origin, backendOrigin);
    assert(uploaded.pathname.startsWith("/media/"));
    const stored = await context.request.get(uploaded.href);
    await expectStatus(stored, [200], "Read uploaded post photo");
    assert.match(stored.headers()["content-type"] || "", /^image\/png/);
    assert.deepEqual(await stored.body(), png);
    await page.waitForLoadState("networkidle");
    await page.goto("/posts/" + photo.id);
    // Verify the exact uploaded media actually renders in the browser.
    const uploadedImage = page.locator('img[src="' + uploaded.href + '"]');
    await uploadedImage.first().waitFor({state:"visible",timeout:30000});
    await uploadedImage.first().evaluate(img => img.decode());
    assert(await uploadedImage.first().evaluate(img => img.complete && img.naturalWidth > 0));

    stage = "pagination and refresh/logout";
    // Enough synthetic posts to exercise real server pagination.
    for (let i = 0; i < 10; i++) {
      await expectStatus(await write(context.request, "post", "/api/posts/", { data: { title: title + " page " + i } }), [201], "Pagination fixture");
    }
    const first = await json(await context.request.get("/api/posts/?search=" + encodeURIComponent(title)), [200], "Search/pagination page one");
    assert(first.next && first.results.length === 10);
    const next = new URL(first.next);
    assert.equal(next.origin, backendOrigin);
    const nextPage = await json(await context.request.get("/api" + next.pathname + next.search), [200], "Page two through proxy");
    assert(nextPage.results.length >= 1);
    await page.waitForLoadState("networkidle");
    await page.goto("/search?q=" + encodeURIComponent(title));
    const more = page.getByRole("button", {name: "A few more good dogs"});
    await more.waitFor({state:"visible"});
    const pageTwo = page.waitForResponse(r => new URL(r.url()).origin === origin && new URL(r.url()).pathname === "/api/posts/" && new URL(r.url()).searchParams.get("page") === "2");
    await more.click();
    assert.equal((await pageTwo).status(),200);
    await page.getByText(title,{exact:true}).first().waitFor();
    await page.waitForLoadState("networkidle");
    await context.clearCookies({ name: "my-app-auth" });
    await expectStatus(await context.request.get("/api/dj-rest-auth/user/"), [401], "Missing access cookie");
    await expectStatus(await write(context.request, "post", "/api/dj-rest-auth/token/refresh/", { data: {} }), [200], "Cookie refresh");
    assert.equal((await json(await context.request.get("/api/dj-rest-auth/user/"), [200], "Refreshed session")).username, ownerName);
    await expectStatus(await write(context.request, "post", "/api/dj-rest-auth/logout/", { data: {} }), [200, 204], "Logout");
    await expectStatus(await context.request.get("/api/dj-rest-auth/user/"), [401], "Logged out user endpoint");
    stage = "optional privacy acceptance and browser session refresh";
    const accepted = await browser.newContext({baseURL:origin,viewport:{width:390,height:844}});
    try {
      const acceptedPage = await accepted.newPage();
      await acceptedPage.route("**/*",route => new URL(route.request().url()).origin === origin || isIsolatedMedia(route.request()) ? route.continue() : route.abort());
      await acceptedPage.goto("/signin");
      const choice = acceptedPage.getByRole("region",{name:"Your cookie and privacy choices"});
      await choice.getByRole("button",{name:"Accept optional",exact:true}).click();
      await choice.waitFor({state:"hidden"});
      await acceptedPage.getByLabel("Username").fill(ownerName);
      await acceptedPage.getByLabel("Password").fill(password);
      await acceptedPage.getByRole("button",{name:/^Sign in$/i}).click();
      await acceptedPage.waitForURL(/\/feed(?:$|[?#])/);
      assert.equal(await acceptedPage.evaluate(()=>JSON.parse(localStorage.getItem("spoodlespace:privacy:v1")).drafts),true);
      await acceptedPage.waitForLoadState("networkidle");
      await accepted.clearCookies({name:"my-app-auth"});
      const refreshed = acceptedPage.waitForResponse(r=>new URL(r.url()).pathname === "/api/dj-rest-auth/token/refresh/" && r.request().method()==="POST");
      await acceptedPage.reload();
      assert.equal((await refreshed).status(),200);
      assert.equal((await json(await accepted.request.get("/api/dj-rest-auth/user/"),[200],"Browser interceptor refresh")).username,ownerName);
      await acceptedPage.waitForLoadState("networkidle");
      await expectStatus(await write(accepted.request,"post","/api/dj-rest-auth/logout/",{data:{}}),[200,204],"Accepted session logout");
      await expectStatus(await accepted.request.get("/api/dj-rest-auth/user/"),[401],"Accepted session logged out");
    } finally { await accepted.close(); }
    assert.deepEqual(browserErrors, [], "Unhandled browser errors");
    assert.deepEqual(directApiRequests, [], "Browser bypassed first-party proxy");
    console.log(engineName + ": real browser login, authenticated API, owner checks, text/photo posts, likes/comments/follows, dog records, pagination, refresh/logout passed");
  } catch (error) {
    const message = String(error.stack || error.message).split(password).join("[synthetic password omitted]");
    console.error(engineName + " failed at " + stage + ": " + message);
    await fs.writeFile("verification-artifacts/" + engineName + "-failure.json", JSON.stringify({engine:engineName,stage,message}));
    if (page) await page.screenshot({path:"verification-artifacts/" + engineName + "-failure.png",mask:[page.locator("input[type=password]")]}).catch(() => {});
    throw error;
  } finally {
    await guest.dispose();
    await member.dispose();
    await context.close();
    await browser.close();
  }
}

(async () => {
  const failed = [];
  for (const [name, engine] of [["chromium", chromium], ["firefox", firefox], ["webkit", webkit]]) {
    try { await verify(name, engine); } catch (error) { failed.push(name); console.error(name + ": " + String(error.message).split(password).join("[omitted]")); }
  }
  assert.deepEqual(failed, [], "Failed browser engines");
})().catch(error => { console.error(error.message); process.exitCode = 1; });

// Verify the actual static build without contacting external services.
const {chromium} = require("playwright");
const {spawn} = require("node:child_process");
const assert = require("node:assert/strict");
const origin = "http://127.0.0.1:4173";
const base = origin + "/spoodle-space-pp5";
async function run() {
  const server = spawn(process.execPath, ["scripts/serve-preview.cjs"], {
    env: {...process.env,PORT:"4173"}, stdio:"inherit"
  });
  let browser;
  try {
    let ready = false;
    for (let i=0;i<30;i++) {
      if (server.exitCode !== null) throw Error("Preview server exited");
      try { const r = await fetch(base + "/", {signal:AbortSignal.timeout(1000)}); if (r.ok) {ready=true;break;} } catch {}
      await new Promise(resolve => setTimeout(resolve,500));
    }
    assert(ready, "Preview server did not start");
    browser = await chromium.launch({headless:true});
    const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
    const page = await context.newPage();
    const forbidden = [];
    const pageErrors = [];
    page.on("pageerror",error=>{pageErrors.push(error.message);console.error("Preview page error: "+error.message);});
    page.on("console",message=>{if(message.type()==="error") console.error("Preview console: "+message.text());});
    await context.route("**/*",route => {
      const request=route.request(), url=new URL(request.url());
      const api = /^\/(?:api(?:\/|$)|dj-rest-auth(?:\/|$))/.test(url.pathname) ||
        /^(xhr|fetch)$/.test(request.resourceType()) || !["GET","HEAD"].includes(request.method());
      if (api || url.origin !== origin) {
        forbidden.push(request.method() + " " + url.origin + url.pathname);
        return route.abort();
      }
      return route.continue();
    });
    await page.goto(base + "/");
    await page.getByText("Design preview.", {exact:true}).waitFor();
    const privacy=page.getByRole("region",{name:"Your cookie and privacy choices"});
    await privacy.getByRole("button",{name:"Accept optional",exact:true}).click();
    await privacy.waitFor({state:"hidden"});
    for (const route of ["/signin","/signup"]) {
      await page.goto(base + route);
      await page.getByRole("heading",{name:"Accounts are unavailable in this preview",exact:true}).waitFor();
    }
    await page.goto(base + "/profile");
    await page.getByText("Sample member profile.", {exact:false}).waitFor();
    await page.goto(base + "/posts/create");
    await page.getByRole("textbox",{name:"Title",exact:true}).fill("Synthetic local draft");
    await page.getByRole("textbox",{name:"Content",exact:true}).fill("Preview only; never transmitted.");
    await page.getByRole("button",{name:"Preview post",exact:true}).click();
    await page.getByRole("heading",{name:"Your local preview"}).waitFor();
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("spoodlespace:privacy:v1")).drafts),true);
    assert.deepEqual(forbidden, [], "Preview attempted API or external network access");
    assert.deepEqual(pageErrors, [], "Unhandled preview browser errors");
    console.log("Static preview: disclosure, sample profile and local drafting passed; zero forbidden requests");
    await context.close();
  } finally { if(browser) await browser.close(); server.kill(); }
}
run().catch(error=>{console.error(error.stack || error.message);process.exitCode=1;});

// Read-only release gate; runs in Heroku's release phase before activating
// the new frontend. Never prints API bodies, tokens or configuration values.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

async function verify({buildDirectory=path.join(__dirname,"../build"),target=process.env.API_TARGET || "https://spoodlespace.herokuapp.com",allowLoopback=false,fetcher=fetch}={}) {
  const marker = JSON.parse(fs.readFileSync(path.join(buildDirectory,"release-version.json"),"utf8"));
  assert.equal(marker.mode,"live","Release must be a live build, not a preview");
  assert.equal(marker.base,"/","Live application must be built at the root");
  const api = new URL(target);
  const local = api.hostname === "127.0.0.1";
  assert(api.protocol === "https:" || (allowLoopback && local && api.protocol === "http:"),"Release API must use HTTPS");
  assert(!api.username && !api.password && api.pathname === "/" && !api.search && !api.hash,"Invalid API origin");
  assert.equal(new URL(marker.apiOrigin).origin,api.origin,"Build API origin does not match the runtime proxy");
  for (const [route,valid] of [
    ["/csrf/",data=>typeof data.csrfToken==="string"&&data.csrfToken.length>0],
    ["/posts/?page_size=1",data=>Number.isInteger(data.count)&&Array.isArray(data.results)]
  ]) {
    const response = await fetcher(new URL(route,api), {redirect:"error",signal:AbortSignal.timeout(20000),headers:{Accept:"application/json"}});
    assert.equal(response.status,200,"Backend release readiness failed: "+route);
    assert.match(response.headers.get("content-type")||"",/application\/json/i);
    assert(valid(await response.json()),"Backend response does not match the release API contract");
  }
  console.log("Live root build and upgraded backend API contract verified.");
}
module.exports = {verify};
if (require.main === module) verify().catch(error=>{console.error("Frontend release gate failed: "+(error.code==="ERR_ASSERTION"?error.message:"Backend or build could not be verified"));process.exitCode=1;});

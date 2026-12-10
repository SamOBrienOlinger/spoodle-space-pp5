const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const os=require("node:os");
const path=require("node:path");
const {verify}=require("./verify-live-release.cjs");
test("release gate validates root live marker and upgraded API without network",async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"spoodle-release-"));
  const file=path.join(dir,"release-version.json");
  const target="https://spoodlespace.herokuapp.com";
  const urls=[];
  const fetcher=async url=>{
    urls.push(url.pathname);
    return new Response(JSON.stringify(url.pathname==="/csrf/"?{csrfToken:"synthetic"}:{count:0,results:[]}),{headers:{"Content-Type":"application/json"}});
  };
  try {
    await fs.writeFile(file,JSON.stringify({mode:"live",base:"/",apiOrigin:target}));
    await verify({buildDirectory:dir,target,fetcher});
    assert.deepEqual(urls,["/csrf/","/posts/"]);
    await assert.rejects(verify({buildDirectory:dir,target:"https://other.example",fetcher}),/origin/);
    await assert.rejects(verify({buildDirectory:dir,target,fetcher:async()=>new Response("unavailable",{status:404})}),/readiness/);
    await fs.writeFile(file,JSON.stringify({mode:"preview",base:"/",apiOrigin:target}));
    await assert.rejects(verify({buildDirectory:dir,target,fetcher}),/not a preview/);
  } finally {await fs.rm(dir,{recursive:true,force:true});}
});

const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const base=(process.env.PUBLIC_URL||"/").replace(/\/+$/,"")+"/";
const html=fs.readFileSync("build/index.html","utf8");
assert(!/%PUBLIC_URL%|%BASE_URL%|\/src\/index\.js/.test(html),"Unresolved HTML template");
assert(html.includes('type="module"'),"Missing module entry");
assert(html.includes(base+"static/js/"),"Missing hashed entry at expected base");
for(const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  const ref=match[1];
  if(ref.startsWith(base)&&!ref.startsWith("//")) {
    const name=ref.slice(base.length).split(/[?#]/)[0];
    if(name) assert(fs.existsSync(path.join("build",name)),"Missing built asset: "+ref);
  }
}
for(const name of ["favicon.ico","manifest.json","privacy.html","robots.txt"]) assert(fs.existsSync(path.join("build",name)),"Public asset missing: "+name);
assert.equal(JSON.parse(fs.readFileSync("build/manifest.json","utf8")).start_url,"./");
console.log("Verified module entry, public files and deployment path "+base);

const fs = require("node:fs");
const assert = require("node:assert/strict");
const patch = require("../dependency-security/frontend-candidate-patch.json");
const lock = JSON.parse(fs.readFileSync("package-lock.json","utf8"));
const manifest = JSON.parse(fs.readFileSync("package.json","utf8"));
const versions = name => Object.entries(lock.packages).filter(([p]) => p === "node_modules/"+name || p.endsWith("/node_modules/"+name)).map(([,v])=>v.version);
for (const name of patch.expectedAbsent) assert.deepEqual(versions(name),[], name+" remains installed");
for (const [name,version] of Object.entries(patch.dependencies)) {
  assert.equal(manifest.dependencies[name],version,name+" manifest pin");
  assert(versions(name).includes(version),name+" lock pin");
}
for (const [name,version] of Object.entries({"loader-utils":"2.0.4","websocket-driver":"0.8.3","brace-expansion":"1.1.21","compression":"1.8.2","js-yaml":"3.15.2","path-to-regexp":"1.9.0","minimatch":"3.1.5","tmp":"0.2.6"})) {
  const values=versions(name);
  if(name==="tmp" && values.length===0) { console.log("tmp: absent"); continue; }
  if(name==="websocket-driver" || name==="tmp") {
    assert(values.length>0&&values.every(v=>v===version),name+" unexpected versions: "+values.join(", "));
  } else {
    const major=version.split(".")[0];
    const scoped=values.filter(v=>v.split(".")[0]===major);
    assert(scoped.length>0&&scoped.every(v=>v===version),name+" unexpected versions: "+values.join(", "));
  }
  console.log(name+": "+values.join(", "));
}

const lodashPin = manifest.overrides["lodash@4"];
assert.equal(lodashPin,"4.18.1","Published patched lodash pin");
assert(versions("lodash").length>0 && versions("lodash").every(v=>v===lodashPin),"Lodash patched pin not resolved");
console.log("Lodash resolved: "+versions("lodash").join(", "));

for(const [name,version] of Object.entries({"resolve-url-loader":"5.0.0","serialize-javascript":"7.1.5","postcss":"8.5.34"})) {
  const values=versions(name);
  assert(values.length>0&&values.every(v=>v===version),name+" unexpected versions: "+values.join(", "));
  console.log(name+": "+values.join(", "));
}

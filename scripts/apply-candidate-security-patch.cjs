// Apply only the reviewed candidate patch to an already verified baseline.
const fs = require("node:fs");
const {execFileSync} = require("node:child_process");
const assert = require("node:assert/strict");
const patch = require("../dependency-security/frontend-candidate-patch.json");
const manifest = JSON.parse(fs.readFileSync("package.json","utf8"));
assert.equal(manifest.dependencies["react-scripts"],"5.0.1");
assert.equal(manifest.dependencies.axios,"1.22.0");
assert.equal(manifest.devDependencies["@babel/core"],"7.29.17");
for (const name of patch.removeDevDependencies) delete manifest.devDependencies[name];
for (const [name,version] of Object.entries(patch.dependencies)) {
  assert(Object.hasOwn(manifest.dependencies,name), "Unexpected new dependency: " + name);
  manifest.dependencies[name] = version;
}
manifest.overrides = {...manifest.overrides,...patch.overrides};
// Use published registry versions, not an assumed next patch number.
// An unavailable compatible fix remains a visible finding in the release gate.
const published = JSON.parse(execFileSync("npm",["view","lodash","versions","--json"],{encoding:"utf8"}));
const parsed = (v) => /^4\.\d+\.\d+$/.test(v) ? v.split(".").map(Number) : null;
const eligible = (Array.isArray(published)?published:[published]).filter(v => {
  const x = parsed(v);
  return x && (x[1]>17 || (x[1]===17 && x[2]>23));
}).sort((a,b) => {const x=parsed(a),y=parsed(b);return x[1]-y[1] || x[2]-y[2];});
if (eligible.length) {
  manifest.overrides["lodash@4"] = eligible[0];
  console.log("Published patched lodash pin: "+eligible[0]);
} else {
  console.warn("No published compatible lodash 4.x patch; audit gate must report it.");
}
fs.writeFileSync("package.json",JSON.stringify(manifest,null,2)+"\n");
console.log("Applied explicit candidate dependency security patch; no force upgrade.");

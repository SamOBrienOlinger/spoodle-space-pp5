// Apply only the reviewed candidate patch to an already verified baseline.
const fs = require("node:fs");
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
fs.writeFileSync("package.json",JSON.stringify(manifest,null,2)+"\n");
console.log("Applied explicit candidate dependency security patch; no force upgrade.");

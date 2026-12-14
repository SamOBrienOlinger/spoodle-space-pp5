// Verify the security migration really removed the affected dependency chains.
const fs=require("node:fs"),assert=require("node:assert/strict");
const manifest=JSON.parse(fs.readFileSync("package.json","utf8"));
const lock=JSON.parse(fs.readFileSync("package-lock.json","utf8"));
const versions=name=>Object.entries(lock.packages).filter(([p])=>p==="node_modules/"+name||p.endsWith("/node_modules/"+name)).map(([,v])=>v.version);
const banned=["react-scripts","webpack","webpack-dev-server","webpack-dev-middleware","@svgr/plugin-svgo","@svgr/webpack","svgo","css-select","nth-check","msw","@xmldom/xmldom","serve","serve-handler"];
for(const name of banned) assert.deepEqual(versions(name),[],name+" remains in the Vite candidate");
assert.equal(manifest.devDependencies.vite,"8.4.2");
assert.equal(manifest.dependencies.react,"17.0.2");
assert.equal(manifest.dependencies["react-dom"],"17.0.2");
assert.equal(manifest.dependencies.axios,"1.22.0");
assert.equal(manifest.scripts.start,"node server.js");
for(const name of ["jest","babel-jest","jest-environment-jsdom"]) {
  const spec=manifest.devDependencies[name];
  assert(/^30\.\d+\.\d+$/.test(spec),name+" must be exact, got "+spec);
  assert(versions(name).includes(spec),name+" lock mismatch");
}
// These advisories have no patched glob 10/13 or minimatch 9/10 release.
// Keep their Node 24 compatible replacements restricted to the dev toolchain.
for(const [name,selector,version] of [
  ["@babel/runtime-corejs3","@babel/runtime-corejs3@7","7.29.17"],
  ["glob","glob@>=9 <15","14.0.9"],
  ["minimatch","minimatch@>=7 <12","11.0.12"]
]) {
  assert.equal(manifest.overrides[selector],version,name+" security override mismatch");
  assert.deepEqual([...new Set(versions(name))],[version],name+" vulnerable or unexpected version remains");
  for(const [path,pkg] of Object.entries(lock.packages)) {
    if(path==="node_modules/"+name||path.endsWith("/node_modules/"+name)) {
      assert.equal(pkg.dev,true,name+" replacement must remain development-only");
    }
  }
}
console.log("Vite candidate omits retired high-severity chains and pins the three development advisory roots; actual audit still required.");

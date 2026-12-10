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
console.log("Vite candidate contains none of the eight previous high-severity package chains; actual audit still required.");

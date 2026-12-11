// Exercise the consumer APIs affected by the security-only major overrides.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {createRequire} = require("node:module");

test("Jest consumers retain synchronous module and coverage glob matching",()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"spoodle-glob-"));
  try {
    fs.writeFileSync(path.join(dir,"fixture.js"),"");
    for(const consumer of ["jest-config","jest-runtime","@jest/reporters"]) {
      const {glob}=createRequire(require.resolve(consumer+"/package.json"))("glob");
      assert.deepEqual(glob.sync(path.join(dir,"fixture.*"),{windowsPathsNoEscape:true}).map(file=>path.resolve(file)),[path.join(dir,"fixture.js")]);
    }
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});

test("Istanbul keeps the same include, exclude, dotfile and async glob behavior",async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"spoodle-instrument-"));
  try {
    for(const name of ["src/example.js","src/.hidden.js","src/node_modules/ignored.js","tests/example.js"]) {
      const file=path.join(dir,name);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,"");
    }
    const TestExclude=require("test-exclude");
    const exclude=new TestExclude({cwd:dir,include:["src/**/*.js"],exclude:["**/node_modules/**"],extension:[".js"]});
    const expected=["src/.hidden.js","src/example.js"];
    assert.deepEqual(exclude.globSync().sort(),expected);
    assert.deepEqual((await exclude.glob()).sort(),expected);
    assert.equal(exclude.shouldInstrument(path.join(dir,"src/example.js")),true);
    assert.equal(exclude.shouldInstrument(path.join(dir,"src/node_modules/ignored.js")),false);
    assert.equal(exclude.shouldInstrument(path.join(dir,"tests/example.js")),false);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});

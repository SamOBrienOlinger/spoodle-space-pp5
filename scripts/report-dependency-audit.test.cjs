const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {spawnSync} = require("node:child_process");

function gate(counts, flag = "--zero-findings") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"spoodle-audit-"));
  try {
    const input = path.join(dir,"input.json"), output = path.join(dir,"summary.json");
    fs.writeFileSync(input, JSON.stringify({metadata:{vulnerabilities:counts},vulnerabilities:{}}));
    const result = spawnSync(process.execPath,[path.join(__dirname,"report-dependency-audit.cjs"),input,output,flag],{encoding:"utf8"});
    return {status:result.status,summary:fs.existsSync(output)?JSON.parse(fs.readFileSync(output,"utf8")):null};
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}
const clean = {info:0,low:0,moderate:0,high:0,critical:0,total:0};
test("zero-findings gate accepts a complete clean audit",()=>{
  const result = gate(clean);
  assert.equal(result.status,0);
  assert.deepEqual(result.summary.counts,clean);
});
test("zero-findings gate rejects the moderate development findings",()=>{
  const result = gate({...clean,moderate:19,total:19});
  assert.equal(result.status,1);
  assert.equal(result.summary.counts.moderate,19);
});
test("audit gates reject missing or inconsistent totals",()=>{
  assert.notEqual(gate({high:0,critical:0}).status,0);
  assert.notEqual(gate({...clean,moderate:19}).status,0);
});

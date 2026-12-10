// Explicit, narrowly scoped compatibility step for the isolated CRA 5 candidate.
// Do not suppress build warnings or modify the deployed lockfile. The obsolete
// CSS color-adjust shorthand has the same value as print-color-adjust here.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const version=require('bootstrap/package.json').version;
assert.match(version,/^4\.6\./,'Review CSS normalization before changing Bootstrap versions');
const file=require.resolve('bootstrap/dist/css/bootstrap.min.css');
const source=fs.readFileSync(file,'utf8');
let changed=0;
const normalized=source.replace(/([;{])color-adjust\s*:\s*exact(?=\s*[;}])/g,(_match,prefix)=>{
  changed+=1;
  return prefix+'print-color-adjust:exact';
});
assert.ok(changed>0,'Expected Bootstrap 4 print-color declaration was not found; inspect the resolved stylesheet');
assert.ok(!/([;{])color-adjust\s*:/.test(normalized),'Unexpected deprecated color-adjust declaration remains');
fs.writeFileSync(file,normalized);
console.log('Bootstrap '+version+': normalized '+changed+' obsolete print-color declaration(s); all other CSS unchanged.');

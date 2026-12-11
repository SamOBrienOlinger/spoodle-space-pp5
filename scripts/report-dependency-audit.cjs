const fs = require("node:fs");
const assert = require("node:assert/strict");
const [input,output,gate] = process.argv.slice(2);
const audit = JSON.parse(fs.readFileSync(input,"utf8"));
assert(audit.metadata && audit.metadata.vulnerabilities && audit.vulnerabilities && !audit.error,"Incomplete npm audit");
const counts = audit.metadata.vulnerabilities;
const severities = ["info","low","moderate","high","critical"];
assert(severities.concat("total").every(level=>Number.isSafeInteger(counts[level])&&counts[level]>=0),"Invalid npm audit vulnerability counts");
assert.equal(counts.total,severities.reduce((total,level)=>total+counts[level],0),"Inconsistent npm audit vulnerability counts");
const important = Object.entries(audit.vulnerabilities).filter(([,v])=>["critical","high"].includes(v.severity)).map(([name,v])=>({name,severity:v.severity,range:v.range,nodes:v.nodes,via:v.via.map(x=>typeof x==="string"?x:{title:x.title,url:x.url,range:x.range}),fixAvailable:v.fixAvailable}));
const summary={counts,important};
fs.writeFileSync(output,JSON.stringify(summary,null,2)+"\n");
console.log(JSON.stringify(counts));
for(const finding of important) console.log(finding.severity+" "+finding.name+": "+finding.range);
if(gate==="--release-gate"&&(counts.critical>0||counts.high>0)) {
  console.error("Candidate critical/high findings remain; do not promote or merge.");
  process.exitCode=1;
}
if(gate==="--zero-findings"&&counts.total>0) {
  console.error("Candidate dependency findings remain; do not promote or merge.");
  process.exitCode=1;
}

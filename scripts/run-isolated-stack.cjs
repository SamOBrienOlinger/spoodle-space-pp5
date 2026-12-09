// Isolated CI runner: local servers only; never prints response bodies or tokens.
const {spawn} = require("node:child_process");
const fs = require("node:fs");
const {waitReady} = require("./api-readiness.cjs");
const artifacts = "verification-artifacts";
const children = [];
let stage = "setup";
function start(command, args, cwd, name) {
  const fd = fs.openSync(artifacts + "/" + name + ".log", "w");
  try {
    const child = spawn(command, args, {cwd, stdio: ["ignore", fd, fd], env: process.env});
    const state = {child, failed: false};
    child.on("error", () => { state.failed = true; });
    children.push(state);
    return () => !state.failed && child.exitCode === null && child.signalCode === null;
  } finally { fs.closeSync(fd); }
}
async function run() {
  if (process.env.SPOODLE_E2E !== "1" || process.env.DYNO || process.env.DATABASE_URL ||
      process.env.API_TARGET !== "http://127.0.0.1:8000" || process.env.PORT !== "4173") {
    throw Error("isolated loopback configuration required");
  }
  fs.mkdirSync(artifacts, {recursive:true});
  stage = "direct Django API readiness";
  const backend = start("python", ["manage.py","runserver","127.0.0.1:8000","--noreload"], "backend", "backend");
  await waitReady(stage, "http://127.0.0.1:8000/posts/", backend);
  stage = "same-origin proxy readiness";
  const frontend = start(process.execPath, ["server.js"], ".", "frontend");
  await waitReady(stage, "http://127.0.0.1:4173/api/posts/", () => backend() && frontend());
  stage = "browser functional integration";
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["scripts/verify-full-stack.cjs"], {stdio:"inherit"});
    child.on("error", reject);
    child.on("exit", code => code === 0 ? resolve() : reject(Error("browser test exit " + code)));
  });
  fs.writeFileSync(artifacts + "/stage-result.json", JSON.stringify({status:"passed",stage}));
}
run().catch(error => {
  fs.mkdirSync(artifacts, {recursive:true});
  fs.writeFileSync(artifacts + "/stage-result.json", JSON.stringify({status:"failed",stage,error:error.message}));
  console.error("FAILED stage: " + stage + ": " + error.message);
  process.exitCode = 1;
}).finally(() => { for (const {child} of children) child.kill(); });

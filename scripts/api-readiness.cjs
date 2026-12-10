const http = require("node:http");
const assert = require("node:assert/strict");

function probe(url, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, {headers: {Accept: "application/json"}}, res => {
      if (res.statusCode !== 200) { res.resume(); reject(Error("HTTP " + res.statusCode)); return; }
      if (!/^application\/json(?:;|$)/i.test(res.headers["content-type"] || "")) {
        res.resume(); reject(Error("unexpected content type")); return;
      }
      let body = "";
      res.setEncoding("utf8");
      res.on("data", chunk => {
        body += chunk;
        if (body.length > 1024 * 1024) req.destroy(Error("response exceeds readiness limit"));
      });
      res.on("error", reject);
      res.on("end", () => {
        try {
          const data = JSON.parse(body);
          assert(Array.isArray(data.results) && Number.isInteger(data.count), "unexpected posts JSON schema");
          resolve();
        } catch { reject(Error("invalid posts JSON/schema")); }
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(Error("request timeout")));
    req.on("error", reject);
  });
}

async function waitReady(label, url, alive, {attempts = 30, intervalMs = 1000} = {}) {
  let last;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (!alive()) throw Error(label + ": server process exited before readiness");
    try { await probe(url); console.log(label + ": HTTP 200, valid posts JSON"); return; }
    catch (error) { last = error; console.log(label + " attempt " + attempt + ": " + (error.code || error.message)); }
    if (attempt < attempts) await new Promise(resolve => setTimeout(resolve, intervalMs));
  }
  throw Error(label + ": readiness exhausted: " + (last.code || last.message));
}

module.exports = {probe, waitReady};

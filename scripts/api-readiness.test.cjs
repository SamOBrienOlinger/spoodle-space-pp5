const {test} = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const {probe, waitReady} = require("./api-readiness.cjs");

async function withServer(handler, callback) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try { await callback("http://127.0.0.1:" + server.address().port); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

test("readiness requires HTTP 200 and actual paginated JSON", async () => {
  await withServer((req,res) => { res.setHeader("Content-Type","application/json"); res.end(JSON.stringify({count:0,results:[]})); }, probe);
  await withServer((req,res) => { res.writeHead(503); res.end(); }, url => assert.rejects(probe(url), /HTTP 503/));
  await withServer((req,res) => { res.setHeader("Content-Type","text/html"); res.end("<html>"); }, url => assert.rejects(probe(url), /content type/));
  for (const body of ["not json", "{}"]) await withServer((req,res) => {res.setHeader("Content-Type","application/json"); res.end(body);}, url => assert.rejects(probe(url), /JSON\/schema/));
});

test("readiness fails immediately for an exited process", async () => {
  await assert.rejects(waitReady("direct", "http://127.0.0.1:1", () => false, {attempts:1}), /process exited/);
});

test("readiness retry is bounded and identifies the failing stage", async () => {
  await withServer((req,res) => {res.writeHead(502);res.end();}, url =>
    assert.rejects(waitReady("proxy", url, () => true, {attempts:2,intervalMs:1}), /proxy: readiness exhausted: HTTP 502/));
});

// Exercise the actual SockJS raw WebSocket transport with the patched driver.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const sockjs = require("sockjs");

test("patched websocket-driver remains compatible with SockJS on loopback", {timeout:10000}, async () => {
  const transport = sockjs.createServer({log:()=>{}});
  transport.on("connection", connection => {
    connection.on("data", message=>connection.write(message));
  });
  const server=http.createServer();
  transport.installHandlers(server,{prefix:"/isolated"});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let ws;
  try {
    await new Promise((resolve,reject)=>{
      ws=new WebSocket("ws://127.0.0.1:"+server.address().port+"/isolated/websocket");
      ws.addEventListener("open",()=>ws.send("synthetic loopback fixture"),{once:true});
      ws.addEventListener("message",event=>{
        try {assert.equal(event.data,"synthetic loopback fixture");resolve();}catch(e){reject(e);}
      },{once:true});
      ws.addEventListener("error",()=>reject(Error("SockJS WebSocket error")),{once:true});
      ws.addEventListener("close",()=>reject(Error("SockJS closed before echo")),{once:true});
    });
  } finally {
    if(ws&&ws.readyState!==WebSocket.CLOSED)ws.close();
    await new Promise(resolve=>server.close(resolve));
  }
});

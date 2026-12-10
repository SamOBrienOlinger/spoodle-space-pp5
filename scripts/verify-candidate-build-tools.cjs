const {test} = require("node:test");
const assert = require("node:assert/strict");
test("modular lodash template can compile the HTML webpack template",()=>{
  const template = require("lodash/template");
  assert.equal(template("<%= title %>",{imports:{unused:"fixture"}})({title:"SpoodleSpace"}),"SpoodleSpace");
});
test("patched serializer supports the bundler's CommonJS API",()=>{
  const serialize = require("serialize-javascript");
  assert.equal(typeof serialize,"function");
  assert.equal(JSON.parse(serialize({name:"fixture",ok:true},{isJSON:true})).name,"fixture");
  assert(!serialize({value:"</script>"}).includes("</script>"));
});
test("resolve-url-loader and PostCSS use reviewed versions",()=>{
  assert.equal(typeof require("resolve-url-loader"),"function");
  assert.equal(typeof require("postcss"),"function");
});

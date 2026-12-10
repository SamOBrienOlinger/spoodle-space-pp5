// Build only: no Vite development server, no runtime dependency on Vite.
// Keep the original React 17 application, public template, and Node proxy.
import { build, createLogger, normalizePath } from "vite";
import { createRequire } from "node:module";
import { transformAsync } from "@babel/core";
import { mkdtempSync, cpSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("../", import.meta.url));
const rawBase = process.env.PUBLIC_URL || "/";
assert(/^\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]*\/?$/.test(rawBase) &&
  !rawBase.split("/").some(part => part === "." || part === ".."), "PUBLIC_URL must be a local site path");
const prefix = rawBase.replace(/\/+$/, "");
const publicDir = mkdtempSync(join(tmpdir(), "spoodle-vite-public-"));
const sourceDir = normalizePath(resolve(root, "src")) + "/";
const apiOrigin = process.env.REACT_APP_API_ORIGIN || "";
const preview = process.env.REACT_APP_PAGES_PREVIEW || "false";
assert(["true","false"].includes(preview), "Invalid preview setting");
if (apiOrigin) {
  const url = new URL(apiOrigin);
  assert(!url.username && !url.password && url.pathname === "/" && !url.search && !url.hash &&
    (url.protocol === "https:" || (url.protocol === "http:" && ["localhost","127.0.0.1","[::1]"].includes(url.hostname))),
    "Invalid configured API origin");
}
try {
  cpSync(resolve(root,"public"), publicDir, {
    recursive: true,
    filter: path => resolve(path) !== resolve(root,"public/index.html")
  });
  const logger = createLogger();
  const warn = logger.warn.bind(logger);
  logger.warn = (message, options) => {
    if (/externalized for browser compatibility/i.test(message)) throw new Error(message);
    warn(message, options);
  };
  await build({
    root, configFile:false, base:prefix + "/", publicDir, customLogger:logger,
    // react-notifications expects EventEmitter, formerly polyfilled by CRA.
    resolve:{alias:[{find:/^events$/,replacement:require.resolve("events/")}]},
    plugins:[{
      name:"spoodlespace-existing-jsx",
      enforce:"pre",
      async transform(code,id) {
        const path = normalizePath(id.split("?")[0]);
        if (!path.startsWith(sourceDir) || !/\.jsx?$/.test(path)) return null;
        const output = await transformAsync(code,{
          filename:path,babelrc:false,configFile:false,sourceMaps:true,
          presets:[["@babel/preset-react",{runtime:"automatic"}]]
        });
        return {code:output.code,map:output.map};
      }
    }],
    // Expose only explicit non-secret build flags, never the CI environment.
    define:{
      "process.env.PUBLIC_URL": JSON.stringify(prefix),
      "process.env.REACT_APP_PAGES_PREVIEW": JSON.stringify(preview),
      "process.env.REACT_APP_API_ORIGIN": JSON.stringify(apiOrigin)
    },
    build:{
      outDir:"build",emptyOutDir:true,assetsInlineLimit:0,
      target:["chrome107","firefox104","safari16"],
      sourcemap:false,modulePreload:false,
      rolldownOptions:{output:{
        entryFileNames:"static/js/[name]-[hash].js",
        chunkFileNames:"static/js/[name]-[hash].js",
        assetFileNames: info => (info.names || [info.name]).some(n=>n?.endsWith(".css"))
          ? "static/css/[name]-[hash][extname]" : "static/media/[name]-[hash][extname]"
      }}
    }
  });
  assert(existsSync(resolve(root,"build/index.html")),"Vite did not write the application HTML");
  const source = process.env.SOURCE_VERSION || process.env.GITHUB_SHA || "";
  const version = /^[a-f0-9]{40}$/i.test(source) ? source : null;
  writeFileSync(resolve(root,"build/release-version.json"), JSON.stringify({
    mode: preview === "true" ? "preview" : "live",
    base: prefix + "/",
    sourceCommit: version,
    apiOrigin: apiOrigin || "https://spoodlespace.herokuapp.com"
  }) + "\n");
} finally {
  rmSync(publicDir,{recursive:true,force:true});
}

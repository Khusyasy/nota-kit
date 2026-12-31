// Demo server: `npm run demo`, then open http://127.0.0.1:38032 (phones need HTTPS, e.g. a tunnel).
// Sends COOP/COEP so WebAssembly can use several cores, serves the repo files and the assets under /nota-kit/.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {spawn} from "node:child_process";
import {prefill} from "./prefill.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const assets = path.join(root, "apps/demo/nota-kit");  // filled by: npx nota-kit assets apps/demo/nota-kit
// Self-hosted fonts (cross-origin isolation blocks font CDNs): /fonts/<file> from the @fontsource packages.
const FONT_DIRS = ["node_modules/@fontsource-variable/ibm-plex-sans/files", "node_modules/@fontsource/ibm-plex-mono/files"];
const font = name => FONT_DIRS.map(d => path.join(root, d, name)).find(f => fs.existsSync(f));
const types = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript",
  ".wasm": "application/wasm", ".csv": "text/csv", ".json": "application/json", ".woff2": "font/woff2", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".xml": "application/xml", ".txt": "text/plain", ".ico": "image/x-icon"};

// Tailwind rebuilds apps/demo/app.build.css whenever the page or app.css changes.
spawn(process.execPath, [path.join(root, "node_modules/@tailwindcss/cli/dist/index.mjs"), "-i", path.join(root, "apps/demo/app.css"),
  "-o", path.join(root, "apps/demo/app.build.css"), "--watch=always"], {cwd: root, stdio: "inherit"});

const logDir = path.join(os.tmpdir(), "nota-kit-debug");
fs.mkdirSync(logDir, {recursive: true});

http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = url === "/" || url === "/en" ? path.join(root, "apps/demo/index.html") : url === "/docs" ? path.join(root, "apps/demo/docs.html") : url === "/en/docs" ? path.join(root, "apps/demo/docs-en.html") : url === "/docs/ocr-struk-javascript" ? path.join(root, "apps/demo/ocr-struk-javascript.html") : url === "/en/docs/ocr-struk-javascript" ? path.join(root, "apps/demo/ocr-struk-javascript-en.html")
    : ["/sw.js", "/favicon.ico", "/og-id.png", "/og-en.png", "/sitemap.xml", "/robots.txt", "/sample-receipt.jpg"].includes(url) ? path.join(root, "apps/demo", url)
    : url.startsWith("/fonts/") ? font(path.basename(url)) ?? ""
    : url.startsWith("/nota-kit/") ? path.join(assets, url.slice(13))
    : path.join(root, url);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, {"Content-Type": types[path.extname(file)] || "application/octet-stream",
    "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp", "Cache-Control": "no-cache"});
  if (file.endsWith(path.join("apps", "demo", "index.html"))) return res.end(prefill(fs.readFileSync(file, "utf8"), url === "/en" ? "en" : "id"));
  fs.createReadStream(file).pipe(res);
}).listen(38032, "127.0.0.1", () => console.log(`nota-kit demo on http://127.0.0.1:38032`));

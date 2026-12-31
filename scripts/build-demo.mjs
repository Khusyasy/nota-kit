import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {prefill} from "../apps/demo/prefill.mjs";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "apps/demo/dist");
fs.rmSync(dist, {recursive: true, force: true});
fs.mkdirSync(path.join(dist, "lib"), {recursive: true});

// 1. Library code and onnxruntime-web browser build
fs.cpSync(path.join(root, "packages/nota-kit/src"), path.join(dist, "lib/nota-kit"), {recursive: true});
fs.copyFileSync(path.join(root, "node_modules/onnxruntime-web/dist/ort.wasm.min.mjs"), path.join(dist, "lib/ort.wasm.min.mjs"));

// 2. Models + runtime under /nota-kit/
execFileSync(process.execPath, [path.join(root, "packages/nota-kit/bin/cli.js"), "assets", path.join(dist, "nota-kit")], {stdio: "inherit"});

// 3. Styles (Tailwind v4, minified) and self-hosted fonts
execFileSync(process.execPath, [path.join(root, "node_modules/@tailwindcss/cli/dist/index.mjs"), "-i", path.join(root, "apps/demo/app.css"),
  "-o", path.join(dist, "app.css"), "--minify"], {stdio: "inherit"});
fs.mkdirSync(path.join(dist, "fonts"));
for (const [dir, name] of [
  ["@fontsource-variable/ibm-plex-sans", "ibm-plex-sans-latin-wght-normal.woff2"],
  ["@fontsource/ibm-plex-mono", "ibm-plex-mono-latin-400-normal.woff2"],
  ["@fontsource/ibm-plex-mono", "ibm-plex-mono-latin-500-normal.woff2"],
]) {
  fs.copyFileSync(path.join(root, "node_modules", dir, "files", name), path.join(dist, "fonts", name));
}

// 4. HTML pages (ID at /, EN at /en, docs at /docs and /en/docs)
for (const [page, out, lang] of [
  ["index.html", "index.html", "id"],
  ["index.html", "en.html", "en"],
  ["docs.html", "docs.html", null],
  ["docs-en.html", "en/docs.html", null],
  ["ocr-struk-javascript.html", "docs/ocr-struk-javascript.html", null],
  ["ocr-struk-javascript-en.html", "en/docs/ocr-struk-javascript.html", null],
]) {
  const raw = fs.readFileSync(path.join(root, "apps/demo", page), "utf8");
  const html = (lang ? prefill(raw, lang) : raw)
    .replaceAll("/nota-kit/ort/ort.wasm.min.mjs", "/lib/ort.wasm.min.mjs")
    .replaceAll("/packages/nota-kit/src/", "/lib/nota-kit/")
    .replaceAll("/apps/demo/app.build.css", "/app.css");
  fs.mkdirSync(path.dirname(path.join(dist, out)), {recursive: true});
  fs.writeFileSync(path.join(dist, out), html);
}

for (const f of ["favicon.ico", "og-id.png", "og-en.png", "sample-receipt.jpg", "sitemap.xml", "robots.txt", "sw.js"]) {
  fs.copyFileSync(path.join(root, "apps/demo", f), path.join(dist, f));
}

fs.writeFileSync(path.join(dist, "_headers"), `/*
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
  X-Content-Type-Options: nosniff
/nota-kit/*
  Cache-Control: public, max-age=0, must-revalidate
`);

const files = fs.readdirSync(dist, {recursive: true}).filter(f => fs.statSync(path.join(dist, f)).isFile());
const big = files.map(f => [f, fs.statSync(path.join(dist, f)).size]).sort((a, b) => b[1] - a[1])[0];
console.log(`demo built: ${files.length} files in apps/demo/dist; largest ${big[0]} ${(big[1] / 1e6).toFixed(1)} MB`);

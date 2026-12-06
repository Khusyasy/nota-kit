import {execFileSync} from "node:child_process";
import {readdirSync, statSync} from "node:fs";
import {join} from "node:path";

const roots = ["packages/receipt-kit/src", "packages/receipt-kit/bin", "packages/react", "packages/vue", "packages/models", "apps/demo"];
let count = 0;

function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "receipt-kit") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      walk(p);
    } else if (p.endsWith(".js") || p.endsWith(".mjs")) {
      execFileSync(process.execPath, ["--check", p], {stdio: "inherit"});
      count++;
    }
  }
}

for (const r of roots) walk(r);
console.log(`Syntax check passed (${count} files).`);

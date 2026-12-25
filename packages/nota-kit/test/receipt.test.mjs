import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, readFileSync, mkdtempSync, writeFileSync, rmSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
import {dirname, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import jpeg from "jpeg-js";
import {computeL5, createNotaReader, parseMoney} from "../src/index.js";
import {assembleFields, splitMergedBoxes} from "../src/l4.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const hasModels = existsSync(resolve(root, "packages/models/det.onnx"));

test("parseMoney parses Indonesian, English, negative, and invalid strings", () => {
  assert.equal(parseMoney("126,500"), 126500);
  assert.equal(parseMoney("Rp 75.000"), 75000);
  assert.equal(parseMoney("12.50"), 12.5);
  assert.equal(parseMoney("-5,000"), -5000);
  assert.equal(parseMoney("12■00"), null);
  assert.equal(parseMoney(null), null);
});

test("computeL5 returns boolean|null checks and per-field perlu_dicek", () => {
  const ok = computeL5(
    {subtotal: "126,500", discount: null, total: "126,500", paid: "150,000", change: "23,500"},
    [{name: "A", qty: "1", unit_price: "75,000", discount: null, price: "75,000"},
     {name: "B", qty: "1", unit_price: "51,500", discount: null, price: "51,500"}]
  );
  assert.deepEqual(ok.checks, {items_sum: true, subtotal_discount: null, paid_change: true});
  assert.equal(ok.receipt_score, 1);
  assert.deepEqual(ok.perlu_dicek, {});

  const bad = computeL5(
    {subtotal: "53,000", discount: null, total: "53,000", paid: "100,000", change: "47,000"},
    [{name: "KOPI", qty: "2", unit_price: "18,000", discount: null, price: "36,000"},
     {name: "ROTI", qty: "1", unit_price: "22,000", discount: null, price: "22,000"}]
  );
  assert.deepEqual(bad.checks, {items_sum: false, subtotal_discount: null, paid_change: true});
  assert.equal(bad.receipt_score, 0.5);
  assert.deepEqual(bad.perlu_dicek, {total: ["arithmetic_items_sum"]});

  const missing = computeL5({subtotal: null, discount: null, total: null, paid: null, change: null}, []);
  assert.deepEqual(missing.perlu_dicek, {total: ["missing_total"]});
});

test("createNotaReader extracts sample receipt cleanly and supports debug mode", {skip: !hasModels && "ONNX models not present"}, async () => {
  const raw = jpeg.decode(readFileSync(resolve(root, "apps/demo/sample-receipt.jpg")), {useTArray: true});
  const reader = await createNotaReader();
  try {
    const res = await reader.readImage({w: raw.width, h: raw.height, data: raw.data});
    assert.ok(res);
    assert.equal(res.merchant, "TOKO NUSANTARA JAYA");
    assert.equal(res.invoice, "INV-2026-0842");
    assert.equal(res.total, "126,500");
    assert.equal(res.items.length, 3);
    assert.deepEqual(res.perlu_dicek, {});
    assert.equal(res.info.receipt_score, 1);
    assert.deepEqual(res.info.checks, {items_sum: true, subtotal_discount: null, paid_change: true});
    assert.equal(res.debug, undefined);
    assert.equal(res.card.w, raw.width);

    const dbg = await reader.readImage({w: raw.width, h: raw.height, data: raw.data}, {debug: true});
    assert.ok(Array.isArray(dbg.debug?.lines) && dbg.debug.lines.length > 0);
  } finally {
    await reader.dispose();
  }
});

test("assembleFields strips label words from invoice and datetime without raw fallbacks", () => {
  const f1 = assembleFields(
    [{text: "NOTA: INV-2026-0842"}, {text: "TGL: 27-11-2026 14:15"}],
    ["invoice", "datetime"]
  );
  assert.equal(f1.invoice, "INV-2026-0842");
  assert.equal(f1.datetime, "27-11-2026 14:15");

  const f2 = assembleFields(
    [{text: "NO. NOTA:"}, {text: "Jam 14:15"}, {text: "Tanggal: tidak terbaca"}],
    ["invoice", "invoice", "datetime"]
  );
  assert.equal(f2.invoice, null);
  assert.equal(f2.datetime, null);
});

test("CLI --csv includes error column, escapes formula prefixes, and records per-file JPEG errors", {skip: !hasModels && "ONNX models not present"}, () => {
  const dir = mkdtempSync(resolve(tmpdir(), "rcp-cli-"));
  const bad = resolve(dir, "=cmd.jpg");
  writeFileSync(bad, "not a jpeg");
  try {
    let out = "";
    try {
      out = execFileSync(process.execPath, [resolve(root, "packages/nota-kit/bin/cli.js"), "read", bad, "--csv"], {encoding: "utf8"});
    } catch (e) {
      assert.equal(e.status, 1);
      out = e.stdout;
    }
    const lines = out.trim().split(/\r?\n/);
    assert.equal(lines.length, 2);
    assert.ok(lines[0].endsWith(",error"));
    assert.ok(lines[1].includes("only JPEG photos are supported"));
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test("splitMergedBoxes splits fused money/qty boxes with proportional bbox and respects guardrails", () => {
  const s1 = splitMergedBoxes([{text: "KOPI SUSU 2 36,000", row: 1, box: [100, 10, 300, 30]}]);
  assert.deepEqual(s1.map((x) => x.text), ["KOPI SUSU", "2", "36,000"]);
  assert.equal(s1[0].box[0], 100);
  assert.ok(s1[0].box[2] < s1[1].box[0] && s1[1].box[2] < s1[2].box[0]);
  assert.equal(s1[2].box[2], 300);

  const s2 = splitMergedBoxes([{text: "TEH BOTOL 600ML 6,000", row: 2, box: [0, 0, 210, 20]}]);
  assert.deepEqual(s2.map((x) => x.text), ["TEH BOTOL 600ML", "6,000"]);

  const s3 = splitMergedBoxes([
    {text: "SNACK 85G", row: 3},
    {text: "SUSU 1L", row: 4},
    {text: "KOPI 3IN1 16S", row: 5},
    {text: "WA 0812-3456-7890 12,000", row: 6},
    {text: "JL. MERDEKA RT 01/RW 02 10,000", row: 7},
    {text: "27-11-2026 14:15 10,000", row: 8},
    {text: "2 pcs", row: 9},
  ]);
  assert.equal(s3.length, 7);
});

test("parseMoney handles currency tokens and leading/trailing I without eating digits", () => {
  assert.equal(parseMoney("I0,000"), 10000);
  assert.equal(parseMoney("10,00I"), 10001);
  assert.equal(parseMoney("IDR 50,000"), 50000);
  assert.equal(parseMoney("D1234"), null);
  assert.equal(parseMoney("R5000"), null);
});

test("assembleFields extracts tax and split datetime.date / datetime.time", () => {
  const f = assembleFields(
    [{text: "PB1 5,000"}, {text: "06-12-2026"}, {text: "15:00"}],
    ["tax", "datetime.date", "datetime.time"]
  );
  assert.equal(f.tax, "5,000");
  assert.equal(f.datetime, "06-12-2026 15:00");
});

import test from "node:test";
import assert from "node:assert/strict";
import {postprocessRoles, rerankWithL5, parseMoney, computeL5} from "../src/index.js";

test("postprocessRoles suppresses footer item leakage and remaps Total Belanja", () => {
  const lines = [
    {text: "Total Item", row: 0}, {text: "0", row: 0}, {text: "65,500", row: 0},
    {text: "OL Payment", row: 1}, {text: "65,000", row: 1},
    {text: "- QRIS", row: 2}, {text: "65,000", row: 2},
    {text: "Total Belanja", row: 3}, {text: "65,000", row: 3},
    {text: "BERAS PANDAN 5KG", row: 4}, {text: "75,000", row: 4},
  ];
  const roles = ["other", "item.qty", "item.price", "item.name", "item.price", "other", "item.price", "total.label", "item.price", "item.name", "item.price"];
  const starts = [false, false, false, false, false, false, false, false, false, true, false];
  const post = postprocessRoles(lines, roles, starts);
  assert.deepEqual(post.roles.slice(0, 3), ["other", "other", "other"]);
  assert.deepEqual(post.roles.slice(3, 5), ["other", "other"]);
  assert.deepEqual(post.roles.slice(5, 7), ["other", "other"]);
  assert.equal(post.roles[7], "total.label");
  assert.equal(post.roles[8], "total.value");
  assert.equal(post.roles[9], "item.name");
  assert.equal(post.roles[10], "item.price");
  assert.equal(post.starts[9], true);
});

test("parseMoney repairs common OCR digit confusions conservatively", () => {
  assert.equal(parseMoney("35.O00"), 35000);
  assert.equal(parseMoney("12,50l"), 12501);
  assert.equal(parseMoney("500ML"), null);
  assert.equal(parseMoney("250GR"), null);
  assert.equal(parseMoney("INV-01"), null);
  assert.equal(parseMoney("B12"), null);
});

test("rerankWithL5 recovers total/paid/change, removes phantom item, and preserves raw text", () => {
  const labels = ["other", "item.name", "item.price", "total.value", "payment.amount", "change.value", "subtotal.value", "discount.value"];
  const mkProbs = (pairs) => pairs.map((p) => {
    const row = new Float32Array(labels.length).fill(0.01);
    for (const [k, v] of Object.entries(p)) row[labels.indexOf(k)] = v;
    return row;
  });
  const lines = [
    {text: "KOPI SUSU", row: 0}, {text: "20,000", row: 0},
    {text: "ROTI BAKAR", row: 1}, {text: "15,000", row: 1},
    {text: "TOTAL", row: 2}, {text: "35.O00", row: 2},
    {text: "TUNAI", row: 3}, {text: "50,000", row: 3},
    {text: "KEMBALI", row: 4}, {text: "15,000", row: 4},
  ];
  const roles = ["item.name", "item.price", "item.name", "item.price", "other", "item.price", "other", "payment.amount", "other", "change.value"];
  const starts = [true, false, true, false, false, true, false, false, false, false];
  const probs = mkProbs([
    {"item.name": 0.9}, {"item.price": 0.9},
    {"item.name": 0.9}, {"item.price": 0.9},
    {"other": 0.8}, {"item.price": 0.45, "total.value": 0.40},
    {"other": 0.8}, {"payment.amount": 0.9},
    {"other": 0.8}, {"change.value": 0.9},
  ]);
  const res = rerankWithL5(lines, roles, starts, probs, labels);
  assert.equal(res.fields.total, "35.O00");
  assert.equal(res.fields.paid, "50,000");
  assert.equal(res.fields.change, "15,000");
  assert.equal(res.items.length, 2);
  const l5 = computeL5(res.fields, res.items);
  assert.equal(l5.checks.paid_change, true);
  assert.equal(l5.checks.items_sum, true);
});

test("rerankWithL5 does not hallucinate missing fields without arithmetic match", () => {
  const labels = ["other", "item.name", "item.price", "total.value", "payment.amount", "change.value", "subtotal.value", "discount.value"];
  const lines = [{text: "KOPI", row: 0}, {text: "20,000", row: 0}, {text: "25,000", row: 1}];
  const roles = ["item.name", "item.price", "other"];
  const starts = [true, false, false];
  const probs = [
    [0.1, 0.8, 0, 0, 0, 0, 0, 0],
    [0.1, 0, 0.8, 0, 0, 0, 0, 0],
    [0.7, 0, 0, 0.1, 0.1, 0.1, 0, 0],
  ];
  const res = rerankWithL5(lines, roles, starts, probs, labels);
  assert.equal(res.fields.total, null);
  assert.equal(res.fields.subtotal, null);
  assert.equal(res.fields.change, null);
});

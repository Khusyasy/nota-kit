import test from "node:test";
import assert from "node:assert/strict";
import {postprocessRoles} from "../src/index.js";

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

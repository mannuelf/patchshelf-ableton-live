import assert from "node:assert/strict";
import { test } from "node:test";
import { orderPatches } from "../src/patches.ts";

const patch = (title: string, seconds: number | null = null) => ({ id: title, title, visibility: "private", seconds });
const first = (clip: string, titles: string[]) => orderPatches(titles.map((title) => patch(title)), clip)[0]!.title;

test("the title with one or two typing errors goes first", () => {
  const titles = ["Pad", "Juno Style Bass"];
  for (const clip of ["Juno Styke Bass", "junostylebass", "JUNO STYL BAS"]) assert.equal(first(clip, titles), "Juno Style Bass");
  assert.equal(first("Juno Stab", titles), "Pad");
});

test("a short name must be exact", () => {
  assert.equal(first("Pod", ["Lead", "Pad"]), "Lead");
});

test("the closest title wins, and the rest keep their order with silent patches first", () => {
  const found = orderPatches([patch("Bass one", 10), patch("Lead"), patch("Bass two")], "Bass on");
  assert.deepEqual(
    found.map(({ title }) => title),
    ["Bass one", "Lead", "Bass two"],
  );
});

import { test } from "vitest";
import assert from "node:assert/strict";
import { drawNames, type Person } from "../convex/lib/match";

function check(people: Person[], m: Map<string, string>) {
  assert.equal(m.size, people.length);
  assert.equal(new Set(m.values()).size, people.length, "everyone receives once");
  const byId = new Map(people.map((p) => [p.id, p]));
  for (const [g, r] of m) {
    assert.notEqual(g, r, "no self-draw");
    const hg = byId.get(g)!.household;
    const hr = byId.get(r)!.household;
    if (hg && hr) assert.notEqual(hg.toLowerCase(), hr.toLowerCase(), "no same household");
  }
}

test("simple group", () => {
  const people = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
  for (let i = 0; i < 200; i++) check(people, drawNames(people)!);
});

test("households respected", () => {
  const people: Person[] = [
    { id: "joe", household: "DiGiuseppe" },
    { id: "spouse", household: "digiuseppe" },
    { id: "kid", household: "DiGiuseppe" },
    { id: "mom", household: "Mom & Dad" },
    { id: "dad", household: "Mom & Dad" },
    { id: "aunt" },
  ];
  for (let i = 0; i < 200; i++) check(people, drawNames(people)!);
});

test("impossible draw returns null", () => {
  const people: Person[] = [
    { id: "a", household: "x" },
    { id: "b", household: "x" },
    { id: "c", household: "x" },
  ];
  assert.equal(drawNames(people), null);
  assert.equal(drawNames([{ id: "solo" }]), null);
});

test("tight but possible: two households of two", () => {
  const people: Person[] = [
    { id: "a", household: "1" },
    { id: "b", household: "1" },
    { id: "c", household: "2" },
    { id: "d", household: "2" },
  ];
  for (let i = 0; i < 200; i++) check(people, drawNames(people)!);
});

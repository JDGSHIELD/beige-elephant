import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import { matchEmail } from "../convex/lib/emails";

const modules = import.meta.glob("../convex/**/*.ts");

test("fillSampleProfiles keeps real summaries, fills the rest, tops up the group", async () => {
  const t = convexTest(schema, modules);
  const org = await t.mutation(api.groups.create, { name: "Family", budgetMin: 25, budgetMax: 50, organizerEmail: "org@example.com" });
  await t.mutation(api.groups.addMember, { organizerToken: org, name: "New Stinky" });
  await t.mutation(api.groups.addMember, { organizerToken: org, name: "Pat" });
  const before = (await t.query(api.groups.organizerView, { organizerToken: org }))!;
  const stinky = before.members.find((m) => m.name === "New Stinky")!;
  await t.run(async (ctx) => {
    await ctx.db.patch(stinky._id, { status: "approved", synopsis: "REAL", giftHints: "" });
  });

  const res = await t.mutation(internal.dev.fillSampleProfiles, { organizerToken: org });
  expect(res.keptReal).toEqual(["New Stinky"]);
  expect(res.added).toHaveLength(2);

  const after = (await t.query(api.groups.organizerView, { organizerToken: org }))!;
  expect(after.members).toHaveLength(4);
  expect(after.members.every((m) => m.status === "approved")).toBe(true);
  const real = await t.query(api.members.view, { token: stinky.token });
  expect(real!.synopsis).toBe("REAL");
  const pat = await t.query(api.members.view, { token: after.members.find((m) => m.name === "Pat")!.token });
  expect(pat!.synopsis).toContain("Pat");
  expect(pat!.synopsis).not.toContain("{name}");
});

test("match email escapes input and drops unsafe links", () => {
  const e = matchEmail({
    giverName: "Ann",
    recipientName: "<b>Bob</b>",
    groupName: "Family",
    budgetMin: 25,
    budgetMax: 50,
    synopsis: "Likes things.",
    giftHints: "- clamps",
    gifts: [{ name: "Thing", priceUsd: 30, why: "Because.", url: "javascript:alert(1)" }],
    link: "https://example.com/m/abc",
  });
  expect(e.html).not.toContain("<b>Bob</b>");
  expect(e.html).not.toContain("javascript:");
  expect(e.text).toContain("https://example.com/m/abc");
});

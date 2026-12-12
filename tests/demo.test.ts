import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import schema from "../convex/schema";
import { api } from "../convex/_generated/api";

vi.mock("../convex/lib/ai", async (orig) => {
  const real = await orig<typeof import("../convex/lib/ai")>();
  const create = async () => ({
    stop_reason: "tool_use",
    content: [{ type: "tool_use", id: "t", name: "submit_gifts", input: { gifts: [{ name: "Thing", priceUsd: 30, why: "Fits.", url: "https://example.com/x" }] } }],
  });
  return { ...real, claude: () => ({ messages: { create } }) };
});

const modules = import.meta.glob("../convex/**/*.ts");

test("demo: start → skip chat → draw → gifts → email", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  const org = await t.mutation(api.demo.start, {});
  let v = (await t.query(api.groups.organizerView, { organizerToken: org }))!;
  expect(v.group.demo).toBe(true);
  expect(v.members).toHaveLength(4);
  const me = v.members.find((m) => m.status === "invited")!;

  await t.mutation(api.demo.useSampleProfile, { token: me.token });
  await t.mutation(api.groups.drawNames, { organizerToken: org });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const e = await t.query(api.demo.email, { token: me.token, origin: "https://x.test" });
  expect(e?.state).toBe("ready");
  if (e?.state === "ready") {
    expect(e.html).toContain("https://x.test/m/" + me.token);
    expect(e.html).toContain("Thing");
  }
  vi.useRealTimers();
});

test("skip-chat is refused outside demo groups", async () => {
  const t = convexTest(schema, modules);
  const org = await t.mutation(api.groups.create, { name: "Real", budgetMin: 10, budgetMax: 20, organizerEmail: "org@example.com" });
  await t.mutation(api.groups.addMember, { organizerToken: org, name: "A" });
  const v = (await t.query(api.groups.organizerView, { organizerToken: org }))!;
  await expect(t.mutation(api.demo.useSampleProfile, { token: v.members[0].token })).rejects.toThrow();
});

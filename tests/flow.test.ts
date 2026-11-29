import { convexTest } from "convex-test";
import { describe, expect, test, vi, beforeEach } from "vitest";
import schema from "../convex/schema";
import { api } from "../convex/_generated/api";

// Fake Claude: replies to interview turns, synopses, and gift searches.
const create = vi.fn();
vi.mock("../convex/lib/ai", async (orig) => {
  const real = await orig<typeof import("../convex/lib/ai")>();
  return { ...real, claude: () => ({ messages: { create } }) };
});

const modules = import.meta.glob("../convex/**/*.ts");

beforeEach(() => {
  create.mockReset();
  create.mockImplementation(async (req: { system: string; tools?: unknown[] }) => {
    if (req.tools) {
      return {
        stop_reason: "tool_use",
        content: [
          {
            type: "tool_use",
            id: "t1",
            name: "submit_gifts",
            input: {
              gifts: [
                { name: "Wera Kraftform Kompakt 25", priceUsd: 45, why: "Loves making things.", url: "https://example.com/wera", store: "Example" },
                { name: "Bad pick", why: "no price", url: "javascript:alert(1)" },
              ],
            },
          },
        ],
      };
    }
    if (req.system.includes("JSON object")) {
      return { stop_reason: "end_turn", content: [{ type: "text", text: '{"synopsis":"Sam builds furniture.","giftHints":"- wants clamps"}' }] };
    }
    return { stop_reason: "end_turn", content: [{ type: "text", text: "Lovely. Thanks so much! [[DONE]]" }] };
  });
});

describe("full exchange", () => {
  test("create → interview → approve → draw → gifts", async () => {
    vi.useFakeTimers();
    const t = convexTest(schema, modules);
    const org = await t.mutation(api.groups.create, { name: "Family", budgetMin: 25, budgetMax: 50 });
    for (const [name, household] of [["Ann", "A"], ["Bob", "A"], ["Cat", undefined], ["Dee", undefined]] as const)
      await t.mutation(api.groups.addMember, { organizerToken: org, name, household });

    const view = await t.query(api.groups.organizerView, { organizerToken: org });
    expect(view!.members).toHaveLength(4);
    // Organizer view must not expose answers.
    expect(JSON.stringify(view)).not.toContain("synopsis");

    await expect(t.mutation(api.groups.drawNames, { organizerToken: org })).rejects.toThrow(/Still waiting/);

    for (const m of view!.members) {
      await t.mutation(api.members.startInterview, { token: m.token });
      await t.mutation(api.members.sendAnswer, { token: m.token, text: "Great year, built a table." });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      const mv = await t.query(api.members.view, { token: m.token });
      expect(mv!.status).toBe("review");
      expect(mv!.synopsis).toBe("Sam builds furniture.");
      expect(mv!.messages.map((x) => x.role)).toEqual(["host", "guest", "host"]);
      await t.mutation(api.members.approveSynopsis, { token: m.token, synopsis: `${m.name} likes wood.`, giftHints: "- clamps" });
    }

    await t.mutation(api.groups.drawNames, { organizerToken: org });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const recipients = new Set<string>();
    for (const m of view!.members) {
      const mv = await t.query(api.members.view, { token: m.token });
      const g = mv!.giving!;
      expect(g.name).not.toBe(m.name);
      if (m.household === "A") expect(["Ann", "Bob"]).not.toContain(g.name);
      recipients.add(g.name);
      expect(g.synopsis).toBe(`${g.name} likes wood.`);
      expect(g.gifts!.status).toBe("ready");
      expect(g.gifts!.items[0].name).toContain("Wera");
      // unsafe URL is stripped
      expect(g.gifts!.items.every((i) => !i.url || i.url.startsWith("https://"))).toBe(true);
    }
    expect(recipients.size).toBe(4);
    vi.useRealTimers();
  });

  test("host failure keeps the answer and offers retry", async () => {
    vi.useFakeTimers();
    const t = convexTest(schema, modules);
    const org = await t.mutation(api.groups.create, { name: "G", budgetMin: 10, budgetMax: 20 });
    await t.mutation(api.groups.addMember, { organizerToken: org, name: "Ann" });
    const token = (await t.query(api.groups.organizerView, { organizerToken: org }))!.members[0].token;
    await t.mutation(api.members.startInterview, { token });
    create.mockRejectedValueOnce(new Error("overloaded"));
    await t.mutation(api.members.sendAnswer, { token, text: "hello" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    let mv = await t.query(api.members.view, { token });
    expect(mv!.hostError).toBe(true);
    expect(mv!.messages.at(-1)!.text).toBe("hello");
    await t.mutation(api.members.retryReply, { token });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    mv = await t.query(api.members.view, { token });
    expect(mv!.hostError).toBe(false);
    expect(mv!.status).toBe("review");
    vi.useRealTimers();
  });

  test("bad tokens are rejected", async () => {
    const t = convexTest(schema, modules);
    expect(await t.query(api.members.view, { token: "nope" })).toBeNull();
    await expect(t.mutation(api.members.sendAnswer, { token: "nope", text: "x" })).rejects.toThrow();
  });
});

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
    const org = await t.mutation(api.groups.create, { name: "Family", budgetMin: 25, budgetMax: 50, organizerEmail: "org@example.com" });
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
    const org = await t.mutation(api.groups.create, { name: "G", budgetMin: 10, budgetMax: 20, organizerEmail: "org@example.com" });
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

describe("organizer email and lost links", () => {
  const modulesForEmail = import.meta.glob("../convex/**/*.ts");

  test("creating a group needs an email, and emails the organizer link", async () => {
    vi.useFakeTimers();
    vi.stubEnv("RESEND_API_KEY", "test");
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ id: "1" }));
    vi.stubGlobal("fetch", fetchMock);
    const t = convexTest(schema, modulesForEmail);
    await expect(
      t.mutation(api.groups.create, { name: "Fam", budgetMin: 10, budgetMax: 20, organizerEmail: "nope" }),
    ).rejects.toThrow(/email/);
    const org = await t.mutation(api.groups.create, {
      name: "Fam",
      budgetMin: 10,
      budgetMax: 20,
      organizerEmail: " Me@Example.com ",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    const body = JSON.parse(String(init!.body));
    expect(body.to).toEqual(["me@example.com"]);
    expect(body.html).toContain(`/o/${org}`);
    const view = await t.query(api.groups.organizerView, { organizerToken: org });
    expect(view!.group.organizerEmail).toBe("me@example.com");
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  test("lost link: emails every group for that address, limited, and silent for unknown ones", async () => {
    vi.useFakeTimers();
    vi.stubEnv("RESEND_API_KEY", "test");
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ id: "1" }));
    vi.stubGlobal("fetch", fetchMock);
    const t = convexTest(schema, modulesForEmail);
    const a = await t.mutation(api.groups.create, { name: "A", budgetMin: 1, budgetMax: 2, organizerEmail: "me@example.com" });
    const b = await t.mutation(api.groups.create, { name: "B", budgetMin: 1, budgetMax: 2, organizerEmail: "me@example.com" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    fetchMock.mockClear();

    await t.mutation(api.groups.recoverLink, { email: "ME@example.com" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const html = JSON.parse(String(fetchMock.mock.calls[0][1]!.body)).html as string;
    expect(html).toContain(`/o/${a}`);
    expect(html).toContain(`/o/${b}`);

    // Asking again right away doesn't send another email.
    fetchMock.mockClear();
    await t.mutation(api.groups.recoverLink, { email: "me@example.com" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(fetchMock).not.toHaveBeenCalled();

    // Unknown address: same answer, no email.
    await t.mutation(api.groups.recoverLink, { email: "stranger@example.com" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  test("an older group without an email can add one", async () => {
    vi.useFakeTimers();
    const t = convexTest(schema, modulesForEmail);
    const token = "old-group-token";
    await t.run((ctx) =>
      ctx.db.insert("groups", { name: "Old", budgetMin: 1, budgetMax: 2, organizerToken: token, status: "collecting" }),
    );
    expect((await t.query(api.groups.organizerView, { organizerToken: token }))!.group.organizerEmail).toBeNull();
    await t.mutation(api.groups.setOrganizerEmail, { organizerToken: token, email: "late@example.com" });
    expect((await t.query(api.groups.organizerView, { organizerToken: token }))!.group.organizerEmail).toBe(
      "late@example.com",
    );
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    vi.useRealTimers();
  });
});

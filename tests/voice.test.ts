import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import schema from "../convex/schema";
import { api } from "../convex/_generated/api";

const modules = import.meta.glob("../convex/**/*.ts");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function setup() {
  const t = convexTest(schema, modules);
  const org = await t.mutation(api.groups.create, { name: "G", budgetMin: 10, budgetMax: 20, organizerEmail: "org@example.com" });
  await t.mutation(api.groups.addMember, { organizerToken: org, name: "Ann" });
  const token = (await t.query(api.groups.organizerView, { organizerToken: org }))!.members[0].token;
  return { t, token };
}

test("Holly's messages get an AI-voice recording", async () => {
  vi.useFakeTimers();
  vi.stubEnv("ELEVENLABS_API_KEY", "test");
  const fetchMock = vi.fn(async () => new Response(new Uint8Array(2000), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  const { t, token } = await setup();
  await t.mutation(api.members.startInterview, { token });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  const view = await t.query(api.members.view, { token });
  expect(view!.aiVoice).toBe(true);
  expect(view!.messages[0].audioUrl).toBeTruthy();
  expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain("/text-to-speech/");
});

test("no key: no recording, browser voice fallback", async () => {
  vi.useFakeTimers();
  const { t, token } = await setup();
  await t.mutation(api.members.startInterview, { token });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  const view = await t.query(api.members.view, { token });
  expect(view!.aiVoice).toBe(false);
  expect(view!.messages[0].audioUrl).toBeNull();
});

test("transcribe returns the spoken words", async () => {
  vi.stubEnv("ELEVENLABS_API_KEY", "test");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ text: " I built a table. " })));
  const { t, token } = await setup();
  await t.mutation(api.members.startInterview, { token });
  const text = await t.action(api.voice.transcribe, { token, audio: new ArrayBuffer(5000), mimeType: "audio/mp4" });
  expect(text).toBe("I built a table.");
  await expect(
    t.action(api.voice.transcribe, { token: "bad", audio: new ArrayBuffer(5000), mimeType: "audio/mp4" }),
  ).rejects.toThrow();
});

test("out of ElevenLabs credits: transcribe says voice is unavailable", async () => {
  vi.stubEnv("ELEVENLABS_API_KEY", "test");
  const quota = { detail: { code: "quota_exceeded", status: "quota_exceeded" } };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(quota, { status: 401 })));
  const { t, token } = await setup();
  await t.mutation(api.members.startInterview, { token });
  const err = await t
    .action(api.voice.transcribe, { token, audio: new ArrayBuffer(5000), mimeType: "audio/mp4" })
    .catch((e) => e);
  expect(err.data).toMatchObject({ code: "voice_unavailable" });
});

test("no key: transcribe says voice is unavailable", async () => {
  const { t, token } = await setup();
  await t.mutation(api.members.startInterview, { token });
  const err = await t
    .action(api.voice.transcribe, { token, audio: new ArrayBuffer(5000), mimeType: "audio/mp4" })
    .catch((e) => e);
  expect(err.data).toMatchObject({ code: "voice_unavailable" });
});

test("bad audio is not treated as an outage", async () => {
  vi.stubEnv("ELEVENLABS_API_KEY", "test");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ detail: "bad file" }, { status: 400 })));
  const { t, token } = await setup();
  await t.mutation(api.members.startInterview, { token });
  const err = await t
    .action(api.voice.transcribe, { token, audio: new ArrayBuffer(5000), mimeType: "audio/mp4" })
    .catch((e) => e);
  expect(err.data).toMatch(/Couldn't hear that clearly/);
});

import { describe, expect, test } from "bun:test";
import {
  candidateIdentity,
  createCandidateLedger,
  normalizeCandidateName,
  registrableDomain,
  type CandidateEntry,
  type CandidateLedgerStore,
  type CandidateScope,
  type SharedVerdict,
} from "../src/index";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MATCH_OUTCOMES = new Set(["saved", "score_failed", "duplicate"]);

const memoryStore = () => {
  const entries = new Map<string, CandidateEntry>();
  const shared = new Map<string, SharedVerdict>();
  const keyOf = (entry: Pick<CandidateEntry, "scope" | "kind" | "identityKey">) => `${entry.scope.ownerId}|${entry.kind}|${entry.identityKey}`;
  const store: CandidateLedgerStore = {
    findShared: async (keys) => keys.flatMap((key) => { const verdict = shared.get(key); return verdict ? [verdict] : []; }),
    listEntries: async (scope, kind, since) => [...entries.values()].filter((entry) =>
      entry.scope.ownerId === scope.ownerId && entry.kind === kind &&
      (entry.decidedAt >= since || MATCH_OUTCOMES.has(entry.outcome))),
    saveEntry: async (entry) => { entries.set(keyOf(entry), structuredClone(entry)); },
    saveShared: async (verdict) => { shared.set(verdict.identityKey, structuredClone(verdict)); },
  };

  return { entries, shared, store };
};

const setup = (versions = { fitRulesVersion: 2, identityRulesVersion: 2 }) => {
  const memory = memoryStore();
  let clock = new Date("2026-12-10T12:00:00Z").getTime();
  const policy = { ...versions, blockedRetryHours: 24, memoryDays: 30, staleBudget: 2 };
  const ledger = createCandidateLedger(memory.store, policy, () => new Date(clock));

  return { ...memory, advance: (ms: number) => { clock += ms; }, ledger, policy };
};
const andrea: CandidateScope = { intakeId: "intake-1", ownerId: "andrea" };
const other: CandidateScope = { intakeId: "intake-9", ownerId: "someone-else" };

describe("identity", () => {
  test("normalizes names without merging brands into legal suffixes", () => {
    expect(normalizeCandidateName("The Home Depot, Inc.")).toBe("home depot");
    expect(normalizeCandidateName("Profit.co")).toBe("profit co");
    expect(normalizeCandidateName("Fast Company")).toBe("fast company");
    expect(normalizeCandidateName("Heating, Cooling & Sheet Metal")).toBe("heating cooling and sheet metal");
  });
  test("reduces hosts to the organization's registrable domain", () => {
    expect(registrableDomain("https://www.danmartell.com/about")).toBe("danmartell.com");
    expect(registrableDomain("app.skool.com")).toBe("skool.com");
    expect(registrableDomain("shop.example.co.uk")).toBe("example.co.uk");
    expect(registrableDomain("andrea.substack.com")).toBe("andrea.substack.com");
    expect(registrableDomain("https://www.linkedin.com/company/x")).toBeNull();
    expect(registrableDomain("not a domain")).toBeNull();
  });
  test("a customer page under a hosting platform's path identifies no organization; the bare platform is itself", () => {
    expect(registrableDomain("https://www.iheart.com/podcast/256-potty-talk-31127342/")).toBeNull();
    expect(registrableDomain("https://www.skool.com/contractor-mastermind/about")).toBeNull();
    expect(registrableDomain("https://www.buzzsprout.com/123456")).toBeNull();
    expect(registrableDomain("https://www.meetup.com/austin-contractors/")).toBeNull();
    expect(registrableDomain("https://www.skool.com/")).toBe("skool.com");
    expect(registrableDomain("iheart.com")).toBe("iheart.com");
    expect(registrableDomain("crewless.buzzsprout.com/episodes/1")).toBe("crewless.buzzsprout.com");
    expect(registrableDomain("https://www.landscapeprofessionals.org/LP/About")).toBe("landscapeprofessionals.org");
  });
  test("two podcasts on one hosting platform are two candidates, not one", async () => {
    const { ledger } = setup();
    await ledger.record({ domain: "https://www.iheart.com/podcast/256-potty-talk/", kind: "company", name: "Potty Talk", outcome: "saved", matchId: "m1", scope: andrea, stage: "saved" });
    expect(await ledger.afterResolve(andrea, { domain: "https://www.iheart.com/podcast/999-hvac-hour/", kind: "company", memberNamed: false, name: "HVAC Hour" })).toEqual({ action: "research" });
  });
  test("name variants converge on one identity once the domain is known", () => {
    const a = candidateIdentity({ domain: "profitfirstprofessionals.com", kind: "company", name: "Profit First Professionals" });
    const b = candidateIdentity({ domain: "https://www.profitfirstprofessionals.com", kind: "company", name: "Profit First Professionals International" });
    expect(a.identityKey).toBe(b.identityKey);
    expect(candidateIdentity({ kind: "company", name: "Loom" }).identityKey).not.toBe(candidateIdentity({ kind: "company", name: "Loom Pro Services" }).identityKey);
  });
});

describe("screening", () => {
  test("a remembered verdict is a repeat: no new row, suggestion counted, alias kept", async () => {
    const { entries, ledger } = setup();
    await ledger.record({ domain: "loom.com", kind: "company", name: "Loom", outcome: "fit_rejected", scope: andrea, stage: "fit" });
    const decision = await ledger.screen(andrea, { domain: "loom.com", kind: "company", memberNamed: false, name: "Loom Inc" });
    expect(decision).toMatchObject({ action: "skip", outcome: "fit_rejected", repeat: true });
    expect(entries.size).toBe(1);
    expect([...entries.values()][0]).toMatchObject({ aliases: ["Loom Inc"], timesSuggested: 2 });
  });
  test("competitors are remembered, unless the member named them; adjacent goes on to the fit check", async () => {
    const { ledger } = setup();
    expect(await ledger.screen(andrea, { kind: "company", memberNamed: false, name: "Strategic Coach", relationship: "adjacent" })).toEqual({ action: "research" });
    expect(await ledger.screen(andrea, { kind: "company", memberNamed: false, name: "Calendly", relationship: "competitor" })).toMatchObject({ action: "skip", outcome: "relationship_excluded", repeat: false });
    expect(await ledger.screen(andrea, { kind: "company", memberNamed: false, name: "Calendly", relationship: "complementary" })).toMatchObject({ action: "skip", repeat: true });
    expect(await ledger.screen(andrea, { kind: "company", memberNamed: true, name: "Calendly", relationship: "competitor" })).toEqual({ action: "research" });
  });
  test("a named candidate never re-buys a paid verdict under the current rules", async () => {
    const { ledger } = setup();
    await ledger.record({ kind: "company", memberNamed: true, name: "Contrarian Thinking", outcome: "fit_rejected", scope: andrea, stage: "fit" });
    expect(await ledger.screen(andrea, { kind: "company", memberNamed: true, name: "Contrarian Thinking" })).toMatchObject({ action: "skip", outcome: "fit_rejected" });
  });
  test("errors are never remembered", async () => {
    const { ledger } = setup();
    await ledger.record({ kind: "company", name: "Podium", outcome: "error", scope: andrea, stage: "identity" });
    expect(await ledger.screen(andrea, { kind: "company", memberNamed: false, name: "Podium" })).toEqual({ action: "research" });
  });
  test("member verdicts expire after the memory window", async () => {
    const { advance, ledger } = setup();
    await ledger.record({ kind: "company", name: "Thinkific", outcome: "fit_rejected", scope: andrea, stage: "fit" });
    advance(31 * DAY);
    expect(await ledger.screen(andrea, { kind: "company", memberNamed: false, name: "Thinkific" })).toEqual({ action: "research" });
  });
  test("a saved match is remembered regardless of age", async () => {
    const { advance, ledger } = setup();
    await ledger.record({ domain: "jobber.com", kind: "company", matchId: "m1", name: "Jobber", outcome: "saved", scope: andrea, stage: "saved" });
    advance(400 * DAY);
    expect(await ledger.screen(andrea, { kind: "company", memberNamed: true, name: "Jobber" })).toMatchObject({ action: "skip", outcome: "saved" });
  });
});

describe("shared identity verdicts", () => {
  test("an identity verdict found for one member spares every other member the research", async () => {
    const { ledger } = setup();
    await ledger.record({ domain: "hvacmentor.com", kind: "company", name: "HVAC Mentor", outcome: "not_found", scope: andrea, stage: "identity" });
    const decision = await ledger.afterResolve(other, { domain: "hvacmentor.com", kind: "company", memberNamed: false, name: "HVAC Mentor" });
    expect(decision).toMatchObject({ action: "skip", outcome: "not_found", repeat: false });
  });
  test("blocked is inconclusive: retried after a day and never queued as a stale rejection", async () => {
    const { advance, ledger } = setup();
    await ledger.record({ domain: "skool.com", kind: "company", name: "Skool", outcome: "blocked", scope: andrea, stage: "identity" });
    expect(await ledger.afterResolve(other, { domain: "skool.com", kind: "company", memberNamed: false, name: "Skool" })).toMatchObject({ action: "skip", outcome: "blocked" });
    expect((await ledger.planRound(andrea, "company", [])).priority).toEqual([]);
    advance(25 * HOUR);
    expect(await ledger.screen(andrea, { domain: "skool.com", kind: "company", memberNamed: false, name: "Skool" })).toEqual({ action: "research" });
  });
  test("a name variant collapses into the saved match once its domain resolves", async () => {
    const { ledger } = setup();
    await ledger.record({ domain: "profitfirstprofessionals.com", kind: "company", matchId: "m2", name: "Profit First Professionals", outcome: "saved", scope: andrea, stage: "saved" });
    expect(await ledger.screen(andrea, { kind: "company", memberNamed: false, name: "Profit First Professionals International" })).toEqual({ action: "research" });
    expect(await ledger.afterResolve(andrea, { domain: "www.profitfirstprofessionals.com", kind: "company", memberNamed: false, name: "Profit First Professionals International" })).toMatchObject({ action: "skip", outcome: "duplicate", repeat: true });
  });
});

describe("planning and rules versions", () => {
  test("older-rules rejections are rechecked newest first within the budget, then leave the queue", async () => {
    const { advance, ledger, policy, store } = setup({ fitRulesVersion: 1, identityRulesVersion: 1 });
    for (const name of ["Old A", "Old B", "Old C"]) {
      await ledger.record({ kind: "company", name, outcome: "not_found", scope: andrea, stage: "identity" });
      advance(HOUR);
    }
    const upgraded = createCandidateLedger(store, { ...policy, identityRulesVersion: 2 }, () => new Date("2026-12-10T16:00:00Z"));
    expect((await upgraded.planRound(andrea, "company", [])).priority).toEqual(["Old C", "Old B"]);
    expect(await upgraded.screen(andrea, { kind: "company", memberNamed: false, name: "Old C" })).toEqual({ action: "research" });
    await upgraded.record({ kind: "company", name: "Old C", outcome: "not_found", scope: andrea, stage: "identity" });
    expect((await upgraded.planRound(andrea, "company", [])).priority).toEqual(["Old B", "Old A"]);
  });
  test("a person hidden as unreachable is researched again once identity rules move on, but never queued for paid recheck", async () => {
    const { ledger, policy, store } = setup({ fitRulesVersion: 1, identityRulesVersion: 1 });
    await ledger.record({ kind: "person", name: "Linda Turnage", outcome: "hidden_unreachable", scope: andrea, stage: "identity" });
    expect(await ledger.screen(andrea, { kind: "person", memberNamed: false, name: "Linda Turnage" })).toMatchObject({ action: "skip", outcome: "hidden_unreachable" });
    const upgraded = createCandidateLedger(store, { ...policy, identityRulesVersion: 2 }, () => new Date("2026-12-10T16:00:00Z"));
    expect(await upgraded.screen(andrea, { kind: "person", memberNamed: false, name: "Linda Turnage" })).toEqual({ action: "research" });
    expect((await upgraded.planRound(andrea, "person", [])).priority).toEqual([]);
  });
  test("named candidates come first unless already settled, and remembered names are excluded", async () => {
    const { ledger } = setup();
    await ledger.record({ kind: "company", matchId: "m3", name: "Dan Martell", outcome: "saved", scope: andrea, stage: "saved" });
    await ledger.record({ kind: "company", name: "Calendly", outcome: "relationship_excluded", scope: andrea, stage: "screened" });
    const plan = await ledger.planRound(andrea, "company", ["Dan Martell", "Contrarian Thinking", "Calendly", "contrarian thinking"]);
    expect(plan.priority).toEqual(["Contrarian Thinking", "Calendly"]);
    expect(plan.exclude.sort()).toEqual(["Calendly", "Dan Martell"]);
  });
});

describe("explain", () => {
  test("finds a candidate by alias or domain and reports whether it is stale", async () => {
    const { ledger, policy, store } = setup({ fitRulesVersion: 1, identityRulesVersion: 1 });
    await ledger.record({ domain: "safeplumbing.org", kind: "company", name: "Plumbing Manufacturers International", outcome: "not_found", scope: andrea, stage: "identity" });
    await ledger.record({ domain: "safeplumbing.org", kind: "company", name: "PMI", outcome: "not_found", scope: andrea, stage: "identity" });
    const upgraded = createCandidateLedger(store, { ...policy, identityRulesVersion: 2 });
    const byAlias = await upgraded.explain(andrea, "company", "Plumbing Manufacturers International");
    expect(byAlias).toMatchObject({ entry: { displayName: "PMI" }, remembered: false, stale: true });
    expect(byAlias?.label).toContain("own website");
    expect((await upgraded.explain(andrea, "company", "https://safeplumbing.org"))?.entry.identityKey).toBe("domain:safeplumbing.org");
    expect(await upgraded.explain(andrea, "company", "Nobody Inc")).toBeNull();
  });
});

describe("intakes", () => {
  const nextIntake: CandidateScope = { intakeId: "intake-2", ownerId: "andrea" };
  test("a fit judgement belongs to its intake; identity verdicts and matches span all of them", async () => {
    const { ledger } = setup();
    await ledger.record({ kind: "company", name: "Thinkific", outcome: "fit_rejected", scope: andrea, stage: "fit" });
    await ledger.record({ kind: "company", name: "Calendly", outcome: "relationship_excluded", scope: andrea, stage: "screened" });
    await ledger.record({ kind: "company", name: "HVAC Mentor", outcome: "not_found", scope: andrea, stage: "identity" });
    await ledger.record({ kind: "company", matchId: "m4", name: "Jobber", outcome: "saved", scope: andrea, stage: "saved" });
    expect(await ledger.screen(nextIntake, { kind: "company", memberNamed: false, name: "Thinkific" })).toEqual({ action: "research" });
    expect(await ledger.screen(nextIntake, { kind: "company", memberNamed: false, name: "Calendly", relationship: "complementary" })).toEqual({ action: "research" });
    expect(await ledger.screen(nextIntake, { kind: "company", memberNamed: false, name: "HVAC Mentor" })).toMatchObject({ action: "skip", outcome: "not_found" });
    expect(await ledger.screen(nextIntake, { kind: "company", memberNamed: false, name: "Jobber" })).toMatchObject({ action: "skip", outcome: "saved" });
    expect((await ledger.planRound(nextIntake, "company", [])).exclude.sort()).toEqual(["HVAC Mentor", "Jobber"]);
  });
  test("another intake's stale fit rejections are not queued for recheck", async () => {
    const { ledger, policy, store } = setup({ fitRulesVersion: 1, identityRulesVersion: 1 });
    await ledger.record({ kind: "company", name: "Podpage", outcome: "fit_rejected", scope: andrea, stage: "fit" });
    const upgraded = createCandidateLedger(store, { ...policy, fitRulesVersion: 2 });
    expect((await upgraded.planRound(andrea, "company", [])).priority).toEqual(["Podpage"]);
    expect((await upgraded.planRound(nextIntake, "company", [])).priority).toEqual([]);
  });
});

test("stale free screens stop counting but are never queued for paid recheck", async () => {
  const { ledger, policy, store } = setup({ fitRulesVersion: 1, identityRulesVersion: 2 });
  await ledger.record({ kind: "company", name: "Loom", outcome: "relationship_excluded", scope: andrea, stage: "screened" });
  await ledger.record({ kind: "company", name: "Lunchclub", outcome: "fit_rejected", scope: andrea, stage: "fit" });
  const upgraded = createCandidateLedger(store, { ...policy, fitRulesVersion: 2 });
  expect((await upgraded.planRound(andrea, "company", [])).priority).toEqual(["Lunchclub"]);
  expect(await upgraded.screen(andrea, { kind: "company", memberNamed: false, name: "Loom", relationship: "complementary" })).toEqual({ action: "research" });
});

test("only the newest decision for a company counts when one company holds two entries", async () => {
  const { policy, store } = setup({ fitRulesVersion: 1, identityRulesVersion: 2 });
  const older = createCandidateLedger(store, policy, () => new Date("2026-12-01T00:00:00Z"));
  await older.record({ domain: "loom.com", kind: "company", name: "Loom", outcome: "fit_rejected", scope: andrea, stage: "fit" });
  const upgraded = createCandidateLedger(store, { ...policy, fitRulesVersion: 2 }, () => new Date("2026-12-05T00:00:00Z"));
  await upgraded.record({ kind: "company", name: "Loom", outcome: "relationship_excluded", scope: andrea, stage: "screened" });
  const plan = await upgraded.planRound(andrea, "company", []);
  expect(plan.priority).toEqual([]);
  expect(plan.exclude).toEqual(["Loom"]);
});

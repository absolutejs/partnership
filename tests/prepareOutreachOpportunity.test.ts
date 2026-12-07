import { expect, test } from "bun:test";
import { prepareOutreachOpportunity, type OutreachDecision } from "../src/prepareOutreachOpportunity";

const assess = async (facts: readonly string[]): Promise<OutreachDecision<string>> =>
  facts.includes("direct evidence") ? { status: "ready", plan: "grounded" } :
    { status: "hypothesis", plan: "tentative", question: "Which result matters to their clients?" };

test("recover a known fact downstream and stop before further research", async () => {
  const result = await prepareOutreachOpportunity({
    evidence: [], assess,
    routes: [
      { id: "private", research: async () => ({ status: "complete", evidence: [] }) },
      { id: "recipient", research: async () => ({ status: "complete", evidence: ["direct evidence"] }) },
      { id: "unused", research: async () => { throw Error("unnecessary lookup"); } },
    ],
  });
  expect(result.status).toBe("ready");
  expect(result.attempts.map(attempt => attempt.evidenceCount)).toEqual([0, 1]);
});

test("distinguish exhausted research from interrupted research before allowing a hypothesis", async () => {
  for (const status of ["complete", "partial", "unavailable"] as const) {
    const result = await prepareOutreachOpportunity({
      evidence: [], assess, routes: [{ id: "recipient", research: async () => ({ status, evidence: [] }) }],
    });
    expect(result.status).toBe(status === "complete" ? "hypothesis" : "interrupted");
  }
});

test("propagate a budget or cancellation error", async () => {
  const error = Error("budget exhausted");
  await expect(prepareOutreachOpportunity({ evidence: [], assess, routes: [
    { id: "private", research: async () => { throw error; } },
  ] })).rejects.toBe(error);
});

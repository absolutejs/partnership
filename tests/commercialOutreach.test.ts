import { expect, test } from "bun:test";
import { assessCommercialOpportunity, writeCommercialOutreach, type CommercialOpportunity } from "../src/commercialOutreach";
import type { PartnershipContext } from "../src/ai";

const evidence = [{ id: "recipient", text: "Repairs vintage looms for textile mills." }, { id: "sender", text: "Makes replacement shuttles." }];
const plan: CommercialOpportunity = {
  clients: "textile mills", kpi: "loom downtime", mechanism: "replacement shuttles", idea: "stage shuttles at service sites", example: "partner", reason: "repair channel",
  recipientEvidence: { source: "recipient", quote: evidence[0]!.text }, senderEvidence: { source: "sender", quote: evidence[1]!.text }, comparableResult: null,
};
const draft = { subject: "loom downtime", paragraphs: ["Can your service sites stock replacement shuttles?", "Want the stocking plan?"] };
const calls = (...responses: unknown[]): PartnershipContext => ({
  async generateObject(request) {
    if (!responses.length) throw Error("Unexpected extra call");
    return { object: request.validate(responses.shift()) };
  },
});
test("failed evidence selection cannot introduce a new source", async () => {
  const candidate = { ...plan, senderEvidence: "2", recipientEvidence: "3" };
  await expect(assessCommercialOpportunity({ evidence, policy: "" }, calls({ status: "ready", plan: candidate, question: null }))).rejects.toThrow();
  candidate.recipientEvidence = "1";
  const accepted = await assessCommercialOpportunity({ evidence, policy: "" }, calls({ status: "ready", plan: candidate, question: null }));
  expect(accepted.status === "ready" && accepted.plan.recipientEvidence).toEqual(plan.recipientEvidence);
});
test("unresolvable optional proof falls back to a prepared deliverable", async () => {
  const selected = { ...plan, recipientEvidence: 1, senderEvidence: "2", comparableResult: "absent" };
  const result = await assessCommercialOpportunity({ evidence, policy: "" }, calls({ status: "ready", plan: selected, question: null }));
  expect(result.status === "ready" && result.plan).toEqual(plan);
});

test("never offer an absent deliverable and review every repair", async () => {
  const input = { evidence, policy: "", plan, hypothesis: false, copyIssues: () => [] };
  await expect(writeCommercialOutreach(input, calls())).rejects.toThrow("prepared deliverable");
  const deliverable = { title: "Stocking plan", content: "Stage shuttles at service sites." };
  const repaired = { ...draft, subject: "shuttle stocking" };
  const result = await writeCommercialOutreach({ ...input, deliverable }, calls(draft, { issues: ["weak subject"], revision: repaired }, { issues: [], revision: null }));
  expect(result).toEqual({ status: "ready", draft: repaired });
  const held = await writeCommercialOutreach({ ...input, deliverable, copyIssues: () => ["copy too long"] }, calls(draft, { issues: [], revision: null }));
  expect(held.status).toBe("held");
});

test("a comparable outcome does not establish a promised asset", async () => {
  const result = await writeCommercialOutreach({
    plan: { ...plan, comparableResult: { source: "case", quote: "A workshop saved six hours." } },
    evidence, policy: "", hypothesis: false, copyIssues: () => [],
  }, calls({ subject: "shuttle repairs", paragraphs: ["A workshop saved six hours.", "Want me to send the kit spec?"] }, { issues: [], revision: null }));
  expect(result.status).toBe("held");
});

import { expect, test } from "bun:test";
import type { PartnershipContext } from "../src/ai";
import { reviewOpportunityApplication } from "../src/opportunityApplication";
const plan = { clients: "weavers", kpi: "downtime", mechanism: "select a spare", idea: "size a spare shuttle", reason: "repair work", example: "1", comparableResult: null, recipientEvidence: { source: "case", quote: "We repaired damaged shuttles at the mill." }, senderEvidence: { source: "offer", quote: "We size and supply replacement shuttles." } };
const review = (value: unknown): PartnershipContext => ({ async generateObject(req) { expect(req.toolName).toBe("review_opportunity_application"); return { object: req.validate(value) }; } });
test("a proposed application must attribute both passages to the correct party", async () => {
  const supported = { status: "supported", recipientAction: "R1", senderCapability: "S1", application: "Size a spare while inspecting the damaged shuttle." };
  expect(await reviewOpportunityApplication(plan, review(supported))).toEqual({ ...supported, recipientAction: plan.recipientEvidence.quote, senderCapability: plan.senderEvidence.quote });
  for (const change of [{ recipientAction: "S1" }, { senderCapability: "__proto__" }]) expect((await reviewOpportunityApplication(plan, review({ ...supported, ...change }))).status).toBe("missing");
  expect(await reviewOpportunityApplication(plan, review({ ...supported, recipientAction: "R1: the documented repair", senderCapability: "S1 — available replacement" }))).toMatchObject({ status: "supported", recipientAction: plan.recipientEvidence.quote });
  expect((await reviewOpportunityApplication(plan, review({ ...supported, recipientAction: "R1invented" }))).status).toBe("missing");
  const comparable = { ...plan, comparableResult: { source: "case", quote: "A textile mill cut shuttle downtime by 10 percent." } };
  expect(await reviewOpportunityApplication(comparable, review({ ...supported, comparableContext: "C1" }))).toMatchObject({ comparableContext: comparable.comparableResult.quote });
  expect(await reviewOpportunityApplication(comparable, review({ ...supported, comparableContext: "R1" }))).not.toHaveProperty("comparableContext");
  const missing = { status: "missing", question: "Who selects the replacement after the inspection?" };
  expect(await reviewOpportunityApplication(plan, review(missing))).toEqual(missing);
});

test("corroboration has separate selectable recipient IDs and cannot replace a missing citation", async () => {
  const support = { source: "process", quote: "We check shuttle dimensions during repairs." };
  const value = { status: "supported", recipientAction: "R2", senderCapability: "S1", application: "Compare sizes." };
  const ctx: PartnershipContext = { async generateObject(req) {
    expect(JSON.parse(String(req.messages[0]?.content))).toMatchObject({
      recipient: { R1: plan.recipientEvidence.quote, R2: support.quote }, supplementalIds: ["R2"],
    });
    return { object: req.validate(value) };
  } };
  expect(await reviewOpportunityApplication(plan, ctx, support)).toMatchObject({ recipientAction: support.quote });
  for (const source of ["", plan.recipientEvidence.source])
    expect((await reviewOpportunityApplication(plan, review(value), { ...support, source })).status).toBe("missing");
  expect((await reviewOpportunityApplication({ ...plan, recipientEvidence: { source: "case", quote: "" } }, ctx, support)).status).toBe("missing");
  expect((await reviewOpportunityApplication(plan, review({ ...value, senderCapability: "R2" }), support)).status).toBe("missing");
});

test("a published method can support an independent exercise without implying access to an event", async () => {
  const lesson = { source: "guide", quote: "We recommend measuring shuttle width before choosing a spare." };
  const proposal = { ...plan, recipientEvidence: lesson };
  const ctx: PartnershipContext = { async generateObject(req) {
    expect(req.systemPrompt).toContain("teaching or recommending the method");
    expect(req.systemPrompt).toContain("Reject any unsupported claim of ongoing delivery");
    expect(req.systemPrompt).toContain("A title, topic");
    expect(JSON.parse(String(req.messages[0]?.content)).recipient).toEqual({ R1: lesson.quote });
    return { object: req.validate({ status: "supported", recipientAction: "R1", senderCapability: "S1", application: "Try sizing one spare." }) };
  } };
  expect(await reviewOpportunityApplication(proposal, ctx)).toMatchObject({ recipientAction: lesson.quote });
  const missing = { status: "missing", question: "Who teaches the workshop?" };
  expect(await reviewOpportunityApplication({ ...proposal, idea: "Join an existing workshop." }, review(missing))).toEqual(missing);
});

test("an unrelated proposed setting cannot supply a missing passage", async () => {
  const ctx: PartnershipContext = { async generateObject(req) {
    expect(JSON.parse(req.messages[0]!.content)).not.toHaveProperty("startingProposal");
    expect(req.messages[0]!.content).not.toContain("invented event");
    return { object: req.validate({ status: "missing", question: "Which activity?" }) };
  }};
  const startingProposal = { idea: "invented event", recipientAction: "unverified", senderCapability: plan.senderEvidence.quote };
  expect((await reviewOpportunityApplication(plan,ctx,undefined,{startingProposal,withoutSender:"No spare"})).status).toBe("missing");
});

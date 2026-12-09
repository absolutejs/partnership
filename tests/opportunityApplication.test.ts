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

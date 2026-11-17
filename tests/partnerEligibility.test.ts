import { expect, test } from "bun:test";
import { partnerEligibilityDecision, type PartnerEligibilityAssessment } from "../src/partnerEligibility";
import { MatchFeedbackSchema, isPartnerRecommendation } from "../src/matchFeedback";

const input = { memberContext: "Local massage school referral partners", candidate: { name: "School" }, sources: [{ url: "https://school.example/program", quote: "Our Columbus massage therapy program prepares graduates for independent practice." }] };
const assessment: PartnerEligibilityAssessment = { identity: "supported", relationship: "complementary", partnerType: "supported", audience: "supported", geography: "supported", rationale: "Trains local independent practitioners", evidence: input.sources };
test("accepts evidenced local school and rejects every unsupported criterion", () => {
  expect(partnerEligibilityDecision(input, assessment).accepted).toBe(true);
  for (const field of ["identity", "partnerType", "audience", "geography"] as const) {
    for (const value of ["unknown", "contradicted"] as const) expect(partnerEligibilityDecision(input, { ...assessment, [field]: value }).accepted).toBe(false);
  }
});
test("a high-scoring integration story cannot override competitors or adjacency", () => {
  for (const relationship of ["competitor", "adjacent", "unknown"] as const) expect(partnerEligibilityDecision(input, { ...assessment, relationship }).accepted).toBe(false);
  expect(partnerEligibilityDecision({ ...input, candidate: { name: "Fresha", relationshipType: "competitor" } }, assessment).accepted).toBe(false);
});
test("invented quotes, wrong URLs and empty evidence cannot pass", () => {
  for (const evidence of [[], [{ url: input.sources[0]!.url, quote: "Invented school program" }], [{ url: "https://other.example", quote: input.sources[0]!.quote }]]) expect(partnerEligibilityDecision(input, { ...assessment, evidence }).accepted).toBe(false);
});
test("feedback requires a reason and meaningful bounded other text", () => {
  expect(MatchFeedbackSchema.safeParse({ reason: "competitor" }).success).toBe(true);
  for (const value of [{ reason: "other" }, { reason: "other", detail: "  " }, { reason: "other", detail: "x".repeat(1001) }, { reason: "invented" }]) expect(MatchFeedbackSchema.safeParse(value).success).toBe(false);
  expect(MatchFeedbackSchema.parse({ reason: "other", detail: " Wrong business " }).detail).toBe("Wrong business");
  expect(isPartnerRecommendation("competitor")).toBe(false);
  expect(isPartnerRecommendation(null)).toBe(true);
});

import { expect, test } from "bun:test";
import { partnerEligibilityDecision, quoteAppearsIn, type PartnerEligibilityAssessment } from "../src/partnerEligibility";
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
test("one unverifiable quote is dropped instead of rejecting a candidate with verbatim evidence", () => {
  const invented = { url: input.sources[0]!.url, quote: "Invented school program" };
  const decision = partnerEligibilityDecision(input, { ...assessment, evidence: [input.sources[0]!, invented] });
  expect(decision.accepted).toBe(true);
  expect(decision.assessment.evidence).toEqual([input.sources[0]!]);
});
test("feedback requires a reason and meaningful bounded other text", () => {
  expect(MatchFeedbackSchema.safeParse({ reason: "competitor" }).success).toBe(true);
  for (const value of [{ reason: "other" }, { reason: "other", detail: "  " }, { reason: "other", detail: "x".repeat(1001) }, { reason: "invented" }]) expect(MatchFeedbackSchema.safeParse(value).success).toBe(false);
  expect(MatchFeedbackSchema.parse({ reason: "other", detail: " Wrong business " }).detail).toBe("Wrong business");
  expect(isPartnerRecommendation("competitor")).toBe(false);
  expect(isPartnerRecommendation(null)).toBe(true);
});
test("a faithful quote of highlighted, typographic search text is cited", () => {
  const url = "https://contrarian.example/boardroom";
  const sources = [{ url, quote: "It\u2019s in <strong>plumbing, HVAC, and landscaping</strong>. We show you how to buy cash-flowing&nbsp;businesses\u2026" }];
  const evidence = [{ url, quote: "It's in plumbing, HVAC, and landscaping. We show you how to buy cash-flowing businesses..." }, { url, quote: "\u2026plumbing, HVAC, and landscaping\u2026" }];
  expect(partnerEligibilityDecision({ ...input, sources }, { ...assessment, evidence }).accepted).toBe(true);
  expect(quoteAppearsIn(sources[0]!.quote, "It's in plumbing, HVAC, and roofing")).toBe(false);
  expect(quoteAppearsIn(sources[0]!.quote, "...")).toBe(false);
});

test("a malformed evidence field fails closed instead of failing the assessment", async () => {
  const { assessPartnerEligibility } = await import("../src/partnerEligibility");
  const citation = input.sources[0];
  const run = (evidence: unknown) => assessPartnerEligibility(input, { generateObject: async (req) => ({ object: req.validate({ ...assessment, evidence }) }) });
  // Stringified array and a lone object are recovered; malformed items dropped.
  expect((await run(JSON.stringify([citation]))).accepted).toBe(true);
  expect((await run(citation)).accepted).toBe(true);
  expect((await run([citation, { url: 1 }, "x"])).assessment.evidence).toEqual([citation]);
  // Nothing usable: the assessment parses and is rejected for lack of evidence.
  for (const evidence of ["not json", undefined, null, 42, [{ quote: "" }]]) expect((await run(evidence)).accepted).toBe(false);
});

test("a faithful citation counts despite URL form, quotation marks or case", () => {
  const cited = (url: string, quote: string) => partnerEligibilityDecision(input, { ...assessment, evidence: [{ quote, url }] }).accepted;
  const [{ quote, url }] = input.sources;
  expect(cited(url.replace("https://", "http://www.") + "/", quote)).toBe(true);
  expect(cited(url, `"${quote}"`)).toBe(true);
  expect(cited(url, quote.toUpperCase())).toBe(true);
  // Still a span of a retrieved source: invented text or another page never counts.
  expect(cited(url, "Our Columbus massage therapy program guarantees jobs.")).toBe(false);
  expect(cited("https://school.example/other", quote)).toBe(false);
});

test("an adjacent organization passes only when the member listed partner types", () => {
  const adjacent = { ...assessment, relationship: "adjacent" as const };
  expect(partnerEligibilityDecision(input, adjacent).accepted).toBe(false);
  const asked = { ...input, requestedPartnerTypes: ["Coaches serving service businesses"] };
  expect(partnerEligibilityDecision(asked, adjacent).accepted).toBe(true);
  // Every other check still applies, and competitors never pass.
  expect(partnerEligibilityDecision(asked, { ...adjacent, partnerType: "unknown" }).accepted).toBe(false);
  expect(partnerEligibilityDecision(asked, { ...adjacent, evidence: [] }).accepted).toBe(false);
  expect(partnerEligibilityDecision(asked, { ...assessment, relationship: "competitor" }).accepted).toBe(false);
  expect(partnerEligibilityDecision({ ...asked, candidate: { ...asked.candidate, relationshipType: "competitor" } }, adjacent).accepted).toBe(false);
});

test("unknown geography fails only a member who stated a location requirement", () => {
  const unknownGeo = { ...assessment, geography: "unknown" as const };
  expect(partnerEligibilityDecision(input, { ...unknownGeo, memberGeographyStated: true }).accepted).toBe(false);
  expect(partnerEligibilityDecision(input, { ...unknownGeo, memberGeographyStated: false }).accepted).toBe(true);
  expect(partnerEligibilityDecision(input, { ...assessment, geography: "contradicted", memberGeographyStated: false }).accepted).toBe(false);
});

test("a missing or malformed geography-requirement answer counts as stated", async () => {
  const { assessPartnerEligibility } = await import("../src/partnerEligibility");
  const run = (extra: Record<string, unknown>) => assessPartnerEligibility(input, { generateObject: async (req) => ({ object: req.validate({ ...assessment, geography: "unknown", ...extra }) }) });
  const withoutField = { ...assessment, geography: "unknown" };
  expect((await assessPartnerEligibility(input, { generateObject: async (req) => ({ object: req.validate(withoutField) }) })).accepted).toBe(false);
  expect((await run({ memberGeographyStated: "no" })).accepted).toBe(false);
  expect((await run({ memberGeographyStated: false })).accepted).toBe(true);
});

test("a current sponsor brief displaces old categories and still requires verified fit", async () => {
  const { assessPartnerEligibility } = await import("../src/partnerEligibility");
  const brief = { ...input, memberContext: "Event organizer", currentRequest: "Coffee brands sponsoring culinary events", requestedPartnerTypes: ["venues"], candidate: { name: "Coffee" }, sources: [{url:"https://coffee.example/events",quote:"We sponsor local food festivals."}] };
  const supported = { ...assessment, relationship: "adjacent" as const, evidence: brief.sources };
  const result = await assessPartnerEligibility(brief, {
    generateObject: async request => {
      expect(JSON.parse(request.messages[0]!.content).requestedPartnerTypes).toEqual([brief.currentRequest]);
      expect(request.systemPrompt).toContain("potential buyer of exposure");
      return {object:request.validate(supported)};
    },
  });
  expect(result.accepted).toBe(true);
  expect(brief.requestedPartnerTypes).toEqual(["venues"]);
  for (const failure of [{relationship:"competitor" as const},{audience:"unknown" as const},{partnerType:"contradicted" as const},{evidence:[]}])
    expect(partnerEligibilityDecision(brief,{...supported,...failure}).accepted).toBe(false);
});

test("sponsor eligibility needs both a supported review and a real cited activity", async () => {
  const { assessPartnerEligibility } = await import("../src/partnerEligibility");
  const activity = {url:"https://coffee.example/partners",quote:"We sponsor public food festivals."};
  const terms = {url:"https://coffee.example/rules",quote:"Sponsorship requests must benefit a registered charity."};
  const request = {...input,sponsorReview:true,sources:[activity,terms]};
  for (const sponsorEligibility of [undefined,"unknown","contradicted"] as const)
    expect(partnerEligibilityDecision(request,{...assessment,evidence:[activity],sponsorEligibility}).accepted).toBe(false);
  const positive = {...assessment,sponsorEligibility:"supported" as const};
  expect(partnerEligibilityDecision({...input,sponsorReview:true},positive).accepted).toBe(false);
  expect(partnerEligibilityDecision(request,{...positive,evidence:[{...activity,quote:"We sponsor every event"}]}).accepted).toBe(false);
  expect(partnerEligibilityDecision({...request,sources:[activity]},{...positive,evidence:[activity]}).accepted).toBe(true);
  const result=await assessPartnerEligibility(request,{generateObject:async req=>{
    expect(req.schema.required).toContain("sponsorEligibility");
    expect(req.systemPrompt).toContain("charitable-beneficiary");
    return {object:req.validate({...assessment,evidence:[activity,terms],sponsorEligibility:"unknown"})};
  }});
  expect(result.accepted).toBe(false);
});

test("a later contact check allows documented event sampling, never an unsupported product promotion or closed application",async()=>{
  const { assessPartnerEligibility } = await import("../src/partnerEligibility");
  const activity = {url:"https://brand.example/events",quote:"We handed out free beverages at the food festival."};
  const request = {...input,candidate:{name:"Brand"},contactReviewFollows:true,currentRequest:"Beverage sponsors with a contact",sponsorReview:true,sources:[activity]};
  const verdict = {...assessment,evidence:[activity],sponsorEligibility:"supported" as const};
  const result = await assessPartnerEligibility(request,{generateObject:async req=>{
    expect(JSON.parse(req.messages[0]!.content).contactReviewFollows).toBe(true);
    expect(req.systemPrompt).toContain("independently find and validate");
    expect(req.systemPrompt).toContain("require evidence they are open");
    return {object:req.validate(verdict)};
  }});
  expect(result.accepted).toBe(true);
  expect(partnerEligibilityDecision(request,{...verdict,sponsorEligibility:"contradicted"}).accepted).toBe(false);
  const generic = {...activity,quote:"We gave away free beverages in store."};
  expect(partnerEligibilityDecision({...request,sources:[generic]},{...verdict,evidence:[generic]}).accepted).toBe(false);
});

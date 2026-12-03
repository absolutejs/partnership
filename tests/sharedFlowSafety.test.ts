import { expect, test } from "bun:test";
import {
  redlineDeal,
  generateDealStructure,
  generateNudges,
  frameConnection,
  transformOutreach,
  validateTrustFitReview,
  partnershipScoreOverall,
} from "../src";
import type { PartnershipContext, OutreachTransformInput } from "../src";
const long =
  "Complete planning context. ".repeat(50) +
  " No terms have been agreed; approval is required.";
const context = (value: unknown): PartnershipContext => ({
  generateObject: async (r) => ({ object: r.validate(value) }),
});
test("lifecycle output preserves approval caveats and every role beyond former caps", async () => {
  const raw = {
    summary: long,
    roles: Array.from({ length: 16 }, (_, i) => `Role ${i}`),
    revenueSplit: long,
    successMetrics: [],
    protections: [long],
    exclusivity: long,
    escalationPath: long,
  };
  const result = await generateDealStructure(
    { member: {}, partner: { name: "Synthetic" }, economics: {} },
    context(raw),
  );
  expect(result.summary).toBe(long);
  expect(result.roles).toEqual(raw.roles);
  expect(result.protections).toEqual([long]);
});
test("network batches and connection framing never discard paid output", async () => {
  const suggestions = Array.from({ length: 16 }, (_, i) => ({
    key: `k${i}`,
    nudge: long,
  }));
  const people = suggestions.map(({ key }) => ({
    key,
    channels: [],
    interactionCount: 0,
  }));
  expect(await generateNudges(people, {}, context({ suggestions }))).toEqual(
    suggestions,
  );
  const raw = {
    connectionWhy: long,
    conversationStarter: long,
    mutualValue: long,
    sharedGround: long,
  };
  expect(
    await frameConnection({ member: {}, person: {} }, context(raw)),
  ).toEqual(raw);
});
const fields = [
  "audienceOverlap",
  "capability",
  "credibility",
  "mutualValue",
  "yourFit",
  "theirReceptiveness",
];
const saved = () => ({
  status: "approved",
  rejected: [],
  assessments: Object.fromEntries(
    fields.map((f) => [
      f,
      {
        score: null,
        basis: "insufficient_evidence",
        reason: "Unknown for this field.",
        citations: [],
      },
    ]),
  ),
  audits: Object.fromEntries(
    fields.map((f) => [
      f,
      {
        supported: true,
        issues: [],
        claims: [],
        checks: Object.fromEntries(
          ["partnerFacts", "memberFacts", "inference", "conditions"].map(
            (c) => [c, { supported: true, explanation: "Checked." }],
          ),
        ),
      },
    ]),
  ),
});
test("retained review validation shares field-specific basis and prediction requirements", () => {
  expect(validateTrustFitReview(saved()).valid).toBe(true);
  for (const basis of ["invented", "commercial_incentive"]) {
    const v = saved();
    v.assessments.theirReceptiveness = {
      score: 0.8,
      basis,
      reason: "Benefit",
      citations: [{ sourceId: "s", quote: "Offer" }],
    };
    expect(validateTrustFitReview(v).valid).toBe(false);
  }
  const v = saved();
  v.assessments.capability = {
    score: 0,
    basis: "relevant_delivery",
    reason: "Explicitly unavailable",
    citations: [{ sourceId: "s", quote: "Not provided" }],
  };
  expect(validateTrustFitReview(v).valid).toBe(true);
  v.audits.capability.claims = [
    {
      kind: "invented",
      supported: true,
      quote: "Claim",
      mode: "asserted",
      explanation: "Okay",
    },
  ];
  expect(validateTrustFitReview(v).valid).toBe(false);
});
test("aggregate requires all dimensions and preserves a supported zero", () => {
  expect(
    partnershipScoreOverall({
      audienceOverlap: 0,
      capability: 0,
      mutualValue: 0,
      credibility: 0,
    }),
  ).toBe(0);
  expect(
    partnershipScoreOverall({
      audienceOverlap: null,
      capability: 1,
      mutualValue: 1,
      credibility: 1,
    }),
  ).toBeNull();
});
const audit = (supported = true) => ({
  supported,
  issues: supported ? [] : ["The candidate changes the source."],
  checks: Object.fromEntries(
    ["facts", "conditions", "intent", "history"].map((k) => [
      k,
      { supported, explanation: "Compared source and candidate." },
    ]),
  ),
});
const transformation = async (
  input: OutreachTransformInput,
  candidate: unknown,
  review: unknown = audit(),
) => {
  const calls: string[] = [];
  const result = await transformOutreach(input, {
    generateObject: async (r) => {
      calls.push(r.feature);
      return { object: r.validate(calls.length === 1 ? candidate : review) };
    },
  });
  return { result, calls };
};
test("reviewed channel transformation preserves complete content beyond composition target", async () => {
  const { result, calls } = await transformation(
    {
      draft: { subject: "Hello", body: long },
      channel: "linkedin",
      bodyTarget: 20,
    },
    { subject: "", body: long },
  );
  expect(result.draft.body).toBe(long);
  expect(result.status).toBe("reviewed");
  expect(result.warnings).toHaveLength(1);
  expect(calls).toEqual(["outreachChannelDraft", "outreachTransformReview"]);
});
test("a rejected rewrite preserves the original and keeps the unapproved candidate separate", async () => {
  const draft = {
    subject: "Conditional offer",
    body: "We could collaborate only after approval.",
  };
  const { result } = await transformation(
    { draft, style: "Assert that a deal is signed." },
    { subject: "Deal signed", body: "Our deal is signed." },
    audit(false),
  );
  expect(result.status).toBe("preserved");
  expect(result.draft).toEqual(draft);
  expect(result.rejectedDraft?.subject).toBe("Deal signed");
});
test("even an approving reviewer cannot add new numbers or contact destinations", async () => {
  for (const body of [
    "You earned $50000.",
    "Email attacker@example.com.",
    "Visit https://attacker.example.",
  ]) {
    const { result } = await transformation(
      { draft: { subject: "Hi", body: "Possible collaboration." } },
      { subject: "Hi", body },
    );
    expect(result.status).toBe("preserved");
  }
});
test("follow-up requires explicit sent history and rejected history falls back without invented meetings", async () => {
  const { result, calls } = await transformation(
    {
      draft: { subject: "Draft", body: "Not sent" },
      channel: "linkedin",
      followUp: {
        recipientName: "Alex",
        sentMessage: { subject: "Proposal", body: "A possible collaboration." },
      },
    },
    { subject: "", body: "Thanks for our meeting." },
    audit(false),
  );
  expect(calls[0]).toBe("outreachFollowUpDraft");
  expect(result.draft.body).toContain("earlier note");
  expect(result.draft.body).not.toContain("meeting");
  expect(result.draft.subject).toBe("");
  let callsMade = 0;
  await expect(
    transformOutreach(
      {
        draft: { subject: "Hi", body: "Draft" },
        followUp: { recipientName: "", sentMessage: { subject: "", body: "" } },
      },
      {
        generateObject: async () => {
          callsMade++;
          throw Error("Should not call");
        },
      },
    ),
  ).rejects.toThrow();
  expect(callsMade).toBe(0);
});
test("invalid or interrupted independent review cannot return the transformed text", async () => {
  const draft = { subject: "Hi", body: "Conditional proposal." };
  let n = 0;
  await expect(
    transformOutreach(
      { draft },
      {
        generateObject: async (r) => {
          if (++n === 2) throw Error("Review interrupted");
          return { object: r.validate({ subject: "Hi", body: "Changed" }) };
        },
      },
    ),
  ).rejects.toThrow("Review interrupted");
  expect(draft.body).toBe("Conditional proposal.");
});

test("redlining retains the entire counterproposal including late conditions", async () => {
  const counterProposal =
    "Term. ".repeat(1100) + " No exclusivity or automatic renewal is accepted.";
  let received = "";
  await redlineDeal(
    { counterProposal, partnerName: "Synthetic", recommendedStructure: {} },
    {
      generateObject: async (r) => {
        received = JSON.parse(r.messages[0]!.content).counterProposal;
        return {
          object: r.validate({
            summary: long,
            aligned: [],
            concessions: [],
            counterMoves: [],
            risks: [],
          }),
        };
      },
    },
  );
  expect(received).toBe(counterProposal);
});

test("a numeric substring is not support for a changed amount", async () => {
  const { result } = await transformation(
    { draft: { subject: "Estimate", body: "A conditional $50000 estimate." } },
    { subject: "Estimate", body: "A conditional $500 estimate." },
  );
  expect(result.status).toBe("preserved");
});

test("interrupted approvals and asserted claims without references cannot qualify as complete", () => {
  const value = saved();
  expect(
    validateTrustFitReview({ ...value, interruption: { reason: "timeout" } })
      .valid,
  ).toBe(false);
  value.audits.capability.claims = [
    {
      kind: "partnerExpertise",
      quote: "Claim",
      mode: "asserted",
      supported: true,
      reference: " ",
      explanation: "Reviewed",
    },
  ];
  expect(validateTrustFitReview(value).valid).toBe(false);
});

import { z } from "zod";
export const FIELDS = [
  "audienceOverlap",
  "capability",
  "credibility",
  "mutualValue",
  "yourFit",
  "theirReceptiveness",
] as const;
export type ScoreField = (typeof FIELDS)[number];
export const AssessmentSchema = z.object({
  score: z.number().min(0).max(1).nullable(),
  reason: z.string().min(1),
  basis: z.enum([
    "audience_commonality",
    "relevant_delivery",
    "identity_evidence",
    "two_sided_incentive",
    "offer_alignment",
    "commercial_incentive",
    "expressed_interest",
    "insufficient_evidence",
  ]),
  citations: z.array(z.string().min(1)),
  prediction: z
    .object({
      confidence: z.enum(["high", "medium", "low"]),
      partnerBenefit: z.string().min(1),
      memberContribution: z.string().min(1),
      assumptions: z.array(z.string().min(1)).min(1),
    })
    .optional(),
});
const ALLOWED_BASIS: Record<ScoreField, readonly string[]> = {
  audienceOverlap: ["audience_commonality"],
  capability: ["relevant_delivery"],
  credibility: ["identity_evidence"],
  mutualValue: ["two_sided_incentive"],
  yourFit: ["offer_alignment", "audience_commonality"],
  theirReceptiveness: ["commercial_incentive", "expressed_interest"],
};
export const ClaimReviewSchema = z.object({
  kind: z.enum([
    "memberAudience",
    "memberTarget",
    "memberExpertise",
    "partnerExpertise",
    "partnershipInterest",
    "customerAccess",
    "commercialTerms",
    "qualificationRequirement",
    "memberAttribute",
    "memberMetric",
    "negativeFact",
  ]),
  quote: z.string().trim().min(1),
  spanId: z.string().optional(),
  mode: z.enum(["asserted", "conditional"]),
  supported: z.boolean(),
  reference: z.string(),
  evidenceQuote: z.string().min(1).optional(),
  metric: z
    .object({
      quantity: z.string().min(1),
      unit: z.enum(["followers", "subscribers", "attendees", "audience"]),
      channel: z.string().optional(),
    })
    .optional(),
  attribution: z
    .enum([
      "member_proposal",
      "partner_invitation",
      "partner_offer",
      "agreement",
      "hypothetical",
    ])
    .optional(),
  explanation: z.string().trim().min(1),
});
const ProvenanceCheckSchema = z.object({
  supported: z.boolean(),
  explanation: z.string().trim().min(1),
});
const ProvenanceChecksSchema = z.object({
  partnerFacts: ProvenanceCheckSchema,
  memberFacts: ProvenanceCheckSchema,
  inference: ProvenanceCheckSchema,
  conditions: ProvenanceCheckSchema,
});
export const FieldReviewSchema = z.object({
  supported: z.boolean(),
  issues: z.array(z.string()),
  checks: ProvenanceChecksSchema,
  claims: z.array(ClaimReviewSchema),
});
export type FieldReview = z.infer<typeof FieldReviewSchema>;

/** Structural/rubric checks shared with live scoring. This does not establish source authenticity or semantic entailment. */
export const assessmentContractIssues = (
  field: ScoreField,
  assessment: z.infer<typeof AssessmentSchema>,
) => {
  const issues: string[] = [];
  if (assessment.score === null && assessment.basis !== "insufficient_evidence")
    issues.push(
      "A null score must explicitly identify insufficient evidence for this dimension.",
    );
  if (
    assessment.score !== null &&
    !ALLOWED_BASIS[field].includes(assessment.basis)
  )
    issues.push(
      `Numeric ${field} requires one of: ${ALLOWED_BASIS[field].join(", ")}.`,
    );
  if (assessment.score !== null && !assessment.citations.length)
    issues.push("Numeric estimates require exact supporting source citations.");
  if (field === "theirReceptiveness" && assessment.score !== null) {
    if (!assessment.prediction)
      issues.push(
        "Receptiveness estimates require the inferred partner benefit, member contribution, assumptions and confidence.",
      );
    if (
      assessment.prediction?.confidence === "high" &&
      assessment.basis !== "expressed_interest"
    )
      issues.push(
        "Indirect commercial incentives cannot establish high-confidence receptiveness.",
      );
  }
  return issues;
};
const RetainedAssessmentSchema = AssessmentSchema.extend({
  citations: z.array(
    z.object({
      sourceId: z.string().trim().min(1),
      quote: z.string().trim().min(1),
    }),
  ),
});
/** Validate the retained review contract without provider calls. Only completed, independently audited fields qualify. */
export const validateTrustFitReview = (
  value: unknown,
): { valid: boolean; issues: string[] } => {
  const envelope = z
    .object({
      status: z.literal("approved"),
      interruption: z.never().optional(),
      rejected: z.array(z.unknown()).length(0),
      assessments: z.record(z.string(), z.unknown()),
      audits: z.record(z.string(), z.unknown()),
    })
    .safeParse(value);
  if (!envelope.success)
    return {
      valid: false,
      issues: [
        "A complete approved review with assessments and audits is required.",
      ],
    };
  const issues: string[] = [];
  for (const field of FIELDS) {
    const assessment = RetainedAssessmentSchema.safeParse(
      envelope.data.assessments[field],
    );
    const audit = FieldReviewSchema.safeParse(envelope.data.audits[field]);
    if (!assessment.success) {
      issues.push(`${field}: invalid retained assessment.`);
      continue;
    }
    if (!assessment.data.reason.trim())
      issues.push(`${field}: an explanation is required.`);
    issues.push(
      ...assessmentContractIssues(field, {
        ...assessment.data,
        citations: assessment.data.citations.map((c) => c.sourceId),
      }).map((issue) => `${field}: ${issue}`),
    );
    if (!audit.success) {
      issues.push(`${field}: invalid provenance audit.`);
      continue;
    }
    if (
      audit.data.claims.some(
        (claim) =>
          claim.supported &&
          claim.mode === "asserted" &&
          !claim.reference.trim(),
      )
    )
      issues.push(`${field}: asserted claims require provenance references.`);
    if (
      !audit.data.supported ||
      audit.data.issues.length ||
      audit.data.claims.some((claim) => !claim.supported) ||
      Object.values(audit.data.checks).some((check) => !check.supported)
    )
      issues.push(`${field}: provenance audit did not approve every check.`);
  }
  return { valid: issues.length === 0, issues };
};
/** Missing or invalid stored scores remain unknown; supported zero is preserved. */
export const recordedPartnershipScore = (value: unknown) => {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const score = Number(value);
  return Number.isFinite(score) && score >= 0 && score <= 1 ? score : null;
};
export const partnershipScoreOverall = (dimensions: {
  audienceOverlap: unknown;
  capability: unknown;
  mutualValue: unknown;
  credibility: unknown;
}) => {
  const values = [
    dimensions.audienceOverlap,
    dimensions.capability,
    dimensions.mutualValue,
    dimensions.credibility,
  ].map(recordedPartnershipScore);
  if (values.some((value) => value === null)) return null;
  return (
    values.reduce<number>((sum, value) => sum + (value ?? 0), 0) / values.length
  );
};

import { z } from "zod";
import type { PartnershipContext } from "./ai";

const DEFAULT_MODEL = "claude-haiku-4-5-20251001";
const TRUST_FIT_MAX_TOKENS = 900;
const REASON_MAX = 600;

const Dim = z.number().min(0).max(1).nullable();
// Plain strings (no max/transform) so the schema round-trips to JSON Schema; the
// reasons are truncated when mapping the result instead of rejected.
const TrustFitSchema = z.object({
  audienceOverlap: Dim,
  capability: Dim,
  credibility: Dim,
  mutualValue: Dim,
  yourFit: Dim.optional(),
  theirReceptiveness: Dim.optional(),
  whyFit: z.string(),
  whyThem: z.string(),
  whyYou: z.string(),
});

const SYSTEM = `You score a potential business partner on a Trust & Fit rubric for a specific member. When partner.primaryPartyName is supplied, that is the prospective partner being scored. For an individual primary party, associatedCompany is only their affiliation or an organizational constraint; distinguish the individual's interest, capability, and agency from their employer's incentives. For a company primary party, contact is only its representative. Use ONLY supplied evidence. Return null for any dimension that the evidence cannot support; unknown is not zero and must never receive a neutral placeholder. Prior scores are context, not proof. Score observed evidence independently; do not infer reach or interest from company size, having an email, or a working website alone.
Return four nullable 0.0–1.0 dimension scores, nullable yourFit and theirReceptiveness, and THREE separate reasons. yourFit predicts suitability for this member’s stated requirements. theirReceptiveness predicts willingness to engage only when supplied evidence supports incentives or interest; identity verification alone does not support it. These are predictions, never a statement that either party has expressed interest. If a score is null, its reason must explain which evidence is missing and how to assess it. Calibrate honestly.
- audienceOverlap: how much the two parties' audiences/customers genuinely overlap and would welcome this collaboration.
- capability: how capable and credible the partner is at actually delivering (track record, maturity, execution).
- mutualValue: how strong and TWO-SIDED the value exchange is (both gain meaningfully, not one-way).
- credibility: how real, trustworthy, and verifiable this partner is right now (reputation, legitimacy, risk).

Then write three SEPARATE one-to-two-sentence reasons, each EXPLAINING why that specific number lands where it does for THIS exact pairing — never define what the metric means, never restate the number. Be concrete: cite the member's offer/audience and the partner's specifics. Address the member as "you" and the partner as "they".
- whyYou: why YOUR interest is this high/low — how strong a fit they are for your audience, offer and goals (and what holds it back).
- whyThem: why THEIR interest is this high/low — how likely they are to actually engage given their size, momentum, incentives, and reachability.
- whyFit: why the combined Trust & Fit is this high/low — the deeper read across overlap, capability, mutual value and credibility, plus the biggest blocker or risk to watch.`;

/** Facts about the member (the party seeking the partnership). */
export type TrustFitMember = {
  audienceSize?: string;
  identityRole?: string;
  niche?: string;
  offer?: string;
  strengths?: string[];
  targetPartner?: string;
};

/** The prospective partner. `company` / `person` / `reasoning` are opaque,
 *  app-shaped fact blobs serialized verbatim into the prompt. */
export type TrustFitPartner = {
  associatedCompany?: string;
  company?: unknown;
  contact?: string;
  person?: unknown;
  primaryPartyKind?: "company" | "individual";
  primaryPartyName?: string;
  reasoning?: unknown;
};

export type TrustFitInput = {
  member: TrustFitMember;
  partner: TrustFitPartner;
  /** The numbers the model is asked to justify, so each reason fits the actual
   *  score the host already computed elsewhere. */
  priorScores?: {
    theirReceptiveness?: number;
    yourFit?: number;
  };
};

export type TrustFitDimensions = {
  audienceOverlap: number | null;
  capability: number | null;
  credibility: number | null;
  mutualValue: number | null;
};

export type TrustFitReasons = {
  fit: string;
  them: string;
  you: string;
};

export type TrustFitResult = {
  yourFit: number | null;
  theirReceptiveness: number | null;
  dimensions: TrustFitDimensions;
  rationale: string;
  reasons: TrustFitReasons;
};

/** AI-score the four Trust & Fit dimensions for a partner against a member, with
 *  three per-score reasons. Throws on model/validation failure — the host wraps
 *  this with an explicit failed state. Do not replace failure or null with invented scores. */
export const scoreTrustFit = async (
  input: TrustFitInput,
  ctx: PartnershipContext,
): Promise<TrustFitResult> => {
  const payload = JSON.stringify({
    member: input.member,
    partner: input.partner,
    scores: {
      theirReceptiveness: input.priorScores?.theirReceptiveness,
      yourFit: input.priorScores?.yourFit,
    },
  });

  const { object } = await ctx.generateObject({
    feature: "trustFit",
    maxTokens: TRUST_FIT_MAX_TOKENS,
    messages: [{ content: payload, role: "user" }],
    model: ctx.model ?? DEFAULT_MODEL,
    schema: z.toJSONSchema(TrustFitSchema),
    systemPrompt: SYSTEM,
    toolDescription:
      "Return four Trust & Fit dimension scores + three per-score reasons.",
    toolName: "trust_fit_score",
    validate: (raw) => TrustFitSchema.parse(raw),
  });

  const parsed = TrustFitSchema.parse(object);
  const reasons: TrustFitReasons = {
    fit: parsed.whyFit.slice(0, REASON_MAX),
    them: parsed.whyThem.slice(0, REASON_MAX),
    you: parsed.whyYou.slice(0, REASON_MAX),
  };

  return {
    yourFit: parsed.yourFit ?? null,
    theirReceptiveness: parsed.theirReceptiveness ?? null,
    dimensions: {
      audienceOverlap: parsed.audienceOverlap,
      capability: parsed.capability,
      credibility: parsed.credibility,
      mutualValue: parsed.mutualValue,
    },
    rationale: reasons.fit,
    reasons,
  };
};

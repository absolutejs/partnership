import { z } from "zod";

export const MATCH_FEEDBACK_OPTIONS = [
  { value: "competitor", label: "They're a competitor" },
  { value: "wrong_partner_type", label: "Wrong kind of partner" },
  { value: "wrong_audience", label: "Wrong customers or audience" },
  { value: "wrong_location", label: "Wrong location" },
  { value: "no_clear_value", label: "No clear partnership value" },
  { value: "inaccurate", label: "The information is wrong" },
  { value: "other", label: "Other" },
] as const;

export const MatchFeedbackSchema = z.object({
  reason: z.enum(["competitor", "wrong_partner_type", "wrong_audience", "wrong_location", "no_clear_value", "inaccurate", "other"]),
  detail: z.string().trim().max(1000).optional(),
}).refine(value => value.reason !== "other" || Boolean(value.detail), {
  message: "Tell us what did not fit.", path: ["detail"],
});
export type MatchFeedback = z.infer<typeof MatchFeedbackSchema>;

/** Unknown legacy classifications remain visible; a known competitor never is a partner recommendation. */
export const isPartnerRecommendation = (relationshipType?: string | null) =>
  relationshipType !== "competitor";

export type MatchDecisionBin = {
  decision: "interested" | "passed";
  reason?: string | null;
  count: number;
};

/** Aggregate current decisions; never treat absent feedback as a rejection reason. */
export const summarizeMatchQuality = (bins: readonly MatchDecisionBin[]) => {
  let saved = 0;
  let passed = 0;
  let skipped = 0;
  let missing = 0;
  const counts = new Map<string, number>();
  for (const bin of bins) {
    if (!Number.isSafeInteger(bin.count) || bin.count < 0) throw new RangeError("Decision counts must be nonnegative safe integers");
    if (bin.decision === "interested") {
      saved += bin.count;
      continue;
    }
    passed += bin.count;
    if (bin.reason === "skipped") skipped += bin.count;
    else if (MATCH_FEEDBACK_OPTIONS.some(option => option.value === bin.reason)) {
      counts.set(bin.reason!, (counts.get(bin.reason!) ?? 0) + bin.count);
    } else missing += bin.count;
  }
  const decisions = saved + passed;
  const withFeedback = passed - skipped - missing;
  const percent = (numerator: number, denominator: number) => denominator ? Math.round(numerator / denominator * 1000) / 10 : null;
  return {
    decisions, saved, passed, skipped, missing, withFeedback,
    saveRate: percent(saved, decisions), passRate: percent(passed, decisions),
    feedbackCoverage: percent(withFeedback, passed),
    reasons: MATCH_FEEDBACK_OPTIONS.map(option => ({
      ...option, count: counts.get(option.value) ?? 0,
      percentOfFeedback: percent(counts.get(option.value) ?? 0, withFeedback),
    })).sort((left, right) => right.count - left.count),
  };
};

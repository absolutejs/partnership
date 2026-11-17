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

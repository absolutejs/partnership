import { expect, test } from "bun:test";
import { summarizeMatchQuality } from "../src/matchFeedback";

test("empty decisions have no measured rates", () => {
  expect(summarizeMatchQuality([])).toMatchObject({ decisions: 0, passRate: null, saveRate: null, feedbackCoverage: null });
});
test("coverage and reason percentages use distinct denominators", () => {
  const summary = summarizeMatchQuality([
    { decision: "interested", reason: "competitor", count: 4 },
    { decision: "passed", reason: "competitor", count: 2 },
    { decision: "passed", reason: "other", count: 1 },
    { decision: "passed", reason: "skipped", count: 1 },
    { decision: "passed", count: 1 },
    { decision: "passed", reason: "unknown_future_reason", count: 1 },
  ]);
  expect(summary).toMatchObject({ decisions: 10, passed: 6, saved: 4, passRate: 60, saveRate: 40, withFeedback: 3, skipped: 1, missing: 2, feedbackCoverage: 50 });
  expect(summary.reasons[0]).toMatchObject({ value: "competitor", count: 2, percentOfFeedback: 66.7 });
});
test("invalid counts cannot corrupt reported quality", () => {
  for (const count of [-1, 1.5, NaN, Infinity]) expect(() => summarizeMatchQuality([{ decision: "passed", count }])).toThrow(RangeError);
});

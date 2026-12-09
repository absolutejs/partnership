import { expect, test } from "bun:test";
import { recipientTerminologyIssues } from "../src";

const terms = [{ term: "MAPE", explanation: "mean absolute percentage error" }];
const issues = (text: string, establishedTerms?: string[]) => recipientTerminologyIssues(text, { terms, establishedTerms });

test("reader-facing metric names are explained or replaced at first use", () => {
  expect(issues("Compare MAPE before and after.")).toHaveLength(1);
  expect(issues("Compare forecast error before and after.")).toEqual([]);
  expect(issues("Compare the mean absolute percentage error (MAPE) in both periods. Then record MAPE.")).toEqual([]);
  expect(issues("Compare MAPE (Mean Absolute Percentage Error) in both periods.")).toEqual([]);
  expect(issues("Compare MAPE today. Next week record mean absolute percentage error (MAPE).")).toHaveLength(1);
  expect(issues("Compare MAPE before and after.", ["MAPE"])).toEqual([]);
  expect(issues("Compare planned versus actual sales in the CRM.")).toEqual([]);
});

test("terminology respects exact tokens, case, and punctuation in host terms", () => {
  expect(issues("Compare MAPES or SMAPE.")).toEqual([]);
  const vocabulary = { terms: [{term: "CAT", explanation: "computerized adaptive testing"}, {term: "C++", explanation: "a compiled programming language"}] };
  expect(recipientTerminologyIssues("The cat slept.", vocabulary)).toEqual([]);
  expect(recipientTerminologyIssues("Test with C++.", vocabulary)).toHaveLength(1);
  expect(recipientTerminologyIssues("Use C++ (a compiled programming language).", vocabulary)).toEqual([]);
});

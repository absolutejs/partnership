import { expect, test } from "bun:test";
import { unsupportedParticipationExclusion as check } from "../src/participationExclusion";

test("a coordinated role exclusion has an exact removable suffix", () => {
  const line = "If agreed, Studio supplies a baseline and takes no part in evaluation.";
  const issue = check(line, ["Studio supplies a baseline.", "Studio takes no part in recruitment."]);
  expect(issue).toEqual({phrase:"takes no part in evaluation",removableSuffix:" and takes no part in evaluation"});
  expect(line.replace(issue!.removableSuffix!, "")).toBe("If agreed, Studio supplies a baseline.");
  expect(check(line, ["Studio has no role in evaluation."])).toBeUndefined();
  expect(check(line.replace("Studio", "Studio West"), ["Studio takes no part in evaluation."])).toBeDefined();
  expect(check(line, ["Vendor takes no part in evaluation."])).toBeDefined();
});

test("do not offer automatic removal of independent, qualified or compound actions", () => {
  for (const text of ["Studio takes no part in evaluation.", "Studio shares a plan and has no role in evaluation unless invited.", "Studio shares a plan and does not participate in evaluation or setup.", "Studio shares a plan and takes no part in scoring, but attends."]) {
    const issue = check(text, []);
    expect(issue).toBeDefined();
    expect(issue?.removableSuffix).toBeUndefined();
  }
  for (const text of ["If no one replies, pause.", "Compare the estimates without sending records.", "Studio could supply a baseline."])
    expect(check(text, [])).toBeUndefined();
});

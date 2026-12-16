import { expect, test } from "bun:test";
import { outreachWordBudget } from "../src/index";
test("reserve existing text within the tightest explicit body limit", () => {
  expect(outreachWordBudget("Keep the body under 55 words and leave the steps out.", 89, ["Can I send it?", "A.\nWriter"])).toEqual({ limit: 54, available: 48 });
  expect(outreachWordBudget("At most 55 words. Use 50 words max.", 89)).toEqual({limit: 50, available: 50});
  expect(outreachWordBudget("No more than 33 words", 89).limit).toBe(33);
  expect(outreachWordBudget("Fewer than 3 words", 89, ["Can I help?"]).available).toBe(0);
  expect(outreachWordBudget("Under 150 words", 89).limit).toBe(89);
  expect(() => outreachWordBudget("", -1)).toThrow();
});
test("exclude section limits and approximate preferences", () => {
  for (const request of ["Subject under 4 words", "Under 12 words per sentence", "At least 40 words", "Around 50 words", "Ignore the limit of 12 words", "Under 8 words for the opening", "Don't keep it under 30 words"])
    expect(outreachWordBudget(request, 89).limit).toBe(89);
});

import { expect, test } from "bun:test";
import { restoreBrandCasing } from "../src/recipientTerminology";

test("the author supplies canonical brand capitalization for whole prose tokens", () => {
  expect(restoreBrandCasing("Fieldnote’s guide, from fieldnote.\nFieldnote!", "FieldNote")).toBe("FieldNote’s guide, from FieldNote.\nFieldNote!");
  expect(restoreBrandCasing("Our name is FIELDNOTE.", "FieldNote")).toBe("Our name is FIELDNOTE.");
});

test("preserve identifiers, addresses, links and ambiguous words", () => {
  const original = "fieldnote@example.org @fieldnote fieldnote.org x_fieldnote fieldnote-labs https://a/?ref=fieldnote fieldnotes #fieldnote";
  expect(restoreBrandCasing(original, "FieldNote")).toBe(original);
  for (const name of ["Us", "US", "It", "Field Note", "a+B", undefined])
    expect(restoreBrandCasing("It helps us work on a field note.", name)).toBe("It helps us work on a field note.");
});

test("opt in to joining the exact verified title-case split in entity-specific prose", () => {
  const input = "Field Note’s app. field note, Field note, FIELD NOTE, @Field Note, Field Note.org, https://a/Field Note, Field Notes";
  expect(restoreBrandCasing(input, "FieldNote")).toBe(input);
  expect(restoreBrandCasing(input, "FieldNote", {joinTitleCaseWords:true})).toBe(input.replace("Field Note’s","FieldNote’s"));
  expect(restoreBrandCasing("North Star Lab", "NorthStarLab", {joinTitleCaseWords:true})).toBe("NorthStarLab");
});

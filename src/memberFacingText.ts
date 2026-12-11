// Text the member reads directly (score reasons, rationales) must speak to them
// and must not leak the host's internal structure. Prompts ask for this; this
// check makes it enforceable. Each issue names the defect and the fix, so it can
// be passed back to the generator as a required correction.

const URL_OR_EMAIL = /\b(?:https?:\/\/|www\.)\S+|\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+/giu;
const THIRD_PERSON_MEMBER = /\bthe member(?:'s|’s|s)?\b/iu;
// snake_case identifiers such as collab_notes or target_brand. URLs and email
// addresses are removed first so their underscores never count.
const FIELD_KEY = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/u;
const HTML_TAG = /<\/?[a-z][a-z0-9]*(?:\s[^<>]*)?>/iu;
const HTML_ENTITY = /&(?:amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-f]+);/iu;

export const memberFacingTextIssues = (text: string) => {
  const issues: string[] = [];
  if (THIRD_PERSON_MEMBER.test(text))
    issues.push('Refers to "the member"; address the member as "you" and "your".');
  const fieldKey = text.replace(URL_OR_EMAIL, " ").match(FIELD_KEY)?.[0];
  if (fieldKey)
    issues.push(`Names the internal field "${fieldKey}"; describe in plain words what the member said instead.`);
  if (HTML_TAG.test(text) || HTML_ENTITY.test(text))
    issues.push("Contains HTML markup or entities; write plain text.");

  return issues;
};

import { expect, test } from "bun:test";
import { reviewResearchAnalysis } from "../src/researchReview";
import type { StructuredResearch } from "../src/researchEvidence";
const research: StructuredResearch = {
  status: "grounded",
  text: "Acme builds software.",
  sources: [
    {
      id: "s",
      url: "https://acme.com",
      title: "Acme",
      retrievedAt: "2026-09-24",
      excerpts: ["Acme builds partner software."],
    },
  ],
  findings: [],
  limitations: [],
  generatedAt: "2026-09-24",
};
test("field bindings reject invented quotations and leave unsupported facts unresolved", async () => {
  const result = await reviewResearchAnalysis(
    {
      summary: "Acme builds partner software.",
      trackRecord: ["Acme raised $20M."],
      affiliations: [
        { name: "Parent", domains: ["parent.com"], relationship: "owned by" },
      ],
    },
    research,
    {},
    {
      generateObject: async (request) => ({
        object: request.validate({
          fields: [
            {
              path: "summary",
              verdict: "supported",
              sourceId: "s",
              quote: "Acme builds partner software.",
              reason: "Explicit source statement",
            },
            {
              path: "trackRecord.0",
              verdict: "supported",
              sourceId: "s",
              quote: "Acme raised $20M.",
              reason: "Invented quote",
            },
          ],
        }),
      }),
    },
  );
  expect(result.summary).toBe("Acme builds partner software.");
  expect(result.trackRecord).toEqual([
    "Not established by the available evidence.",
  ]);
  expect(result.affiliations).toEqual([]);
  expect(result.analysisStatus).toBe("partial");
  expect(result.fieldEvidence?.[0]?.sourceId).toBe("s");
});
test("knowledge-only input is explicitly unverified and has no fresh research timestamp", async () => {
  const result = await reviewResearchAnalysis(
    { summary: "Legacy analysis" },
    null,
    {},
    {
      generateObject: async () => {
        throw Error("must not review without evidence");
      },
    },
  );
  expect(result.analysisStatus).toBe("unverified");
  expect(result.researchedAt).toBe("");
  expect(result.fieldEvidence?.[0]?.verdict).toBe("unresolved");
});

test("repairs missing source bindings and supplied history without losing original diagnostics", async () => {
  let calls = 0;
  const result = await reviewResearchAnalysis(
    {
      summary: "Acme builds partner software.",
      history: "Two prior interactions are recorded.",
    },
    research,
    { history: "Two prior interactions are recorded." },
    {
      generateObject: async (request) => {
        calls++;
        const output =
          calls === 1
            ? {
                fields: [
                  {
                    path: "summary",
                    verdict: "supported",
                    reason: "Source s supports this, but binding was omitted",
                  },
                  {
                    path: "history",
                    verdict: "unresolved",
                    reason: "Not on a public website",
                  },
                ],
              }
            : calls === 2
              ? {
                  fields: [
                    {
                      path: "summary",
                      statements: ["Acme builds partner software."],
                    },
                    {
                      path: "history",
                      statements: ["Two prior interactions are recorded."],
                    },
                  ],
                }
              : {
                  fields: [
                    {
                      path: "0:0",
                      verdict: "supported",
                      sourceId: "s",
                      quote: "Acme builds partner software.",
                      reason: "Exact support",
                    },
                    {
                      path: "1:0",
                      verdict: "supplied",
                      quote: "Two prior interactions are recorded.",
                      reason: "Internal history supplied by caller",
                    },
                  ],
                };
        return { object: request.validate(output) };
      },
    },
  );
  expect(calls).toBe(3);
  expect(result.summary).toBe("Acme builds partner software.");
  expect(result.history).toBe("Two prior interactions are recorded.");
  expect(result.fieldEvidence?.[0]).toMatchObject({
    originalClaim: "Acme builds partner software.",
    reviewVerdict: "supported",
    bindingFailure: "source_missing_or_unknown",
    repairStatus: "repaired",
  });
  expect(result.fieldEvidence?.[1]?.parts?.[0]?.verdict).toBe("supplied");
});

test("independent audit removes competitive assertions disguised as proposals and retains a demo ask", async () => {
  let calls = 0;
  const original = "Propose a demo because no competitor offers this.";
  const result = await reviewResearchAnalysis(
    { ask: original },
    research,
    {},
    {
      generateObject: async (request) => {
        calls++;
        return {
          object: request.validate(
            calls === 1
              ? {
                  fields: [
                    {
                      path: "ask",
                      verdict: "proposed",
                      proposalOnly: true,
                      reason: "Initially misclassified",
                    },
                  ],
                }
              : calls === 2
                ? {
                    fields: [
                      {
                        path: "ask",
                        statements: [
                          "Propose a demo.",
                          "No competitor offers this.",
                        ],
                      },
                    ],
                  }
                : {
                    fields: [
                      {
                        path: "0:0",
                        verdict: "proposed",
                        proposalOnly: true,
                        reason: "Future suggested action, not an agreed demo",
                      },
                      {
                        path: "0:1",
                        verdict: "unresolved",
                        proposalOnly: false,
                        reason: "No evidence for competitive uniqueness",
                      },
                    ],
                  },
          ),
        };
      },
    },
  );
  expect(calls).toBe(3);
  expect(result.ask).toBe("Propose a demo.");
  expect(result.analysisStatus).toBe("partial");
  expect(result.fieldEvidence?.[0]).toMatchObject({
    originalClaim: original,
    repairStatus: "partial",
  });
  expect(result.fieldEvidence?.[0]?.parts?.[1]?.verdict).toBe("unresolved");
});

test("repair model cannot authorize invented quotes, ambiguous reviews or factual proposals", async () => {
  let calls = 0;
  const result = await reviewResearchAnalysis(
    { ask: "Suggest a demo because it guarantees sales." },
    research,
    {},
    {
      generateObject: async (request) => {
        calls++;
        return {
          object: request.validate(
            calls === 1
              ? { fields: [] }
              : calls === 2
                ? {
                    fields: [
                      {
                        path: "ask",
                        statements: [
                          "Guaranteed sales.",
                          "We are unique.",
                          "Try a demo.",
                        ],
                      },
                    ],
                  }
                : {
                    fields: [
                      {
                        path: "0:0",
                        verdict: "supported",
                        sourceId: "s",
                        quote: "Guaranteed sales.",
                        reason: "Invented binding",
                      },
                      {
                        path: "0:1",
                        verdict: "proposed",
                        proposalOnly: false,
                        reason: "Embedded factual assertion",
                      },
                      {
                        path: "0:2",
                        verdict: "proposed",
                        proposalOnly: true,
                        reason: "Ambiguous duplicate",
                      },
                      {
                        path: "0:2",
                        verdict: "proposed",
                        proposalOnly: true,
                        reason: "Ambiguous duplicate",
                      },
                    ],
                  },
          ),
        };
      },
    },
  );
  expect(calls).toBe(3);
  expect(result.ask).toBe("Not established by the available evidence.");
  expect(result.fieldEvidence?.[0]?.repairStatus).toBe("rejected");
  expect(
    result.fieldEvidence?.[0]?.parts?.map((part) => part.bindingFailure),
  ).toEqual([
    "source_quote_mismatch",
    "proposal_requires_independent_audit",
    "review_missing_or_ambiguous",
  ]);
});

test("repair failure preserves verified fields and cannot modify unrelated paths", async () => {
  let calls = 0;
  const result = await reviewResearchAnalysis(
    { summary: "Acme builds partner software.", ask: "Propose a demo." },
    research,
    {},
    {
      generateObject: async (request) => {
        calls++;
        if (calls > 1) throw Error("provider or budget failure");
        return {
          object: request.validate({
            fields: [
              {
                path: "summary",
                verdict: "supported",
                sourceId: "s",
                quote: "Acme builds partner software.",
                reason: "Supported",
              },
              { path: "ask", verdict: "proposed", reason: "Requires audit" },
            ],
          }),
        };
      },
    },
  );
  expect(calls).toBe(2);
  expect(result.summary).toBe("Acme builds partner software.");
  expect(result.ask).toBe("Not established by the available evidence.");
  expect(result.fieldEvidence?.[1]?.repairStatus).toBe("failed");
});

test("repair cannot edit verified fields through injected paths or retain partly verified corporate aliases", async () => {
  let calls = 0;
  const result = await reviewResearchAnalysis(
    {
      summary: "Acme builds partner software.",
      affiliations: [{ name: "Acme parent" }],
    },
    research,
    {},
    {
      generateObject: async (request) => {
        calls++;
        return {
          object: request.validate(
            calls === 1
              ? {
                  fields: [
                    {
                      path: "summary",
                      verdict: "supported",
                      sourceId: "s",
                      quote: "Acme builds partner software.",
                      reason: "Bound",
                    },
                  ],
                }
              : calls === 2
                ? {
                    fields: [
                      { path: "summary", statements: ["Injected replacement"] },
                      { path: "__proto__.polluted", statements: ["yes"] },
                      {
                        path: "affiliations.0.name",
                        statements: [
                          "Acme builds partner software.",
                          "It owns us.",
                        ],
                      },
                    ],
                  }
                : {
                    fields: [
                      {
                        path: "0:0",
                        verdict: "supported",
                        sourceId: "s",
                        quote: "Acme builds partner software.",
                        reason: "Bound",
                      },
                      {
                        path: "0:1",
                        verdict: "unresolved",
                        reason: "Ownership unsupported",
                      },
                    ],
                  },
          ),
        };
      },
    },
  );
  expect(result.summary).toBe("Acme builds partner software.");
  expect(result.affiliations).toEqual([]);
  expect(Object.hasOwn(Object.prototype, "polluted")).toBe(false);
  expect(result.fieldEvidence?.[1]?.parts).toHaveLength(2);
});

test("short exact supplied names are valid evidence; empty quotes are not", async () => {
  let calls = 0;
  const result = await reviewResearchAnalysis(
    { name: "Kirah" },
    research,
    { name: "Kirah" },
    {
      generateObject: async (request) => {
        calls++;
        return {
          object: request.validate({
            fields: [
              {
                path: "name",
                verdict: "supplied",
                quote: "Kirah",
                reason: "Exact member-supplied name",
              },
            ],
          }),
        };
      },
    },
  );
  expect(result.name).toBe("Kirah");
  expect(result.fieldEvidence?.[0]?.verdict).toBe("supplied");
  expect(calls).toBe(1);
});

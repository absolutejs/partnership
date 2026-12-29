// Package-owned offline checks. Only static call metadata is inspected.
const targets = [
  { from: "@absolutejs/partnership", name: "createCandidateLedger" },
];
function inspect(input, { absent, unknown }) {
  function partnership(r) {
    const now = r.call.argumentCallback?.(2);
    if (now === unknown) r.pending.add("ledger clock");
    else if (now !== true && now !== absent)
      r.errors.add("Supply a ledger clock function");
    for (const key of [
      "identityRulesVersion",
      "fitRulesVersion",
      "staleBudget",
    ])
      validate(
        r,
        arg(r, 1, key),
        "nonnegative integer policy." + key,
        numberIn(0),
      );
  }
  function validate(r, v, label, valid) {
    if (v === unknown) r.pending.add(label);
    else if (!valid(v)) r.errors.add("Provide " + label);
  }
  function arg(r, index, key) {
    return r.call.argumentLiteral
      ? r.call.argumentLiteral(index, key)
      : unknown;
  }
  function numberIn(min, max = Number.MAX_SAFE_INTEGER, integer = true) {
    return (v) =>
      typeof v === "number" &&
      Number.isFinite(v) &&
      (!integer || Number.isSafeInteger(v)) &&
      v >= min &&
      v <= max;
  }
  partnership(input);
}
export default {
  contract: 1,
  check(context) {
    if (!context.reviewSource)
      return [
        {
          id: "source",
          label: "partnership diagnostics",
          status: "skip",
          detail: "Use Doctor 0.147.0 or later for package source checks.",
        },
      ];
    return context.reviewSource(targets, inspect);
  },
};

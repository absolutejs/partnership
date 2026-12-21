# @absolutejs/partnership

In-house **partnership & relationship intelligence** for AbsoluteJS apps — AI
reasoning over the partnership lifecycle, so you don't pay a deal-copilot SaaS
per seat for the parts you can run yourself.

Each primitive is a **pure function of typed input + an injected AI call**. The
package owns the prompt, the JSON Schema, the tool contract, and the result
mapping. Your app supplies the generation call — and with it the provider,
billing/metering, timeouts, and any fallback. The package never imports a
provider and never touches your ledger.

## Install

```sh
bun add @absolutejs/partnership
```

## Wiring (one-time)

Bridge the package's `generateObject` to whatever you already use for structured
generation. If you use `@absolutejs/ai` (directly or behind a metering wrapper),
it's one line — the request shape is the subset of `generateObjectAI`'s options
the package controls, minus `provider` and your metering fields:

```ts
import type { GenerateObject } from "@absolutejs/partnership";
import { meteredGenerateObjectAI } from "./usage/meteredAI";
import { aiProvider } from "./integrations/aiProvider";

export const partnershipCtx = (userSub?: string | null) => ({
  generateObject: ((req) =>
    meteredGenerateObjectAI({
      ...req,
      provider: aiProvider,
      userSub,
    })) as GenerateObject,
});
```

The package passes its own `feature` tag through (`"trustFit"`, `"classifyMatch"`,
`"personConnection"`, `"verification"`), so your usage ledger keeps its existing
per-feature breakdown.

## Primitives (Wave 1A)

| Function                           | Returns                                                                                                  |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `scoreTrustFit(input, ctx)`        | four 0–1 dimensions (audience overlap, capability, mutual value, credibility) + three per-score reasons  |
| `classifyRelationship(input, ctx)` | relationship type, official name + domain, receptiveness, competitor out-serve play                      |
| `frameConnection(input, ctx)`      | why-connect / shared-ground / mutual-value / conversation-starter for a specific person                  |
| `verifyPartner(input, ctx)`        | structured Verification Dossier (credibility, track record, audience overlap, economics, open questions) |

```ts
import { scoreTrustFit } from "@absolutejs/partnership";

const { dimensions, reasons } = await scoreTrustFit(
  {
    member: { niche: "devtools", offer: "hosted CI", audienceSize: "10k" },
    partner: { company: companyData, person: personData, reasoning },
    priorScores: { theirReceptiveness: 0.4, yourFit: 0.9 },
  },
  partnershipCtx(userSub),
);
```

### Web-grounded primitives

`verifyPartner` optionally takes an injected `research` call (e.g. your
`@absolutejs/discover` web-research) on the context. Omit it and synthesis falls
back to knowledge-only:

```ts
await verifyPartner(input, {
  ...partnershipCtx(userSub),
  research: (system, user) => webResearch(system, user),
});
```

## Fallbacks

Primitives **throw** on a model or validation failure. Heuristic fallbacks (e.g.
deriving rough Trust & Fit dimensions from a match's existing signals) are
app-specific, so they stay in your wrapper — catch and degrade however your UI
needs.

## License

BSL 1.1 → Apache 2.0 on the Change Date (see `LICENSE`). You may build and ship
your own apps and SaaS on top of it; you may not offer it as a competing hosted
partnership-intelligence / deal-copilot service.

## Research evidence (0.1)

`ResearchFn` accepts structured research alongside legacy `string | null`. Verification, competitor analysis and meeting preparation retain `researchStatus`, sources, findings and limitations. `researchedAt` is empty when source-bound research was unavailable; `generatedAt` is always generation time. Existing string research remains explicitly unverified.

Structured research invokes a separate `researchEvidenceReview` generation through the host's `generateObject`, which must be budgeted and metered like the initial synthesis. `fieldEvidence` binds reviewed output paths to exact source excerpts, supplied input, proposed assessments or unresolved facts. Unsupported factual text becomes unresolved, and corporate affiliations are removed unless every textual field is source-supported. `analysisStatus` describes that review; numeric scores remain interpretations, not verified facts. A model's entailment judgment still requires human review for consequential decisions.

### Partner Revenue Pipeline

`calculatePartnerRevenuePipeline` (also in the browser-safe `@absolutejs/partnership/revenue` entry) computes company revenue divided by annual recurring pricing as **customer equivalents**, then multiplies by the client's annual pricing as a **theoretical annual revenue opportunity**. This assumes 100% conversion and is not a customer count or revenue forecast. Results retain evidence, assumptions, limitations, and low scenario confidence.

Supply `partnerAnnualRevenue`, `partnerPricing`, and `clientPricing` as `RevenueAmount` objects (or `null`). Each amount includes `amount`, ISO currency, `period` (`month` or `year`), billing `unit` (`company`, `customer`, or `seat`), and evidence (`basis`, `sourceTitle`, exact `quote`, ISO `observedAt`, confidence, and source URL for documented claims). Pricing units and currencies must align. Seat prices cannot be used as customer prices. Usage-based businesses require a sourced or client-reported yearly customer value with `pricingModel: "annual_customer_value"`; do not multiply a per-call price by twelve.

`researchPartnerRevenuePipeline(input, researchContext)` uses the host's injected, metered research and structured-generation calls. Wire Brave-backed research through the existing `ResearchContext.research` contract. Only structured, retained source quotes with matching numeric amounts can populate research inputs. Unknown revenue, incomparable business scope, missing prices and unsupported evidence remain unavailable. Research cannot guarantee a public revenue disclosure exists. No foreign-exchange conversion is implicit.

When `clientPricing` is missing, supply `clientName` and optionally `clientWebsite` to research the client's public recurring pricing alongside partner revenue and pricing (three query intents). Explicit client pricing always wins and skips the extra query. Usage-based prices remain unknown unless there is an explicit source-supported annual customer value.

### Source-backed asset construction (0.3)

`draftPartnershipAsset` and `editPartnershipAsset` return `evidenceDocument`
with the title and Markdown. Persist it with the immutable input sources.
Source blocks select whole records by content-addressed ID. The server renders their exact text and provenance. Announcement statement blocks instead contain model-authored prose linked to those original records; citation integrity is not proof that the prose is true.
`validateAssetEvidenceDocument(sources, markdown, evidenceDocument)` rejects
changed sources, citations, plans or output. Call it before publication/export.
Existing prose is editing context, never new evidence.

Source quotations are **reported information, not verified truth**. Intake
summaries can themselves contain AI errors. Hosts must distinguish primary
records from summaries and retain their source snapshots. Sources are escaped
as inert text; their content cannot choose its own provenance classification.

Proposal and question blocks remain model-authored, visibly labeled, and must
pass a host-side review rejecting any factual assertion or presupposition.
Construction alone cannot establish semantic truth or appropriate proposals.
`calculateAssetScenario` computes a labeled scenario from complete numeric
source fields, matching annual periods/currencies, and explicit assumptions;
it rejects invented amounts and never represents potential revenue as guaranteed.

### Evidence eligibility

A stored AI analysis is not primary evidence. Match sources are context-only by default. Hosts may set `evidenceSelection` to exact JSON-pointer fields and optional decoded-text `start`/`end` spans. Use it to select original user turns, supplied documents, or independently retained evidence; never grant eligibility to generated reasoning simply because it is stored. An empty selection produces no factual records. Selection metadata is included in the construction digest, and validation rejects old documents that used excluded records. Offsets still address the original immutable decoded source value. This establishes provenance, not the truth of a source or completeness of a model's selection.

### Reader-facing source-backed documents

Use `presentAssetEvidenceDocument(sources, storedMarkdown, evidenceDocument)` for exported documents and their previews. It validates the stored construction first, then produces clean Markdown with numbered sources, reader-facing source labels/excerpts, and separate `missingInputs`. Storage paths, hashes and internal reference IDs remain in the immutable audit document instead of appearing in the asset. Keep the original Markdown/proof for validation; do not replace it with presentation Markdown. Preview the same rendered file that downloads use rather than building a second document UI.

### Document readiness and authored announcements

Run `reviewAssetContent({ assetType, sources, document, markdown }, ctx)` before marking a draft ready. Every selected block is reviewed in its section and format context. `assetContentIssues(review)` includes misplaced or stale content, missing required facts, and document-level failures. Persist the review bound to the source/document digests and asset type; reuse it only while those inputs and the review policy remain unchanged. Missing essential facts should request member input instead of triggering a paid rewrite that cannot supply them. Optional quotes, secondary contacts and marketing detail should not block readiness.

For `statement` blocks, independently check **every assertion** against the referenced original source excerpts. onSpark performs a separate entailment pass and the whole-document review before publication. Reject changed uncertainty, targets presented as achieved outcomes, invented agreement, and any unsupported detail; valid source IDs alone must never pass that gate. The shared document review includes statement excerpts for the same entailment check. It sends selected evidence only, not unrelated intake history. This is semantic review, not a guarantee against all model errors or independently verified source truth.

Legal generation permits only supplied source terms or questions, not invented proposal defaults. Generation also classifies the intended use of sources to reject objectives/baselines under Results, stale correction text, and business background used as operative legal terms. The temporary source-use classification is not added to the immutable evidence format.

### Recommendation eligibility and rejection feedback

`assessPartnerEligibility(input, context)` checks retrieved source excerpts against
member requirements before a host publishes a recommendation. Persist only an
`accepted` result. Competitors, adjacent businesses, missing fit evidence and
citations absent from the supplied sources fail the gate. Provider failures throw;
do not fall back to the discovery model's unverified rationale.

`@absolutejs/partnership/feedback` exposes `MATCH_FEEDBACK_OPTIONS`,
`MatchFeedbackSchema`, and `isPartnerRecommendation` for client/server use.
Persist feedback with the pass decision, scope learning to its member and intake,
and keep skipping feedback distinct from selecting a reason. Other requires text.

### Research review repair and diagnostics

Meeting prep, partner verification and competitor analysis share a source-bound
review. A missing quote/source binding is distinct from a model rejecting a claim:
`fieldEvidence` retains `reviewVerdict`, `bindingFailure`, and the original review.
When needed, one repair call separates problematic fields into atomic statements,
and a separate review verifies those statements against the original sources and
supplied input. Suggested actions receive this independent audit too; calling an
assertion a proposal does not establish competitive uniqueness or a guarantee.

A reviewed subset can replace a mixed field without discarding useful facts or
next steps. `originalClaim`, `parts`, and `repairStatus` retain the audit trail,
including rejected statements. `parts` contains the individual bindings when a
replacement combines sources or facts and proposals; a field-level verdict is a
summary, not a binding for all its parts. Corporate affiliations remain stricter:
all parts must be source-supported. Repair failure preserves already verified
fields and marks unresolved fields partial rather than accepting unverified text.

The sequence uses at most three calls (initial review, repair, independent audit),
all through the host's injected `generateObject` and existing billing/budget gates.
There is no additional search or automatic budget increase. Exact quote membership
is checked in code; semantic entailment still depends on the independent reviewer
and is not a guarantee that model judgment is infallible.

### Evidence-backed Trust & Fit scoring

`scoreTrustFit(input, context, persistence?)` reviews each dimension independently.
Supply actual source text under `partner.evidence` (for example `sources: [{url,
text}]`; `quote` and `excerpts` are also accepted). Member requirements and prior
narratives cannot serve as source citations. Numeric assessments require a valid
per-dimension basis and references to supplied passages; returned review metadata
attaches the original passage text rather than asking the model to reproduce it.

`result.review.status === "partial"` means one or more fields failed validation;
those fields are null but **must not be described as genuine missing evidence**.
Use `review.rejected` for failure diagnostics and `review.assessments` for approved
findings. Other approved fields survive an unsuccessful correction. The default
initial assessment uses Sonnet 4.6; independent review and corrections use Opus
4.8, with at most two correction passes. Corrections and reviews request only
pending fields. Hosts must budget for generation and review.

New generation includes `prediction` metadata only for receptiveness, where it
records confidence, proposed benefit, member contribution and assumptions. Other
fields keep their concise reason and source citations. Historical drafts may
contain prediction metadata on other fields; valid independently reviewed text
remains intact with its audit and checkpoint. A correction uses the smaller new
schema only for rejected fields. Original source passages and rejected diagnostic
drafts remain available.

`review.audits` retains each field's partner-fact, member-fact, inference and
condition checks, plus exact-span audits of risky ownership, credentials, interest
and customer-access claims. The reviewer selects field-specific assessment span
IDs and supplied source/member reference IDs; the package attaches their original
text, so audit quotes are not model transcriptions. Unsupported or cross-field
IDs fail validation. Accurate denials, unsettled terms and correctly labeled
member proposals do not require repeated positive-assertion audits. Commercial-term and qualification claims bind exact
source excerpts, distinguishing permission to propose from an offer or agreement;
member-attributed subscriber properties bind the actual member field. Partner
capability remains separate from the member's experience or unmet conditions.
A failed check rejects that field even when the
reviewer's overall flag approves it. Supply `member.ownedAudience` or
`member.audienceSize` for actual member-reported reach; a target niche or proposed
offer does not establish audience ownership. Estimates remain conditional model
judgments, not calibrated probabilities or confirmed interest.

For durable paid work, pass `{state, save}` as the third argument and persist every
checkpoint before proceeding. A successful draft is saved before review. A retry
with identical inputs resumes the unfinished stage; changed evidence, member
requirements or rubric invalidate the saved assessment. Checkpoint write failures
stop the operation. No unreviewed score is returned after an initial review failure;
`TrustFitReviewError.draft` retains the diagnostic draft.

A completed partial checkpoint is cached by default. Only an explicit user retry
should set `retryRejected: true`; this starts a new bounded correction attempt for
rejected fields while preserving approved fields. Do not automatically loop this
option. Structurally invalid retained state raises `TrustFitCheckpointError`
before spending; preserve the state for diagnosis. Restored approvals are checked
against current evidence and audit requirements. If a checkpoint write fails,
`TrustFitCheckpointWriteError` preserves the original `cause` and attempted
`checkpoint` snapshot with `persisted: false`; record it as diagnostic recovery
material, never as proof of a successful save. `TrustFitReviewError.cause` retains
provider diagnostics when review fails. Exact supported legacy inputs
reuse their paid draft through fresh review, not their old approvals. Hosts must
protect their checkpoint store and compare the actual member/source input again
when persisting results; the package cannot lock host database rows.

Partial results can include `review.interruption` with the failed stage, name, message and original cause. Record this in server diagnostics; do not render provider errors directly to users. Approved fields and retained drafts remain available. Audit taxonomy distinguishes `memberTarget` (stated targeting) from `memberAudience` (owned reach); a taxonomy-only mistake gets a bounded re-review without purchasing a new generation. Testimonials are not representative customer distributions, and an unmeasured customer ARR is not an evidenced mismatch.

Audience metric audits preserve the original member-reported quantity, bounds, unit and channel. Nested requirement leaves (including channel descriptions and numeric fields) have distinct exact references; an overall audience tier cannot stand in for a LinkedIn follower count. Categorical negative claims require source evidence about the same party and exclusion/outcome scope. These narrow runtime checks complement independent review; they do not establish the truth of every possible paraphrase.

With `retryRejected: true`, a completed partial whose remaining failures are all audit-taxonomy issues starts a bounded review-only attempt against the retained draft. The retry boundary is saved before provider calls; previously approved fields remain unchanged. Ordinary factual corrections still regenerate only rejected fields. Changes to the scoring contract invalidate old approvals; retained drafts may be supplied explicitly for fresh review.

Version 0.17.2 automatically recognizes an exact 0.17.0 fingerprint 12 checkpoint using its captured historical rubric and schemas. It reuses only the paid draft, reviews every field under the current contract, and trusts no old approvals. Changed member/source/model inputs do not qualify for automatic reuse.

### Complete output and retained reviews

Generated plans and research fields retain their complete validated strings and
lists. Presentation limits belong in the consumer: never slice canonical facts,
conditions, or saved list entries to fit a card.

The browser-safe `@absolutejs/partnership/assessment` entry point exports
`validateTrustFitReview`, `recordedPartnershipScore` and `partnershipScoreOverall`.
The review check applies the same field bases and prediction requirements as live
scoring, and requires all independent audit checks. It validates the retained
contract; it does not prove source authenticity or semantic truth. Keep input
revision checks and spending authorization in the host. A reviewed unknown is a
completed assessment, not an instruction to buy another analysis.

`transformOutreach(input, context)` handles channel/style changes and follow-ups
through structured generation and a separate source-preservation review. Supply
`followUp.sentMessage` only after verifying actual sent history. Rejected rewrites
return an intact original or a conservative follow-up; unapproved candidates are
separate diagnostic data. Interrupted generation/review throws so the host can
retain its existing draft. Body targets generate warnings, never truncation.
The function does not send messages or authorize spending. Review is model-based;
applications must keep explicit draft approval and delivery controls.

## Health checks

`@absolutejs/partnership/health` gives checks for `@absolutejs/health` (an
optional peer):

```ts
import { createPartnershipHealthChecks } from "@absolutejs/partnership/health";

createPartnershipHealthChecks();
```

| Check                  | Fails when                                                          |
| ---------------------- | ------------------------------------------------------------------- |
| `partnership_model`    | The host's `generateObject` keeps failing, keyed by model id.       |
| `partnership_research` | The host's `research` keeps throwing (degraded). Null is an answer. |
| `partnership_ledger`   | A candidate ledger's store keeps failing, keyed by method.          |

Nothing to wire: every primitive records its calls itself.

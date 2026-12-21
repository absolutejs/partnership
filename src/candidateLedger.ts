import { watchPartnershipCalls } from "./healthLog";
// Candidate ledger: one record of what happened to every partner candidate a
// sourcing run considered, and the single place that decides whether a
// candidate is worth (paid) research. The package owns identity, outcome
// semantics, memory and rules versions; the host owns storage through
// CandidateLedgerStore and never re-implements these decisions.

export type CandidateKind = "company" | "person";

export const CANDIDATE_OUTCOMES = [
  "saved",
  "score_failed",
  "duplicate",
  "relationship_excluded",
  "below_relevance",
  "fit_rejected",
  "hidden_unreachable",
  "no_domain",
  "not_found",
  "different_business",
  "blocked",
  "known_unreachable",
  "error",
] as const;
export type CandidateOutcome = (typeof CANDIDATE_OUTCOMES)[number];

export const CANDIDATE_STAGES = ["suggested", "screened", "resolved", "identity", "fit", "saved", "scored"] as const;
export type CandidateStage = (typeof CANDIDATE_STAGES)[number];

/** Identity verdicts are facts about the company, shared across members; every
 *  other outcome is about this member's request. */
export const SHARED_OUTCOMES = ["no_domain", "not_found", "different_business", "blocked", "known_unreachable"] as const;
export type SharedOutcome = (typeof SHARED_OUTCOMES)[number];

type RulesFamily = "identity" | "fit" | null;
type Memory = "match" | "window" | "blocked" | "recheck" | "none";
const OUTCOME_RULES: Record<CandidateOutcome, { family: RulesFamily; memory: Memory; negative: boolean }> = {
  below_relevance: { family: "fit", memory: "window", negative: true },
  blocked: { family: null, memory: "blocked", negative: false },
  different_business: { family: "identity", memory: "window", negative: true },
  duplicate: { family: null, memory: "match", negative: false },
  error: { family: null, memory: "none", negative: false },
  fit_rejected: { family: "fit", memory: "window", negative: true },
  // Reachability is found by the host's evidence lookups, so an identity rules
  // bump (a better contact search) rechecks people hidden under older rules.
  hidden_unreachable: { family: "identity", memory: "window", negative: true },
  known_unreachable: { family: null, memory: "recheck", negative: true },
  no_domain: { family: "identity", memory: "window", negative: true },
  not_found: { family: "identity", memory: "window", negative: true },
  relationship_excluded: { family: "fit", memory: "window", negative: true },
  saved: { family: null, memory: "match", negative: false },
  score_failed: { family: null, memory: "match", negative: false },
};

// Only paid research verdicts are worth re-running when their rules change. A
// stale free screen (relationship label, relevance floor) simply stops counting.
const RECHECKED = new Set<CandidateOutcome>(["fit_rejected", "not_found", "different_business", "no_domain"]);

export const isSharedOutcome = (outcome: CandidateOutcome): outcome is SharedOutcome =>
  SHARED_OUTCOMES.some((shared) => shared === outcome);

/** Plain-language explanation of each outcome, for admin views. */
export const CANDIDATE_OUTCOME_LABELS: Record<CandidateOutcome, string> = {
  below_relevance: "Scored below the relevance floor for this member.",
  blocked: "The site blocked automated reading; it will be tried again.",
  different_business: "The site now serves a different business than the one suggested.",
  duplicate: "Already in this member's matches.",
  error: "Research failed with an error; it will be tried again.",
  fit_rejected: "Researched and judged not a fit for this member's goals.",
  hidden_unreachable: "No email or profile link was found to reach this person.",
  known_unreachable: "Contact research found nobody reachable at this company.",
  no_domain: "No website could be found for this company.",
  not_found: "No source showed this company at its own website.",
  relationship_excluded: "Suggested as a competitor the member didn't ask for.",
  saved: "Saved as a match.",
  score_failed: "Saved as a match; its fit score could not be completed.",
};

/** Whose search this is. Identity facts and existing matches apply across all
 *  of an owner's intakes (a re-intake must not re-buy them); fit judgements
 *  apply only to the intake they were made for. */
export type CandidateScope = { ownerId: string; intakeId: string | null };

export type CandidateEntry = {
  scope: CandidateScope;
  kind: CandidateKind;
  identityKey: string;
  displayName: string;
  aliases: string[];
  domain: string | null;
  stage: CandidateStage;
  outcome: CandidateOutcome;
  detail: string | null;
  /** Version of the rules family that produced the outcome; null when the
   *  outcome has no family (saved, duplicate, blocked, ...). */
  rulesVersion: number | null;
  memberNamed: boolean;
  matchId: string | null;
  timesSuggested: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
  decidedAt: Date;
  /** For known_unreachable: when the verdict may be rechecked. */
  recheckAt: Date | null;
  lastRunId: string | null;
};

export type SharedVerdict = {
  identityKey: string;
  outcome: SharedOutcome;
  detail: string | null;
  rulesVersion: number | null;
  checkedAt: Date;
  recheckAt: Date | null;
};

/** Host storage. Entries are unique on (ownerId, kind, identityKey); an entry's
 *  scope.intakeId records the intake its latest decision was made for. */
export type CandidateLedgerStore = {
  /** Every entry for the OWNER (all intakes) and kind decided at or after `since`, plus every
   *  match-linked entry (saved, score_failed, duplicate) of any age. */
  listEntries: (scope: CandidateScope, kind: CandidateKind, since: Date) => Promise<CandidateEntry[]>;
  saveEntry: (entry: CandidateEntry) => Promise<void>;
  findShared: (identityKeys: string[]) => Promise<SharedVerdict[]>;
  saveShared: (verdict: SharedVerdict) => Promise<void>;
};

export type CandidateLedgerPolicy = {
  identityRulesVersion: number;
  fitRulesVersion: number;
  /** How long a negative member or identity verdict is remembered. */
  memoryDays: number;
  /** How soon a blocked (bot-challenged) site is tried again. */
  blockedRetryHours: number;
  /** Most stale verdicts rechecked per run. */
  staleBudget: number;
};

export const DEFAULT_CANDIDATE_LEDGER_POLICY: Omit<CandidateLedgerPolicy, "identityRulesVersion" | "fitRulesVersion"> = {
  blockedRetryHours: 24,
  memoryDays: 30,
  staleBudget: 10,
};

// ── Identity ────────────────────────────────────────────────────────────────

// "co" and "company" are deliberately absent: "Profit.co" and "Fast Company"
// are brands, not legal suffixes.
const LEGAL_SUFFIX = /\s+(?:inc|incorporated|llc|ltd|limited|corp|corporation|gmbh|plc)$/u;

export const normalizeCandidateName = (name: string) => {
  const base = name
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("&", " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^the\s+/u, "");
  const strip = (value: string): string => {
    const next = value.replace(LEGAL_SUFFIX, "").trim();

    return next === value || next === "" ? value : strip(next);
  };

  return strip(base);
};

const TWO_LEVEL_SUFFIXES = new Set(["co.uk", "org.uk", "ac.uk", "gov.uk", "com.au", "net.au", "org.au", "co.nz", "org.nz", "co.za", "com.br", "com.mx", "co.jp", "co.in", "com.sg", "com.hk"]);
// Hosting platforms give each customer a subdomain: the subdomain is the identity.
const HOSTED_PLATFORMS = new Set(["substack.com", "wixsite.com", "squarespace.com", "myshopify.com", "github.io", "webflow.io", "wordpress.com", "blogspot.com", "mykajabi.com", "kajabi.com", "teachable.com", "thinkific.com", "podbean.com", "buzzsprout.com", "notion.site", "carrd.co", "framer.website", "netlify.app", "vercel.app", "mn.co"]);
// These platforms identify each customer by path (iheart.com/podcast/x,
// skool.com/community, meetup.com/group). A page under a path is a customer
// and identifies no organization; the bare host is the platform itself.
const PATH_HOSTED_PLATFORMS = new Set(["iheart.com", "skool.com", "meetup.com", "eventbrite.com", "patreon.com", "anchor.fm", "soundcloud.com", "podchaser.com", "listennotes.com", "player.fm", "castbox.fm", "pandora.com", "audible.com", "amazon.com", "goodreads.com", "gumroad.com", "calendly.com", "beacons.ai", "stan.store", "ko-fi.com", "whop.com", "discord.com", "discord.gg", "reddit.com", "github.com", "twitch.tv", "vimeo.com", "rumble.com", "pinterest.com", "threads.net", "yelp.com", "bbb.org", "glassdoor.com", "indeed.com", "zoominfo.com"]);
// Profiles on these sites are not a company's own domain.
const PROFILE_SITES = new Set(["linkedin.com", "facebook.com", "instagram.com", "x.com", "twitter.com", "youtube.com", "tiktok.com", "medium.com", "crunchbase.com", "wikipedia.org", "linktr.ee", "google.com", "apple.com", "spotify.com"]);

/** The registrable domain that identifies an organization, or null when the
 *  input is not usable as one (profile and social sites, a customer's page
 *  under a hosting platform's path, invalid hosts). Pass the full URL: a path
 *  is what tells a platform's customer from the platform. */
export const registrableDomain = (input: string | null | undefined) => {
  if (!input) return null;
  const address = input
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//u, "");
  const pathStart = address.search(/[/?#]/u);
  const hasPath = pathStart !== -1 && !/^[/?#]+$/u.test(address.slice(pathStart));
  const host = address
    .split(/[/?#]/u)[0]
    ?.replace(/:\d+$/u, "")
    .replace(/\.$/u, "")
    .replace(/^www\d*\./u, "");
  if (!host || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/u.test(host)) return null;
  const labels = host.split(".");
  const lastTwo = labels.slice(-2).join(".");
  const suffixLabels = TWO_LEVEL_SUFFIXES.has(lastTwo) ? 3 : 2;
  const registrable = labels.slice(-suffixLabels).join(".");
  if (HOSTED_PLATFORMS.has(registrable) && labels.length > suffixLabels)
    return labels.slice(-(suffixLabels + 1)).join(".");
  if (PROFILE_SITES.has(registrable)) return null;
  if (hasPath && (PATH_HOSTED_PLATFORMS.has(registrable) || HOSTED_PLATFORMS.has(registrable))) return null;

  return labels.length >= suffixLabels ? registrable : null;
};

export type CandidateInput = {
  kind: CandidateKind;
  name: string;
  domain?: string | null;
  /** For people: the organization they belong to. */
  company?: string | null;
};

/** Stable identity: the domain once known, otherwise the normalized name.
 *  Name variants are never merged by similarity; they converge on a domain. */
const companyKey = (name: string, domain: string | null | undefined) => {
  const registrable = registrableDomain(domain);

  return registrable ? `domain:${registrable}` : `name:${normalizeCandidateName(name)}`;
};

export const candidateIdentity = (candidate: CandidateInput) => {
  const nameKey = normalizeCandidateName(candidate.name);
  if (candidate.kind === "person")
    return { identityKey: `person:${nameKey}|${candidate.company ? companyKey(candidate.company, candidate.domain) : ""}`, nameKey };

  return { identityKey: companyKey(candidate.name, candidate.domain), nameKey };
};

// ── Ledger ──────────────────────────────────────────────────────────────────

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export type ScreenDecision =
  | { action: "research" }
  | { action: "skip"; outcome: CandidateOutcome; repeat: boolean; entry: CandidateEntry | null };

export type CandidateExplanation = {
  entry: CandidateEntry;
  shared: SharedVerdict | null;
  /** Whether the verdict still stops the candidate from being researched. */
  remembered: boolean;
  /** Decided under rules older than the current ones; queued for recheck. */
  stale: boolean;
  label: string;
};

export type RecordInput = CandidateInput & {
  scope: CandidateScope;
  stage: CandidateStage;
  outcome: CandidateOutcome;
  detail?: string | null;
  memberNamed?: boolean;
  matchId?: string | null;
  runId?: string | null;
  recheckAt?: Date | null;
};

export const createCandidateLedger = (
  store: CandidateLedgerStore,
  policy: CandidateLedgerPolicy,
  now: () => Date = () => new Date(),
) => {
  // Every call to the host's ledger store is recorded for health.
  const ledger = watchPartnershipCalls("ledger", store);
  const versionFor = (outcome: CandidateOutcome) => {
    const { family } = OUTCOME_RULES[outcome];
    if (family === "identity") return policy.identityRulesVersion;
    if (family === "fit") return policy.fitRulesVersion;

    return null;
  };
  const isStale = (outcome: CandidateOutcome, rulesVersion: number | null) => {
    const current = versionFor(outcome);

    return current !== null && (rulesVersion ?? 0) < current;
  };
  const isRemembered = (outcome: CandidateOutcome, rulesVersion: number | null, decidedAt: Date, recheckAt: Date | null) => {
    const age = now().getTime() - decidedAt.getTime();
    switch (OUTCOME_RULES[outcome].memory) {
      case "match": return true;
      case "none": return false;
      case "blocked": return age < policy.blockedRetryHours * HOUR_MS;
      case "recheck": return recheckAt === null || recheckAt.getTime() > now().getTime();
      case "window": return age < policy.memoryDays * DAY_MS && !isStale(outcome, rulesVersion);
    }
  };
  // A fit judgement made for another intake (another business, or the member's
  // goals before a re-intake) is not this intake's verdict.
  const otherIntakeFit = (entry: CandidateEntry, scope: CandidateScope) => OUTCOME_RULES[entry.outcome].family === "fit" && entry.scope.intakeId !== scope.intakeId;
  const entryRemembered = (entry: CandidateEntry, scope: CandidateScope) => !otherIntakeFit(entry, scope) && isRemembered(entry.outcome, entry.rulesVersion, entry.decidedAt, entry.recheckAt);
  const sharedRemembered = (verdict: SharedVerdict) => isRemembered(verdict.outcome, verdict.rulesVersion, verdict.checkedAt, verdict.recheckAt);
  // A member-named candidate skips only the free pre-research checks; a paid
  // verdict under the current rules (or a match) still stands, so naming a
  // company never buys the same research again every run.
  const stopsNamed = (outcome: CandidateOutcome) => outcome !== "relationship_excluded" && outcome !== "below_relevance";

  const since = () => new Date(now().getTime() - Math.max(policy.memoryDays * DAY_MS, policy.blockedRetryHours * HOUR_MS));
  // Matches are remembered forever, so the host must return match-linked
  // entries regardless of age; the window bounds everything else.
  const entriesFor = (scope: CandidateScope, kind: CandidateKind) => ledger.listEntries(scope, kind, since());
  // A name can match several entries (a name-keyed entry later re-recorded under
  // its domain); the most recent decision is the current one.
  const findEntry = (entries: CandidateEntry[], identityKey: string, nameKey: string) =>
    entries
      .filter((entry) => entry.identityKey === identityKey || normalizeCandidateName(entry.displayName) === nameKey || entry.aliases.some((alias) => normalizeCandidateName(alias) === nameKey))
      .reduce<CandidateEntry | null>((latest, entry) => (latest && latest.decidedAt >= entry.decidedAt ? latest : entry), null);

  /** Names to keep out of the next suggestion request, and names to research
   *  first: member-named candidates not yet settled, then verdicts made under
   *  older rules (newest first, at most `staleBudget`). */
  const planRound = async (scope: CandidateScope, kind: CandidateKind, named: string[]) => {
    const entries = await entriesFor(scope, kind);
    // One company can hold several entries (keyed by domain once, by name when
    // no domain was known). Only the newest decision for a name counts, as in
    // screen(); an older stale verdict must not trigger a paid recheck.
    const current = entries.filter((entry) => findEntry(entries, entry.identityKey, normalizeCandidateName(entry.displayName)) === entry);
    const exclude = [...new Set(current.filter((entry) => entryRemembered(entry, scope)).flatMap((entry) => [entry.displayName, ...entry.aliases]))];
    const namedKeys = new Set<string>();
    const priorityNamed = named.filter((name) => {
      const { identityKey, nameKey } = candidateIdentity({ kind, name });
      if (namedKeys.has(nameKey)) return false;
      namedKeys.add(nameKey);
      const entry = findEntry(entries, identityKey, nameKey);

      return !entry || !(entryRemembered(entry, scope) && stopsNamed(entry.outcome));
    });
    const stale = current
      .filter((entry) => RECHECKED.has(entry.outcome) && !otherIntakeFit(entry, scope) && isStale(entry.outcome, entry.rulesVersion) && !namedKeys.has(normalizeCandidateName(entry.displayName)))
      .sort((left, right) => right.decidedAt.getTime() - left.decidedAt.getTime())
      .slice(0, policy.staleBudget)
      .map((entry) => entry.displayName);

    return { exclude, priority: [...priorityNamed, ...stale] };
  };

  const touch = async (entry: CandidateEntry, name: string, runId: string | null) => {
    const aliases = entry.aliases.includes(name) || entry.displayName === name ? entry.aliases : [...entry.aliases, name];
    await ledger.saveEntry({ ...entry, aliases, lastRunId: runId ?? entry.lastRunId, lastSeenAt: now(), timesSuggested: entry.timesSuggested + 1 });
  };

  /** Free checks before any paid research. A repeat of a remembered verdict
   *  only increments the existing entry. */
  const screen = async (
    scope: CandidateScope,
    candidate: CandidateInput & { memberNamed: boolean; relationship?: string | null; runId?: string | null },
    entries?: CandidateEntry[],
  ): Promise<ScreenDecision> => {
    const { identityKey, nameKey } = candidateIdentity(candidate);
    const known = entries ?? (await entriesFor(scope, candidate.kind));
    const entry = findEntry(known, identityKey, nameKey);
    if (entry && entryRemembered(entry, scope) && (!candidate.memberNamed || stopsNamed(entry.outcome))) {
      await touch(entry, candidate.name, candidate.runId ?? null);

      return { action: "skip", entry, outcome: entry.outcome, repeat: true };
    }
    if (candidate.kind === "company") {
      const [shared] = await ledger.findShared([identityKey]);
      if (shared && sharedRemembered(shared)) {
        const recorded = await record({ ...candidate, detail: shared.detail, outcome: shared.outcome, scope, stage: "identity" });

        return { action: "skip", entry: recorded, outcome: shared.outcome, repeat: false };
      }
    }
    // Only a competitor label skips research. "Adjacent" is the suggesting
    // model's guess and often names a partner type the member asked for, so
    // it goes on to the evidence-based fit check, which decides it.
    if (!candidate.memberNamed && candidate.relationship === "competitor") {
      const recorded = await record({ ...candidate, detail: candidate.relationship, outcome: "relationship_excluded", scope, stage: "screened" });

      return { action: "skip", entry: recorded, outcome: "relationship_excluded", repeat: false };
    }

    return { action: "research" };
  };

  /** Once a domain is known, a name variant of an existing entry collapses
   *  into it before identity or fit research is paid for. */
  const afterResolve = async (
    scope: CandidateScope,
    candidate: CandidateInput & { domain: string; memberNamed: boolean; runId?: string | null },
  ): Promise<ScreenDecision> => {
    const domain = registrableDomain(candidate.domain);
    if (!domain) return { action: "research" };
    const identityKey = `domain:${domain}`;
    const known = await entriesFor(scope, candidate.kind);
    const entry = known.find((item) => item.identityKey === identityKey) ?? null;
    if (entry && entryRemembered(entry, scope) && (!candidate.memberNamed || stopsNamed(entry.outcome))) {
      await touch(entry, candidate.name, candidate.runId ?? null);

      return { action: "skip", entry, outcome: OUTCOME_RULES[entry.outcome].memory === "match" ? "duplicate" : entry.outcome, repeat: true };
    }
    const [shared] = await ledger.findShared([identityKey]);
    if (shared && sharedRemembered(shared)) {
      const recorded = await record({ ...candidate, detail: shared.detail, outcome: shared.outcome, scope, stage: "identity" });

      return { action: "skip", entry: recorded, outcome: shared.outcome, repeat: false };
    }

    return { action: "research" };
  };

  /** Write the candidate's outcome. Shared identity outcomes also update the
   *  company verdict every member reads; "blocked" is stored as inconclusive. */
  const record = async (input: RecordInput) => {
    const { identityKey, nameKey } = candidateIdentity(input);
    const known = await entriesFor(input.scope, input.kind);
    const previous = known.find((entry) => entry.identityKey === identityKey) ?? null;
    const nameEntry = previous ?? findEntry(known, `name:${nameKey}`, nameKey);
    const at = now();
    const aliases = [...new Set([...(nameEntry?.aliases ?? []), ...(nameEntry && nameEntry.displayName !== input.name ? [nameEntry.displayName] : []), input.name])].filter((alias) => alias !== input.name);
    const entry: CandidateEntry = {
      aliases,
      decidedAt: at,
      detail: input.detail ?? null,
      displayName: input.name,
      domain: registrableDomain(input.domain) ?? previous?.domain ?? null,
      firstSeenAt: nameEntry?.firstSeenAt ?? at,
      identityKey,
      kind: input.kind,
      lastRunId: input.runId ?? null,
      lastSeenAt: at,
      matchId: input.matchId ?? previous?.matchId ?? null,
      memberNamed: input.memberNamed ?? nameEntry?.memberNamed ?? false,
      outcome: input.outcome,
      recheckAt: input.recheckAt ?? null,
      rulesVersion: versionFor(input.outcome),
      scope: input.scope,
      stage: input.stage,
      timesSuggested: (previous?.timesSuggested ?? 0) + 1,
    };
    await ledger.saveEntry(entry);
    if (input.kind === "company" && isSharedOutcome(input.outcome))
      await ledger.saveShared({ checkedAt: at, detail: entry.detail, identityKey, outcome: input.outcome, recheckAt: entry.recheckAt, rulesVersion: entry.rulesVersion });

    return entry;
  };

  /** Admin "why not X?": the entry matching a name, alias or domain. */
  const explain = async (scope: CandidateScope, kind: CandidateKind, query: string): Promise<CandidateExplanation | null> => {
    const domain = registrableDomain(query);
    const { identityKey, nameKey } = candidateIdentity({ domain, kind, name: query });
    const entries = await ledger.listEntries(scope, kind, new Date(0));
    const entry = findEntry(entries, identityKey, nameKey);
    if (!entry) return null;
    const [shared] = kind === "company" ? await ledger.findShared([entry.identityKey]) : [];

    return {
      entry,
      label: CANDIDATE_OUTCOME_LABELS[entry.outcome],
      remembered: entryRemembered(entry, scope),
      shared: shared ?? null,
      stale: isStale(entry.outcome, entry.rulesVersion),
    };
  };

  return { afterResolve, entriesFor, explain, planRound, record, screen };
};

/** Why a sourcing run ended. Every run records exactly one. */
export const RUN_STOP_REASONS = ["target_met", "budget_spent", "exhausted", "round_cap", "time_window", "cancelled", "error"] as const;
export type RunStopReason = (typeof RUN_STOP_REASONS)[number];

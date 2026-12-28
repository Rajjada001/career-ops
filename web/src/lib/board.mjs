// Rules for the /board page (the apply desk): which stage every job is in, why
// a posting scored what it did, the details forms ask for, and what a matched
// reply suggests. Pure, so
// `node --test` can load it. Scores are only ever read from a row's `rank:`
// stamp in data/pipeline.md. A row without one is "not scored", never guessed.
import { parseRankStamp } from "./core/inbox-rank.mjs";
import { canonicalJobKey } from "./core/url-key.mjs";
import { pendingInbox } from "./inbox-pending.mjs";
import { statusToken } from "./pipeline-sankey.mjs";
import { soleMarkdownLinkTarget } from "./posting-url.mjs";

/** Lowest score that puts a posting in the ready-to-apply queue. */
export const READY_SCORE = 4;

/**
 * Split a stamp's reason into the parts the cards show. The stamps are written
 * as "{fit}. Gap: {gap}. Sponsorship: {note}"; a reason in any other shape is
 * shown whole as the fit.
 *
 * @param {string} reason
 * @returns {{ fit: string, gap: string, sponsorship: string }}
 */
export function splitReason(reason) {
  let rest = String(reason || "").trim();
  let sponsorship = "";
  let gap = "";
  const s = rest.match(/(?:^|\s)Sponsorship:\s*(.+)$/);
  if (s) {
    sponsorship = s[1].replace(/\.$/, "").trim();
    rest = rest.slice(0, s.index).trim();
  }
  const g = rest.match(/(?:^|\s)Gap:\s*(.+)$/);
  if (g) {
    gap = g[1].replace(/\.$/, "").trim();
    rest = rest.slice(0, g.index).trim();
  }
  return { fit: rest.replace(/\.$/, ""), gap, sponsorship };
}

/** Drop the country from US postings: "New York, USA-NY, USA, 10110" → "New York, NY". */
export function tidyLocation(location) {
  return String(location || "")
    .replace(/,\s*USA-([A-Z]{2}),\s*USA(?:,\s*\d{5})?/g, ", $1")
    .replace(/([\p{L}.]),?\s+United States(?: of America)?(?=\s*(?:$|[;,]))/gu, "$1")
    .trim();
}

/** "2026-12-16" (or an ISO time) → "Dec 16". "" when it holds no date. */
export function shortDate(value) {
  const day = String(value || "").match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  const date = day ? new Date(`${day}T00:00:00Z`) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
}

/** One labelled value from a tracker note: noteValue(notes, "Location:"). */
export function noteValue(notes, label) {
  const part = String(notes || "").split(";").map((s) => s.trim()).find((s) => s.startsWith(`${label} `));
  return part ? part.slice(label.length).trim() : "";
}

/**
 * data/liveness-checks.tsv (url, checked_at, result): the latest check per
 * posting. Later rows win.
 *
 * @param {string | null} text
 * @returns {Map<string, { day: string, open: boolean }>}
 */
export function parseLiveness(text) {
  const checks = new Map();
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const [url, at, result] = line.split("\t");
    const key = canonicalJobKey(url);
    // "uncertain" says nothing either way, so it never replaces a real answer.
    if (key && (result === "active" || result === "expired")) checks.set(key, { day: at.slice(0, 10), open: result === "active" });
  }
  return checks;
}

const sameCompany = (name) => String(name || "").trim().toLowerCase();

/**
 * Roles already sent to each company, so a card can warn before a second
 * application goes to the same employer.
 *
 * @param {{ company: string, role: string, status: string }[]} applications
 * @returns {Map<string, string[]>}
 */
export function appliedByCompany(applications) {
  const roles = new Map();
  for (const app of applications) {
    if (["EVALUATED", "SPECULATIVE", "DISCARDED", "SKIP"].includes(statusToken(app.status))) continue;
    const key = sameCompany(app.company);
    roles.set(key, [...(roles.get(key) ?? []), app.role]);
  }
  return roles;
}

/**
 * data/cv-links.tsv: posting URL, tab, CV path under output/. An explicit link,
 * because two openings at one company can share a title and a CV guessed from
 * the name could be the wrong one.
 *
 * @param {string | null} text
 * @returns {Map<string, string>}
 */
export function parseCvLinks(text) {
  const links = new Map();
  for (const line of String(text ?? "").split(/\r?\n/)) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [url, file] = line.split("\t").map((cell) => cell.trim());
    const key = canonicalJobKey(url);
    if (key && isCvPath(file)) links.set(key, file);
  }
  return links;
}

function isCvPath(file) {
  return typeof file === "string" && /^output\/.+\.pdf$/i.test(file) && !file.split("/").includes("..");
}

/**
 * Name to save a CV under. Two CVs for the same title have the same file name,
 * so the company goes in: "…-Senior-Software-Engineer-Bloomberg-CV.pdf".
 */
export function cvDownloadName(file, company) {
  const name = String(file).split("/").pop() || "CV.pdf";
  const who = String(company || "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  if (!who || name.toLowerCase().includes(who.toLowerCase())) return name;
  return name.replace(/(-CV)?\.pdf$/i, `-${who}-CV.pdf`);
}

/** The CV path a tracker note records as "CV output/….pdf", or "". */
export function cvFromNotes(notes) {
  const m = String(notes || "").match(/\bCV (output\/[^;|]+?\.pdf)\b/i);
  return m && isCvPath(m[1]) ? m[1] : "";
}

/** Where a job is, in the order a search moves. The first four are still to send. */
export const DESK_STAGES = /** @type {const} */ (["ready", "needs-cv", "low", "unscored", "waiting", "active", "closed"]);

/** Which stage a posting that has not been sent belongs to. */
export function postingStage(score, cv) {
  if (score === null) return "unscored";
  if (score < READY_SCORE) return "low";
  return cv ? "ready" : "needs-cv";
}

/**
 * Which stage a tracker row belongs to, or null for one that was evaluated but
 * never sent: the desk shows that as a posting.
 */
export function applicationStage(status) {
  const token = statusToken(status);
  if (token === "EVALUATED" || token === "SPECULATIVE") return null;
  if (token === "APPLIED") return "waiting";
  return ["RESPONDED", "ASSESSMENT", "INTERVIEW", "OFFER"].includes(token) ? "active" : "closed";
}

/** "florida", "remote" or "" for a posting's location text. */
export function placeKind(location) {
  if (/\bflorida\b|\bFL\b/i.test(String(location || ""))) return "florida";
  return /\bremote\b/i.test(String(location || "")) ? "remote" : "";
}

/** Whole days from one calendar day to another, or null when either is missing. */
export function daysBetween(from, to) {
  const [a, b] = [from, to].map((day) => Date.parse(`${String(day || "").slice(0, 10)}T00:00:00Z`));
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.max(0, Math.round((b - a) / 86_400_000));
}

/**
 * Every posting still waiting, scored ones first. A posting with no `rank:`
 * stamp has a null score: it is "not scored", never guessed.
 *
 * @template {{ url: string, company: string, role: string, location?: string, compensation?: string, postedAt?: string, rankStamp?: string, done: boolean }} T
 * @param {T[]} inbox reconciled inbox rows (tracked postings already done)
 * @param {Map<string, string>} cvLinks
 * @param {{ liveness?: Map<string, { day: string, open: boolean }>, applied?: Map<string, string[]> }} [facts]
 */
export function boardPostings(inbox, cvLinks, { liveness = new Map(), applied = new Map() } = {}) {
  const postings = pendingInbox(inbox).map((job) => {
    const rank = parseRankStamp(job.rankStamp);
    const key = canonicalJobKey(job.url);
    return {
      url: job.url,
      company: job.company,
      role: job.role,
      location: tidyLocation(job.location),
      pay: job.compensation ?? "",
      postedAt: job.postedAt ?? "",
      score: rank ? rank.score : null,
      ...splitReason(rank ? rank.reason : ""),
      cv: cvLinks.get(key) ?? "",
      check: liveness.get(key) ?? null,
      appliedHere: applied.get(sameCompany(job.company)) ?? [],
    };
  });
  // Best score first; at the same score, one with a finished CV comes first.
  return postings.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || Number(Boolean(b.cv)) - Number(Boolean(a.cv)));
}

/**
 * The jobs in cv.md, for forms that ask for them one box at a time. Reads the
 * "### Company -- Place", "**Title**", "dates", "- bullets" shape cv.md uses.
 *
 * @param {string | null} markdown
 * @returns {{ company: string, place: string, title: string, dates: string, bullets: string }[]}
 */
export function workHistory(markdown) {
  const section = String(markdown ?? "").match(/^## [^\n]*\bExperience\b[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/im)?.[1] ?? "";
  return section.split(/^### /m).slice(1).map((block) => {
    const [heading, ...lines] = block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const [company, place = ""] = heading.split(/\s+(?:--|–|—)\s+/);
    return {
      company,
      place,
      title: lines.find((line) => /^\*\*.+\*\*$/.test(line))?.replace(/\*\*/g, "") ?? "",
      dates: lines.find((line) => /\b\d{4}\b/.test(line) && !/^[-*]/.test(line)) ?? "",
      bullets: lines.filter((line) => line.startsWith("- ")).map((line) => line.slice(2).replace(/\*\*/g, "")).join("\n"),
    };
  });
}

/**
 * The contact details forms ask for, from config/profile.yml. Only what the
 * file holds: a missing value is left out, and nothing about work
 * authorization, sponsorship or pay is ever offered here.
 *
 * @param {Record<string, any> | null | undefined} profile
 * @returns {{ label: string, value: string }[]}
 */
export function contactFields(profile) {
  const c = profile?.candidate ?? {};
  const names = String(c.full_name ?? "").trim().split(/\s+/).filter(Boolean);
  const [city = "", state = ""] = String(c.location ?? "").split(",").map((part) => part.trim());
  const link = (value) => (value ? String(value).replace(/^(?!https?:\/\/)/, "https://") : "");
  return [
    ["First name", names[0]],
    ["Last name", names.length > 1 ? names.at(-1) : ""],
    ["Email", c.email],
    ["Phone", c.phone],
    ["Street address", c.address],
    ["City", city],
    ["State", state],
    ["ZIP code", c.zip_code],
    ["LinkedIn", link(c.linkedin)],
    ["Portfolio", link(c.portfolio_url)],
    ["GitHub", link(c.github)],
  ].map(([label, value]) => ({ label, value: String(value ?? "").trim() })).filter((field) => field.value);
}

/**
 * A job description as blocks to lay out: headings, bullets and paragraphs.
 * The title and "Location: …" lines the fetchers put on top are dropped: the
 * page already shows them.
 *
 * @param {string} text
 * @param {string} [title]
 * @returns {{ kind: "heading" | "bullet" | "text", text: string }[]}
 */
export function descriptionBlocks(text, title = "") {
  const blocks = String(text || "").split(/\r?\n/).map((line) => line.replace(/\u00a0/g, " ").trim()).filter((line) => /[\p{L}\p{N}]/u.test(line)).map((line) => {
    const bullet = line.match(/^(?:[-*•·▪◦]|\d{1,2}[.)])\s+(.+)$/);
    if (bullet) return { kind: "bullet", text: bullet[1].replace(/\*\*/g, "") };
    const plain = line.replace(/^#{1,6}\s+/, "").replace(/\*\*/g, "");
    const heading = /^#{1,6}\s/.test(line) || /^\*\*[^*]+\*\*:?$/.test(line) || (plain.length <= 60 && (/:$/.test(plain) || (plain.length > 3 && plain === plain.toUpperCase())));
    return { kind: heading ? "heading" : "text", text: heading ? plain.replace(/:$/, "") : plain };
  });
  const known = (block) => block.text === title.trim() || TOP_LINE.test(block.text);
  return blocks.filter((block, i) => i >= 10 || !known(block));
}

const TOP_LINE = /^(?:Company|Location|Additional locations|Employment type|Job type|Type|Work model|Posted|Req ID|Department|Team):? .{1,160}$/i;
const WORD = "[\\p{L}\\p{N}]";
// Skills that are also everyday words: in lower case they are the word.
const EVERYDAY = new Set(["go", "rest", "excel", "rust", "swift", "spark", "express", "spring", "scala"]);

/**
 * Cut a line wherever it names a skill, so the page can mark it.
 *
 * @param {string} text
 * @param {{ terms: string[], inCv: boolean }[]} skills
 * @returns {{ text: string, inCv: boolean | null }[]} null for ordinary text
 */
export function markSkills(text, skills) {
  const owner = new Map(skills.flatMap((skill) => skill.terms.map((term) => [term.toLowerCase(), skill.inCv])));
  if (!owner.size) return [{ text, inCv: null }];
  const any = [...owner.keys()].sort((a, b) => b.length - a.length).map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const parts = [];
  let from = 0;
  for (const m of text.matchAll(new RegExp(`(?<!${WORD})(?:${any})(?!${WORD}|[+#])`, "giu"))) {
    if (EVERYDAY.has(m[0])) continue;
    if (m.index > from) parts.push({ text: text.slice(from, m.index), inCv: null });
    parts.push({ text: m[0], inCv: owner.get(m[0].toLowerCase()) ?? null });
    from = m.index + m[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), inCv: null });
  return parts;
}

/**
 * What saveStatus should aim at. The report guard only works on a real report
 * link: /api/status refuses "—", which rows added without a report carry.
 *
 * @param {{ n: string, report: string }} app
 * @returns {string | { n: string, report: string }}
 */
export function statusTarget(app) {
  return soleMarkdownLinkTarget(app.report) ? { n: app.n, report: app.report } : app.n;
}

const PROGRESS = ["EVALUATED", "SPECULATIVE", "APPLIED", "RESPONDED", "ASSESSMENT", "INTERVIEW", "OFFER", "HIRED"];
const CLOSED = new Set(["REJECTED", "DISCARDED", "SKIP", "HIRED"]);

/**
 * The status change a reply suggests for its application, or null when there is
 * nothing to change. Never a step back (a "thanks" after an interview does not
 * return the row to Responded) and never one on a closed application.
 *
 * @param {string} suggested classifyReply's suggestedTrackerUpdate
 * @param {string} current the application's status now
 * @returns {string | null}
 */
export function replyStatusChange(suggested, current) {
  const next = statusToken(suggested);
  const now = statusToken(current);
  if (CLOSED.has(now) || next === now) return null;
  if (next === "REJECTED") return "Rejected";
  const to = PROGRESS.indexOf(next);
  return to > 0 && to > PROGRESS.indexOf(now) ? suggested : null;
}

import { createHash } from "node:crypto";
import path from "node:path";
import { Suspense } from "react";
import { Desk } from "@/components/desk/desk";
import type { Job, Posting, Sent } from "@/components/desk/ui";
import { applicationStage, appliedByCompany, boardPostings, cvFromNotes, daysBetween, noteValue, parseCvLinks, parseLiveness, postingStage } from "@/lib/board.mjs";
import { cvOnDisk, readDataFile, readFormKit } from "@/lib/board-data";
import { readBoardReplies } from "@/lib/board-replies";
import { careerOpsRoot, pdfPathStatusForReport, readApplications, readInbox, withAppliedDates, type Application } from "@/lib/career-ops";
import { canonicalJobKey } from "@/lib/core/url-key.mjs";
import { dmSans } from "@/lib/fonts";
import { localISODate } from "@/lib/followups";
import { postingHref } from "@/lib/posting-url.mjs";

export const dynamic = "force-dynamic"; // always read fresh local files

const idOf = (url: string) => createHash("sha256").update(canonicalJobKey(url) || url).digest("hex").slice(0, 10);

/** The CV the core's own index holds for a row's report, as a path under output/. */
async function cvOfReport(report: string): Promise<string> {
  const n = report.match(/^\[(\d+)\]/)?.[1];
  const pdf = n ? await pdfPathStatusForReport(n) : null;
  return pdf?.status === "found" ? path.relative(careerOpsRoot(), pdf.path).split(path.sep).join("/") : "";
}

async function tracked(row: Application, today: string, cvLinks: Map<string, string>): Promise<Job> {
  const url = postingHref(row.url) ?? "";
  const cv = cvOnDisk(cvFromNotes(row.notes)) || cvOnDisk(cvLinks.get(canonicalJobKey(url)) ?? "") || cvOnDisk(await cvOfReport(row.report));
  const score = Number.parseFloat(row.score);
  const shared = {
    id: `n${row.n}`,
    url,
    company: row.company,
    role: row.role,
    location: row.location || noteValue(row.notes, "Location:"),
    score: Number.isFinite(score) ? score : null,
    cv,
    row,
  };
  const stage = applicationStage(row.status);
  if (stage) {
    return { ...shared, kind: "sent", stage, reference: noteValue(row.notes, "req") || noteValue(row.notes, "job id"), days: daysBetween(row.appliedDate, today) } satisfies Sent;
  }
  return { ...shared, kind: "posting", stage: postingStage(shared.score, cv), pay: "", postedAt: "", fit: "", gap: "", sponsorship: "", check: null, appliedHere: [] } satisfies Posting;
}

export default async function BoardPage() {
  const applications = await withAppliedDates(readApplications());
  const cvLinks = parseCvLinks(readDataFile("cv-links.tsv"));
  const today = localISODate();
  const postings = boardPostings(readInbox(applications), cvLinks, {
    liveness: parseLiveness(readDataFile("liveness-checks.tsv")),
    applied: appliedByCompany(applications),
  }).map((posting): Job => {
    const cv = cvOnDisk(posting.cv);
    return { ...posting, location: posting.location.replace(/\s*·\s*/g, ", "), cv, id: idOf(posting.url), kind: "posting", stage: postingStage(posting.score, cv), row: null };
  });
  // The longest wait first: that is the one to chase.
  const rows = (await Promise.all(applications.map((row) => tracked(row, today, cvLinks)))).sort((a, b) => (b.kind === "sent" ? b.days ?? -1 : -1) - (a.kind === "sent" ? a.days ?? -1 : -1));
  const { replies, error } = await readBoardReplies(applications);
  return (
    <div className={dmSans.variable}>
      <Suspense>
        <Desk jobs={[...postings, ...rows]} kit={readFormKit()} replies={replies} repliesError={error} />
      </Suspense>
    </div>
  );
}

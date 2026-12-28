import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { careerOpsRoot, readApplications, readInbox } from "@/lib/career-ops";
import { runCoreCli, runSetStatus } from "@/lib/core-cli";
import { acquireDirLock } from "@/lib/core/dir-lock.mjs";
import { canonicalJobKey } from "@/lib/core/url-key.mjs";
import { localISODate } from "@/lib/followups";
import { readJsonObject } from "@/lib/json-body";
import { readTrackerUrl } from "@/lib/posting-url.mjs";
import { boardPostings, parseCvLinks } from "@/lib/board.mjs";
import { readDataFile } from "@/lib/board-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const cell = (value: unknown) => String(value ?? "").replace(/[|;\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
const trackedRows = (key: string) => readApplications().filter((app) => canonicalJobKey(readTrackerUrl(app.url)) === key);

// POST { url, confirmed: true } → record an application the user already sent.
// It writes to the local tracker only and contacts no employer. The posting is
// looked up here by URL, so the request cannot name a company or a score.
export async function POST(req: Request) {
  const body = await readJsonObject<{ url?: unknown; confirmed?: unknown }>(req);
  const key = typeof body?.url === "string" ? canonicalJobKey(body.url) : "";
  if (!key) return NextResponse.json({ error: "url must be a posting URL" }, { status: 400 });
  if (body?.confirmed !== true) {
    return NextResponse.json({ error: "Confirm that you submitted this application first." }, { status: 400 });
  }

  const root = careerOpsRoot();
  const lock = await acquireDirLock(path.join(root, "data", ".board-applied.lock"), {
    timeoutMs: 30_000,
    retryMs: 100,
    staleMs: 120_000,
  });
  let reserved = "";
  let tsv = "";
  try {
    if (trackedRows(key).length) return NextResponse.json({ error: "This job is already in your tracker." }, { status: 409 });
    const postings = boardPostings(readInbox(), parseCvLinks(readDataFile("cv-links.tsv")));
    const job = postings.find((posting) => canonicalJobKey(posting.url) === key);
    if (!job) return NextResponse.json({ error: "This job is no longer waiting in your pipeline. Reload the page." }, { status: 404 });

    const reservation = await runCoreCli("reserve-report-num", []);
    reserved = reservation.stdout.trim();
    if (reservation.code !== 0 || !/^\d+$/.test(reserved)) {
      reserved = "";
      throw new Error(reservation.stderr.trim() || "No tracker number could be reserved.");
    }
    const today = localISODate();
    const notes = [
      job.sponsorship && `sponsorship ${job.sponsorship}`,
      job.score === null ? "not scored" : "triage score (no full report)",
      job.cv && `CV ${job.cv}`,
      job.location && `Location: ${job.location.replace(/;/g, " /")}`,
    ].filter(Boolean).map(cell).join("; ");
    const additions = path.join(root, "batch", "tracker-additions");
    fs.mkdirSync(additions, { recursive: true });
    tsv = path.join(additions, `${reserved}-board.tsv`);
    fs.writeFileSync(tsv, [
      ["num", "date", "company", "role", "status", "score", "pdf", "report", "notes", "url"],
      [reserved, today, cell(job.company), cell(job.role), "Evaluated", job.score === null ? "N/A" : `${job.score}/5`, job.cv ? "✅" : "❌", "—", notes, job.url],
    ].map((row) => row.join("\t")).join("\n") + "\n");

    const merged = await runCoreCli("merge-tracker", []);
    if (merged.code !== 0) throw new Error(merged.stderr.trim() || "The tracker could not be updated.");
    const rows = trackedRows(key);
    if (rows.length !== 1) throw new Error("The tracker did not get a row for this job. Nothing was marked applied.");

    const status = await runSetStatus(["--row", rows[0].n, "Applied", "--note", `Applied by candidate ${today}`, "--on", today, "--source", "web", "--json"]);
    if (status.code !== 0) {
      throw new Error(`Row #${rows[0].n} was added but not marked Applied: ${status.stderr.trim() || status.stdout.trim()}`);
    }
    return NextResponse.json({ ok: true, n: rows[0].n });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  } finally {
    // merge-tracker moves a merged file away. One left behind belongs to a
    // failed merge and would be replayed by the next one.
    if (tsv) fs.rmSync(tsv, { force: true });
    if (reserved) await runCoreCli("reserve-report-num", ["--release", reserved]);
    lock.release();
  }
}

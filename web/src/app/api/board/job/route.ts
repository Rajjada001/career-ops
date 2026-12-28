import { NextResponse } from "next/server";
import { readApplications, readInbox } from "@/lib/career-ops";
import { canonicalJobKey } from "@/lib/core/url-key.mjs";
import { postingHref, readTrackerUrl } from "@/lib/posting-url.mjs";
import { cvFromNotes, parseCvLinks } from "@/lib/board.mjs";
import { readDataFile, readDescription } from "@/lib/board-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET ?url=… → the posting's description and how the CV covers it. Read only.
// The URL has to be one already in the pipeline or the tracker, so this route
// cannot be used to make the Mac fetch an address of the caller's choosing.
export async function GET(req: Request) {
  const key = canonicalJobKey(new URL(req.url).searchParams.get("url") ?? "");
  const applications = readApplications();
  const app = key ? applications.find((row) => canonicalJobKey(readTrackerUrl(row.url)) === key) : undefined;
  const url = app ? postingHref(app.url) : key && readInbox(applications).find((job) => canonicalJobKey(job.url) === key)?.url;
  if (!url) return NextResponse.json({ error: "This job is not in your pipeline or tracker." }, { status: 404 });
  const cv = (app && cvFromNotes(app.notes)) || parseCvLinks(readDataFile("cv-links.tsv")).get(key) || "";
  try {
    return NextResponse.json(await readDescription(url, cv));
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

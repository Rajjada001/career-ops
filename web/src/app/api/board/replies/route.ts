import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { runCoreCli } from "@/lib/core-cli";
import { readJsonObject } from "@/lib/json-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const oneLine = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 500) : "");

// POST { subject, from, body } → save a pasted email through the core's
// paste-reply.mjs, the only writer of data/reply-candidates.json. It never
// touches the tracker.
export async function POST(req: Request) {
  const input = await readJsonObject<{ subject?: unknown; from?: unknown; body?: unknown }>(req);
  if (!input) return NextResponse.json({ error: "bad json" }, { status: 400 });
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (!body) return NextResponse.json({ error: "Paste the text of the email first." }, { status: 400 });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "career-ops-reply-"));
  try {
    const file = path.join(dir, "reply.txt");
    fs.writeFileSync(file, `Subject: ${oneLine(input.subject)}\nFrom: ${oneLine(input.from)}\n\n${body}\n`, { mode: 0o600 });
    const result = await runCoreCli("paste-reply", ["--file", file]);
    if (result.code !== 0) {
      return NextResponse.json({ error: result.stderr.trim() || "The reply could not be saved." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

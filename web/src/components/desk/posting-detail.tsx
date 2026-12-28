"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Download } from "lucide-react";
import { APPLIED_CONFIRM_YES } from "@/lib/applied-confirm.mjs";
import { cvDownloadName, shortDate, statusTarget } from "@/lib/board.mjs";
import { saveStatus } from "@/lib/pipeline-status.mjs";
import { useT } from "@/components/i18n-provider";
import { control, Control, fileHref, post, Problem, useAction, type Announce, type Posting } from "@/components/desk/ui";

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const STARTED = "career-ops:desk-started";

function readStarted(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(STARTED) || "{}") ?? {};
  } catch {
    return {};
  }
}

export function PostingDetail({ job, announce, onGone }: { job: Posting; announce: Announce; onGone: () => void }) {
  const t = useT();
  const facts = [
    job.postedAt && t("Posted {date}", { date: shortDate(job.postedAt) }),
    job.check?.open && t("open when checked on {date}", { date: shortDate(job.check.day) }),
  ].filter(Boolean).join(", ");
  const factLine = facts.charAt(0).toUpperCase() + facts.slice(1);
  return (
    <>
      {facts && <p className="mt-1 text-sm text-(--soft)">{factLine}</p>}
      {job.check && !job.check.open && (
        <p className="mt-2 text-sm font-medium text-(--bad)">{t("This looked closed on {date}.", { date: shortDate(job.check.day) })}</p>
      )}
      {job.appliedHere.length > 0 && (
        <p className="mt-2 text-sm text-(--warn)">
          {t.n(job.appliedHere.length, "You already applied to {n} other job here", "You already applied to {n} other jobs here")}
          {job.appliedHere.length <= 3 && `: ${job.appliedHere.join("; ")}`}
        </p>
      )}
      <ApplySteps job={job} announce={announce} onGone={onGone} />
      {job.score === null ? (
        <p className="mt-7 text-[15px]">{t("Not scored yet. Read it below, or ask your AI assistant to score it.")}</p>
      ) : <dl className="mt-7 grid gap-x-8 gap-y-5 sm:grid-cols-[auto_minmax(0,1fr)]">
        <div>
          <dt className="text-sm text-(--soft)">{t("Score")}</dt>
          <dd className="mt-0.5 text-3xl font-semibold tabular-nums tracking-tight">
            {job.score.toFixed(1)}<span className="text-base font-normal text-(--soft)"> / 5</span>
          </dd>
        </div>
        <div className="space-y-1.5 text-[15px] sm:pt-0.5">
          {job.fit && <Line label={t("Fits")}>{sentence(job.fit)}</Line>}
          {job.gap && <Line label={t("Gap")}>{sentence(job.gap)}</Line>}
          {job.sponsorship && <Line label={t("Sponsorship")}>{sentence(job.sponsorship)}</Line>}
        </div>
      </dl>}
    </>
  );
}

function Line({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex gap-3">
      <dt className="w-24 shrink-0 text-(--soft)">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Get the CV and open the form in one click, then record it once it is sent. */
function ApplySteps({ job, announce, onGone }: { job: Posting; announce: Announce; onGone: () => void }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [asking, setAsking] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  // Read after hydration: the server cannot see this browser's storage.
  useEffect(() => setStartedAt(readStarted()[job.url] ?? null), [job.url]);

  const label = `${job.company}, ${job.role}`;
  const row = job.row;
  const setSkipped = (done: boolean) =>
    row ? saveStatus(statusTarget(row), done ? row.status : "SKIP", done ? "SKIP" : row.status) : post("/api/inbox/skip", { url: job.url, done });

  function start() {
    if (job.cv) {
      const link = document.createElement("a");
      link.href = fileHref(job.cv);
      link.download = cvDownloadName(job.cv, job.company);
      link.click();
    }
    const now = Date.now();
    setStartedAt(now);
    try {
      localStorage.setItem(STARTED, JSON.stringify({ ...readStarted(), [job.url]: now }));
    } catch {
      /* The posting still opens; only the reminder is lost on reload. */
    }
  }
  const skip = () =>
    run(() => setSkipped(true), () => {
      announce({ text: t("Skipped {label}", { label }), undo: () => setSkipped(false) });
      onGone();
    });
  function applied() {
    const save = () => (row ? saveStatus(statusTarget(row), row.status, "Applied") : post("/api/board/applied", { url: job.url, confirmed: true }));
    return run(save, () => {
      announce({ text: t("Recorded. {label} is now under Waiting.", { label }) });
      onGone();
    });
  }
  const open = (look: "go" | "line", text: string) => (
    <a href={job.url} target="_blank" rel="noopener noreferrer" onClick={start} className={control(look)}>
      {job.cv && look === "go" ? <Download className="size-4" aria-hidden="true" /> : null}
      {text} <ArrowUpRight className="size-4" aria-hidden="true" />
    </a>
  );

  return (
    <div className="mt-6 space-y-3">
      {asking ? (
        <div key="confirm" role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
          <p className="mr-2 text-sm font-medium">{t("Did you press Submit on their site?")}</p>
          <Control look="go" disabled={busy} onClick={applied}>{busy ? t("Saving…") : t(APPLIED_CONFIRM_YES)}</Control>
          <Control look="quiet" autoFocus disabled={busy} onClick={() => setAsking(false)}>{t("Not yet")}</Control>
        </div>
      ) : (
        <div key="steps" className="flex flex-wrap items-center gap-2">
          {startedAt === null
            ? open("go", job.cv ? t("Get the CV and open the form") : t("Open the posting"))
            : <Control look="go" onClick={() => setAsking(true)}>{t("I submitted it")}</Control>}
          {startedAt === null
            ? <Control onClick={() => setAsking(true)}>{t("I submitted it")}</Control>
            : open("line", t("Open it again"))}
          <Control look="quiet" disabled={busy} onClick={skip}>{busy ? t("Skipping…") : t("Skip this job")}</Control>
        </div>
      )}
      {startedAt !== null && !asking && (
        <p className="text-sm text-(--soft)">
          {t("Opened {when}. Come back here once you have submitted it.", {
            when: new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(startedAt),
          })}
        </p>
      )}
      <Problem>{error}</Problem>
    </div>
  );
}

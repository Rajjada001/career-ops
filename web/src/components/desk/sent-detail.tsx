"use client";

import { ArrowUpRight } from "lucide-react";
import type { BoardReply } from "@/lib/board-replies";
import { shortDate, statusTarget } from "@/lib/board.mjs";
import { cn } from "@/lib/cn";
import { translateStatus } from "@/lib/i18n";
import { saveStatus, undoStatus } from "@/lib/pipeline-status.mjs";
import { useT } from "@/components/i18n-provider";
import { ReplyCard } from "@/components/desk/replies";
import { control, Problem, useAction, type Announce, type Sent } from "@/components/desk/ui";

const TRACK = ["Applied", "Responded", "Assessment", "Interview", "Offer", "Hired"];
const ENDS = ["Rejected", "Discarded"];

export function SentDetail({ job, sent, replies, announce }: { job: Sent; sent: Sent[]; replies: BoardReply[]; announce: Announce }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const { row } = job;
  const at = TRACK.indexOf(row.status);
  const mine = replies.filter((reply) => reply.applications.includes(row.n));

  function move(next: string) {
    if (next === row.status) return;
    return run(() => saveStatus(statusTarget(row), row.status, next), () =>
      announce({ text: t("{company} is now {status}", { company: job.company, status: translateStatus(t, next) }), undo: () => undoStatus(row.n) }));
  }
  const step = (name: string, i: number) => (
    <button
      key={name}
      type="button"
      disabled={busy}
      aria-pressed={name === row.status}
      onClick={() => move(name)}
      className={cn(
        "press min-h-10 rounded-lg px-3 text-sm font-medium disabled:opacity-55 max-sm:min-h-11",
        name === row.status
          ? ENDS.includes(name) ? "bg-(--bad) text-(--paper)" : "bg-(--go) text-(--go-ink)"
          : i < at ? "bg-(--pick)" : "text-(--soft) hover:bg-(--pick) hover:text-(--ink)",
      )}
    >
      {translateStatus(t, name)}
    </button>
  );

  return (
    <>
      <p className="mt-1 text-sm text-(--soft)">
        {[
          row.appliedDate ? t("Applied {date}", { date: shortDate(row.appliedDate) }) : t("Application date not recorded"),
          job.stage === "waiting" && job.days !== null && t.n(job.days, "{n} day without an answer", "{n} days without an answer"),
          job.reference && t("Job ID {id}", { id: job.reference }),
          job.score !== null && t("Scored {score}", { score: job.score.toFixed(1) }),
        ].filter(Boolean).join(", ")}
      </p>
      <section aria-label={t("Status")} className="mt-6">
        <h2 className="mb-2 text-sm text-(--soft)">{t("Where it stands. Click when something changes.")}</h2>
        <div className="-ml-3 flex flex-wrap gap-1">{TRACK.map(step)}</div>
        <div className="mt-1 -ml-3 flex flex-wrap gap-1">{ENDS.map((name) => step(name, Infinity))}</div>
        <div className="mt-2"><Problem>{error}</Problem></div>
      </section>
      {mine.length > 0 && (
        <section aria-label={t("Replies")} className="mt-6 space-y-3">
          {mine.map((reply) => <ReplyCard key={reply.id} reply={reply} sent={sent} />)}
        </section>
      )}
      {job.url && (
        <a href={job.url} target="_blank" rel="noopener noreferrer" className={cn(control(), "mt-5")}>
          {t("Open the posting")} <ArrowUpRight className="size-4" aria-hidden="true" />
        </a>
      )}
    </>
  );
}

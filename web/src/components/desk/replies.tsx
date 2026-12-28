"use client";

import { useRef } from "react";
import { MailPlus, X } from "lucide-react";
import type { BoardReply } from "@/lib/board-replies";
import { statusTarget } from "@/lib/board.mjs";
import { translateStatus } from "@/lib/i18n";
import { saveStatus } from "@/lib/pipeline-status.mjs";
import { useT } from "@/components/i18n-provider";
import { Control, control, post, Problem, useAction, type Sent } from "@/components/desk/ui";

export function ReplyCard({ reply, sent }: { reply: BoardReply; sent: Sent[] }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const placed = sent.filter((job) => reply.applications.includes(job.row.n));
  const only = placed.length === 1 ? placed[0].row : null;
  const change = reply.change;
  return (
    <article className="rounded-lg bg-(--pick) p-4 text-sm">
      <h3 className="break-words font-semibold">{reply.subject || t("No subject")}</h3>
      {reply.from && <p className="break-words text-(--soft)">{reply.from}</p>}
      <p className="mt-2">
        {placed.length === 0
          ? t("Could not tell which application this is for. Open the application and set its status there.")
          : t("Looks like: {type}. For {applications}.", { type: reply.type, applications: placed.map((job) => `${job.company}, ${job.role}`).join("; ") })}
        {placed.length > 0 && reply.confidence !== "high" && ` ${t("Check that this is the right one.")}`}
      </p>
      <details className="mt-2">
        <summary className="cursor-pointer text-(--soft) hover:text-(--ink)">{t("Show the email")}</summary>
        <p className="mt-2 max-w-prose whitespace-pre-wrap break-words">{reply.body}</p>
      </details>
      {only && change && (
        <Control look="go" className="mt-3" disabled={busy} onClick={() => run(() => saveStatus(statusTarget(only), only.status, change))}>
          {busy ? t("Saving…") : t("Change status to {status}", { status: translateStatus(t, change) })}
        </Control>
      )}
      <Problem>{error}</Problem>
    </article>
  );
}

/** Paste an employer's email and see which application it answers. */
export function PasteReply({ replies, sent, problem }: { replies: BoardReply[]; sent: Sent[]; problem: string | null }) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const { busy, error, run } = useAction();
  const field = "mt-1 w-full rounded-lg border border-(--line) bg-(--paper) px-3 py-2 text-sm max-sm:text-base";
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    await run(() => post("/api/board/replies", { from: data.get("from"), subject: data.get("subject"), body: data.get("body") }), () => form.reset());
  }
  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={control()}>
        <MailPlus className="size-4" aria-hidden="true" /> {t("Paste a reply")}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="desk-replies"
        onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
        className="m-auto w-[min(56rem,calc(100vw-2rem))] rounded-2xl bg-(--paper) p-0 text-(--ink)"
      >
        <div className="p-6">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h2 id="desk-replies" className="text-xl font-semibold tracking-tight">{t("Heard back from an employer?")}</h2>
              <p className="mt-1 max-w-[56ch] text-sm text-(--soft)">{t("Paste the email. It is matched to an application here on this Mac. Your mailbox is not connected.")}</p>
            </div>
            <button type="button" onClick={() => dialog.current?.close()} aria-label={t("Close")} className="press flex size-10 shrink-0 items-center justify-center rounded-lg text-(--soft) hover:bg-(--pick) hover:text-(--ink)">
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <div className="grid items-start gap-6 md:grid-cols-2">
            <form onSubmit={submit} className="space-y-3">
              <label className="block text-sm">{t("From")}<input name="from" className={field} autoComplete="off" spellCheck={false} /></label>
              <label className="block text-sm">{t("Subject")}<input name="subject" className={field} autoComplete="off" /></label>
              <label className="block text-sm">{t("Email text")}<textarea name="body" required rows={7} className={field} /></label>
              <Control look="go" type="submit" disabled={busy}>{busy ? t("Saving…") : t("Match this reply")}</Control>
              <Problem>{error}</Problem>
            </form>
            <div className="space-y-3">
              <Problem>{problem ?? ""}</Problem>
              {replies.length === 0 && !problem && <p className="text-sm text-(--soft)">{t("Replies you paste are kept here.")}</p>}
              {replies.map((reply) => <ReplyCard key={reply.id} reply={reply} sent={sent} />)}
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}

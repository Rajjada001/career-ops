"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Moon, Search, Sun } from "lucide-react";
import type { FormKit as Kit } from "@/lib/board-data";
import type { BoardReply } from "@/lib/board-replies";
import { DESK_STAGES, placeKind, READY_SCORE } from "@/lib/board.mjs";
import { cn } from "@/lib/cn";
import { translateStatus } from "@/lib/i18n";
import { CompanyLogo } from "@/components/company-logo";
import { useT } from "@/components/i18n-provider";
import { useTheme } from "@/components/theme-provider";
import { CvSheet } from "@/components/desk/cv-sheet";
import { JobDescription } from "@/components/desk/description";
import { FormKit } from "@/components/desk/form-kit";
import { PostingDetail } from "@/components/desk/posting-detail";
import { PasteReply } from "@/components/desk/replies";
import { SentDetail } from "@/components/desk/sent-detail";
import { Control, Refresh, useAction, type Job, type Notice, type Sent, type Stage } from "@/components/desk/ui";
import "@/components/desk/desk.css";

const TO_SEND: readonly Stage[] = ["ready", "needs-cv", "low", "unscored"];
type Pane = "description" | "form" | "cv";

type How = "pushState" | "replaceState";

/**
 * The stage and job live in the address, so Back works on a phone and a reload
 * keeps the place. The screen follows a click at once, but the address waits
 * for a running refresh: changing it during one makes Next reload the page.
 */
function useAddress(current: URLSearchParams, reread: () => void) {
  const [refreshing, startRefresh] = useTransition();
  const [next, setNext] = useState<{ search: string; how: How } | null>(null);
  const written = useRef<object | null>(null);
  const now = current.toString();
  useEffect(() => {
    if (!next || refreshing) return;
    if (next.search === now) setNext(null);
    else if (written.current !== next) {
      written.current = next;
      window.history[next.how](null, "", `/board?${next.search}`);
    }
  }, [next, now, refreshing]);
  return {
    params: next ? new URLSearchParams(next.search) : current,
    go: (search: string, how: How = "pushState") => setNext({ search, how }),
    refresh: () => startRefresh(reread),
  };
}

export function Desk({ jobs, kit, replies, repliesError }: { jobs: Job[]; kit: Kit; replies: BoardReply[]; repliesError: string | null }) {
  const t = useT();
  const router = useRouter();
  const { params, go: goTo, refresh } = useAddress(useSearchParams(), () => router.refresh());
  const [query, setQuery] = useState("");
  const [place, setPlace] = useState<"" | "florida" | "remote">("");
  const [notice, setNotice] = useState<Notice | null>(null);

  const count = (stage: Stage) => jobs.filter((job) => job.stage === stage).length;
  const asked = DESK_STAGES.find((name) => name === params.get("stage"));
  const stage = asked ?? DESK_STAGES.find((name) => count(name) > 0) ?? "ready";
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const here = jobs.filter((job) =>
    words.length > 0
      ? words.every((word) => `${job.role} ${job.company} ${job.location}`.toLowerCase().includes(word))
      : job.stage === stage && (!place || !TO_SEND.includes(stage) || placeKind(job.location) === place));
  const picked = params.get("job");
  const job = jobs.find((one) => one.id === picked) ?? here[0] ?? null;
  const sent = jobs.filter((one): one is Sent => one.kind === "sent");

  const go = (next: { stage?: Stage; job?: string }, how?: How) =>
    goTo(new URLSearchParams({ stage: next.stage ?? stage, ...(next.job ? { job: next.job } : {}) }).toString(), how);
  const afterGone = () => {
    const at = here.findIndex((one) => one.id === job?.id);
    const next = here[at + 1] ?? here[at - 1];
    go({ job: next?.id }, "replaceState");
  };

  const names: Record<Stage, string> = {
    ready: t("Ready to apply"),
    "needs-cv": t("Needs a CV"),
    low: t("Below 4.0"),
    unscored: t("Not scored"),
    waiting: t("Waiting"),
    active: t("In progress"),
    closed: t("Closed"),
  };

  return (
    <Refresh value={refresh}>
    <div className="desk flex h-dvh flex-col overflow-hidden">
      <header className="flex flex-wrap items-center gap-x-4 lg:gap-x-6 gap-y-2 bg-(--paper) px-4 pt-2 lg:flex-nowrap lg:pb-2">
        <div className="flex items-center gap-3">
          <Mark />
          <h1 className="text-lg font-semibold tracking-tight whitespace-nowrap max-sm:sr-only">{t("Apply desk")}</h1>
        </div>
        <nav aria-label={t("Stages")} className="order-last -mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 pb-2 lg:order-none lg:mx-0 lg:w-auto lg:p-0">
          {DESK_STAGES.map((name) => (
            <button
              key={name}
              type="button"
              aria-current={!words.length && stage === name ? "page" : undefined}
              onClick={() => { setQuery(""); go({ stage: name }); }}
              className={cn(
                "press flex min-h-13 shrink-0 flex-col items-start justify-center rounded-lg px-3 text-left",
                name === "waiting" && "ml-5",
                !words.length && stage === name ? "bg-(--mat) text-(--mat-ink)" : "hover:bg-(--pick)",
              )}
            >
              <span className="text-xl leading-6 font-semibold tabular-nums tracking-tight">{count(name)}</span>
              <span className={cn("text-xs whitespace-nowrap", !words.length && stage === name ? "text-(--mat-soft)" : "text-(--soft)")}>{names[name]}</span>
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <SearchBox value={query} onChange={(value) => { setQuery(value); if (picked) go({}, "replaceState"); }} />
          <ThemeButton />
          <Link href="/" className="press flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm text-(--soft) hover:bg-(--pick) hover:text-(--ink)">
            <ArrowLeft className="size-4" aria-hidden="true" /> <span className="max-xl:sr-only">career-ops</span>
          </Link>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] md:grid-cols-[19rem_minmax(0,1fr)] xl:grid-cols-[21rem_minmax(0,1fr)_minmax(0,30rem)] 2xl:grid-cols-[23rem_minmax(0,1fr)_minmax(0,38rem)]">
        <div className={cn("flex min-h-0 flex-col", picked && "max-md:hidden")}>
          <div className="flex min-h-14 flex-wrap items-center gap-1 px-4 py-2">
            {words.length > 0
              ? <p role="status" className="text-sm text-(--soft)">{t.n(here.length, "{n} job found", "{n} jobs found")}</p>
              : TO_SEND.includes(stage)
                ? (["", "florida", "remote"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={place === kind}
                    onClick={() => setPlace(kind)}
                    className={cn("press min-h-9 rounded-lg px-3 text-sm max-sm:min-h-11", place === kind ? "bg-(--pick) font-medium" : "text-(--soft) hover:text-(--ink)")}
                  >
                    {kind === "" ? t("Anywhere") : kind === "florida" ? t("Florida") : t("Remote")}
                  </button>
                ))
                : <PasteReply replies={replies} sent={sent} problem={repliesError} />}
          </div>
          <JobList jobs={here} current={job?.id} names={words.length > 0 ? names : null} onPick={(id) => go({ job: id })} replies={replies} />
          {here.length === 0 && <EmptyStage stage={stage} searching={words.length > 0} filtered={place !== ""} />}
        </div>

        <section aria-label={t("Job")} className={cn("min-h-0 min-w-0 overflow-y-auto bg-(--paper) md:rounded-tl-2xl", !picked && "max-md:hidden")} key={job?.id ?? "none"}>
          {job && (
            <Detail
              job={job}
              kit={kit}
              sent={sent}
              replies={replies}
              announce={(next) => setNotice((now) => ({ ...next, id: (now?.id ?? 0) + 1 }))}
              onGone={afterGone}
              onBack={() => go({})}
            />
          )}
        </section>

        <aside aria-label={t("CV")} className="min-h-0 overflow-y-auto bg-(--mat) max-xl:hidden">
          {job && <CvSheet key={job.id} job={job} />}
        </aside>
      </div>
      <NoticeBar notice={notice} onDone={() => setNotice(null)} />
    </div>
    </Refresh>
  );
}

function Mark() {
  return (
    <svg viewBox="0 0 36 36" className="size-9 shrink-0" aria-hidden="true">
      <rect width="36" height="36" rx="8" fill="#123a2c" />
      <g transform="rotate(-7 18 18)">
        <rect x="10" y="7" width="16" height="22" rx="1" fill="#fff" />
        <rect x="13" y="11" width="7" height="2" fill="#14201a" />
        <rect x="12.5" y="15.5" width="11" height="4" fill="#ffe34d" />
        <rect x="13" y="22.5" width="10" height="1.6" fill="#9db0a4" />
      </g>
    </svg>
  );
}

function ThemeButton() {
  const t = useT();
  const { theme, toggleTheme } = useTheme();
  const Icon = theme === "dark" ? Sun : Moon;
  return (
    <button type="button" onClick={toggleTheme} aria-label={t("Dark mode")} aria-pressed={theme === "dark"} className="press flex size-10 items-center justify-center rounded-lg text-(--soft) hover:bg-(--pick) hover:text-(--ink)">
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.closest("input, textarea, select, dialog, [contenteditable]");
      if (event.key !== "/" || typing || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <label className="relative block">
      <span className="sr-only">{t("Search every job")}</span>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-(--soft)" aria-hidden="true" />
      <input
        ref={input}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && (onChange(""), event.currentTarget.blur())}
        placeholder={t("Search every job")}
        className="h-10 w-52 rounded-lg bg-(--ground) pr-3 pl-9 text-sm placeholder:text-(--soft) max-sm:h-11 max-sm:text-base"
      />
    </label>
  );
}

function JobList({ jobs, current, names, onPick, replies }: { jobs: Job[]; current?: string; names: Record<Stage, string> | null; onPick: (id: string) => void; replies: BoardReply[] }) {
  const t = useT();
  const list = useRef<HTMLUListElement>(null);
  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    const buttons = [...(list.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const next = buttons[buttons.indexOf(document.activeElement as HTMLButtonElement) + step];
    if (!next) return;
    event.preventDefault();
    next.focus();
    // On a phone the job covers the list, so arrows only move the focus there.
    if (window.matchMedia("(min-width: 48rem)").matches) next.click();
  }
  return (
    <ul ref={list} onKeyDown={onKeyDown} className={cn("min-h-0 overflow-y-auto px-2 pb-16", jobs.length > 0 && "flex-1")}>
      {jobs.map((job) => {
        const answered = job.kind === "sent" && replies.some((reply) => reply.change && reply.applications.includes(job.row.n));
        return (
          <li key={job.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_4.75rem]">
            <button
              type="button"
              aria-current={job.id === current ? "true" : undefined}
              onClick={() => onPick(job.id)}
              className={cn("press flex w-full items-start gap-3 rounded-lg px-2.5 py-3 text-left focus-visible:-outline-offset-2", job.id === current ? "md:bg-(--pick)" : "hover:bg-(--pick)/60")}
            >
              <CompanyLogo name={job.company} size={34} />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-[15px] leading-snug font-medium">{job.role}</span>
                <span className="mt-0.5 block truncate text-[13px] text-(--soft)">{[job.company, job.location].filter(Boolean).join(", ")}</span>
                {names && <span className="mt-0.5 block text-[13px] text-(--soft)">{names[job.stage]}</span>}
                {answered && <span className="mt-0.5 block text-[13px] font-medium">{t("You have a reply to look at")}</span>}
              </span>
              <Tag job={job} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Tag({ job }: { job: Job }) {
  const t = useT();
  if (job.kind === "sent") {
    if (job.stage !== "waiting") return <span className={cn("shrink-0 pt-px text-[13px]", job.row.status === "Rejected" ? "text-(--bad)" : "font-medium")}>{translateStatus(t, job.row.status)}</span>;
    return job.days === null ? null : <span className="shrink-0 pt-px text-[13px] tabular-nums text-(--soft)">{t.n(job.days, "{n} day", "{n} days")}</span>;
  }
  if (job.score === null) return null;
  const number = job.score.toFixed(1);
  return (
    <span className="shrink-0 pt-px text-[15px] font-semibold tabular-nums">
      <span className="sr-only">{t("Score")} </span>
      {job.score >= READY_SCORE ? <mark>{number}</mark> : <span className="font-normal text-(--soft)">{number}</span>}
    </span>
  );
}

function EmptyStage({ stage, searching, filtered }: { stage: Stage; searching: boolean; filtered: boolean }) {
  const t = useT();
  const text = searching
    ? t("Nothing matches. Try the company name or one word of the title.")
    : filtered
      ? t("None in this place. Choose Anywhere to see the rest.")
      : {
          ready: t("Nothing is ready. A job lands here once it scores 4.0 or higher and has a tailored CV."),
          "needs-cv": t("Every job that scored 4.0 or higher already has its CV."),
          low: t("Nothing scored below 4.0."),
          unscored: t("Every posting has been scored."),
          waiting: t("Nothing is out right now. Record an application and it shows up here."),
          active: t("No interviews yet. When an employer answers, paste the email and the job moves here."),
          closed: t("Nothing is closed."),
        }[stage];
  return <p className="px-5 text-sm leading-relaxed text-(--soft)">{text}</p>;
}

function Detail({ job, kit, sent, replies, announce, onGone, onBack }: { job: Job; kit: Kit; sent: Sent[]; replies: BoardReply[]; announce: (notice: Omit<Notice, "id">) => void; onGone: () => void; onBack: () => void }) {
  const t = useT();
  const [pane, setPane] = useState<Pane>("description");
  const panes: { id: Pane; label: string; show: string }[] = [
    { id: "description", label: t("Job description"), show: "" },
    ...(job.kind === "posting" ? [{ id: "form" as const, label: t("Details for the form"), show: "" }] : []),
    { id: "cv", label: t("CV"), show: "xl:hidden" },
  ];
  return (
    <div className="mx-auto max-w-[52rem] px-8 pt-7 pb-16 max-sm:px-4 max-sm:pt-3">
      <button type="button" onClick={onBack} className="press -ml-2 mb-2 flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-(--soft) md:hidden">
        <ArrowLeft className="size-4" aria-hidden="true" /> {t("All jobs")}
      </button>
      <div className="flex items-start gap-4">
        <CompanyLogo name={job.company} size={52} className="max-sm:hidden" />
        <div className="min-w-0">
          <h2 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-balance max-sm:text-2xl">{job.role}</h2>
          <p className="mt-1 text-base">{[job.company, job.location, job.kind === "posting" && job.pay].filter(Boolean).join(", ")}</p>
        </div>
      </div>
      {job.kind === "posting"
        ? <PostingDetail job={job} announce={announce} onGone={onGone} />
        : <SentDetail job={job} sent={sent} replies={replies} announce={announce} />}

      <div role="tablist" aria-label={job.role} className="sticky top-0 z-10 -mx-3 mt-9 flex gap-1 bg-(--paper) py-2">
        {panes.map(({ id, label, show }) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={pane === id}
            aria-controls="desk-pane"
            onClick={() => setPane(id)}
            className={cn("press min-h-10 rounded-lg px-3 text-sm max-sm:min-h-11", show, pane === id ? "bg-(--pick) font-semibold" : "text-(--soft) hover:text-(--ink)")}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="desk-pane" aria-labelledby={`tab-${pane}`}>
        {pane === "description" && (job.url ? <JobDescription url={job.url} cv={job.cv} title={job.role} /> : <p className="py-6 text-sm text-(--soft)">{t("The tracker has no link for this job.")}</p>)}
        {pane === "form" && <FormKit kit={kit} />}
        {pane === "cv" && <div className="mt-4 overflow-hidden rounded-xl xl:hidden"><CvSheet job={job} /></div>}
      </div>
    </div>
  );
}

/** Says what was just saved. The live region stays mounted so it is announced. */
function NoticeBar({ notice, onDone }: { notice: Notice | null; onDone: () => void }) {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
      {notice && <NoticeCard key={notice.id} notice={notice} onDone={onDone} />}
    </div>
  );
}

/** Goes away on its own, except while an undo runs or after one failed. */
function NoticeCard({ notice, onDone }: { notice: Notice; onDone: () => void }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const done = useEffectEvent(onDone);
  useEffect(() => {
    if (busy || error) return;
    const timer = setTimeout(() => done(), 8000);
    return () => clearTimeout(timer);
  }, [busy, error]);
  const { undo } = notice;
  return (
    <div className="desk-notice pointer-events-auto flex items-center gap-3 rounded-xl bg-(--ink) py-2 pr-2 pl-4 text-sm text-(--paper) shadow-lg">
      <span className="py-2">{error || notice.text}</span>
      {undo && <Control disabled={busy} className="border-0 text-(--ink)" onClick={() => run(undo, onDone)}>{busy ? t("Undoing…") : t("Undo")}</Control>}
      {error && <Control className="border-0 text-(--ink)" onClick={onDone}>{t("Dismiss")}</Control>}
    </div>
  );
}

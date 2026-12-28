"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import type { FormKit as Kit } from "@/lib/board-data";
import { useT } from "@/components/i18n-provider";
import { Problem } from "@/components/desk/ui";

/** What a form asks for, one click to copy. The legal and pay questions are not here on purpose. */
export function FormKit({ kit }: { kit: Kit }) {
  const t = useT();
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(""), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = (id: string, value: string) =>
    navigator.clipboard.writeText(value).then(
      () => { setCopied(id); setError(""); },
      () => setError(t("The browser did not allow copying. Click the page once and try again.")),
    );
  const field = (id: string, label: string, value: string, long = false) => (
    <li key={id}>
      <button
        type="button"
        onClick={() => copy(id, value)}
        aria-label={t("Copy {label}: {value}", { label, value: long ? "" : value })}
        className="press group flex min-h-11 w-full items-center gap-4 rounded-lg px-3 py-2 text-left text-sm hover:bg-(--pick)"
      >
        <span className="w-28 shrink-0 text-(--soft)">{label}</span>
        <span className={long ? "line-clamp-2 min-w-0 flex-1" : "min-w-0 flex-1 truncate font-medium"}>{value}</span>
        {copied === id
          ? <span className="flex shrink-0 items-center gap-1 text-xs font-medium"><Check className="size-3.5" aria-hidden="true" /> {t("Copied")}</span>
          : <Copy className="size-3.5 shrink-0 text-(--soft)" aria-hidden="true" />}
      </button>
    </li>
  );
  return (
    <div className="space-y-8 py-6">
      <p className="max-w-[60ch] text-sm text-(--soft)">
        {t("Click a line to copy it. Work authorization, sponsorship, salary and signature questions are left out: those are yours to answer.")}
      </p>
      <Problem>{kit.error || error}</Problem>
      <p role="status" className="sr-only">{copied && t("Copied")}</p>
      {kit.contact.length > 0 && <ul className="-mx-3">{kit.contact.map(({ label, value }) => field(label, label, value))}</ul>}
      {kit.work.map((job) => (
        <section key={job.company + job.dates}>
          <h3 className="mb-1 font-semibold">{job.company}</h3>
          <ul className="-mx-3">
            {field(`${job.company}-title`, t("Job title"), job.title)}
            {job.place && field(`${job.company}-place`, t("Location"), job.place)}
            {job.dates && field(`${job.company}-dates`, t("Dates"), job.dates)}
            {job.bullets && field(`${job.company}-bullets`, t("What I did"), job.bullets, true)}
          </ul>
        </section>
      ))}
    </div>
  );
}

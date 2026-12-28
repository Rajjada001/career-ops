"use client";

import { useEffect, useState } from "react";
import type { Description } from "@/lib/board-data";
import { descriptionBlocks, markSkills } from "@/lib/board.mjs";
import { useT } from "@/components/i18n-provider";
import { Control } from "@/components/desk/ui";

type Loaded = Description | { state: "failed"; error: string };
// Kept while the page is open, so going back to a job is instant.
const seen = new Map<string, Description>();

export function JobDescription({ url, cv, title }: { url: string; cv: string; title: string }) {
  const t = useT();
  const id = `${url} ${cv}`;
  const [job, setJob] = useState<Loaded | null>(() => seen.get(id) ?? null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (seen.has(id)) return;
    const stop = new AbortController();
    fetch(`/api/board/job?url=${encodeURIComponent(url)}`, { signal: stop.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        if (body.state === "ok") seen.set(id, body);
        setJob(body);
      })
      .catch((cause) => {
        if (!stop.signal.aborted) setJob({ state: "failed", error: cause instanceof Error ? cause.message : String(cause) });
      });
    return () => stop.abort();
  }, [id, url, attempt]);

  if (!job) return <p role="status" className="py-6 text-sm text-(--soft)">{t("Reading the posting…")}</p>;
  if (job.state === "closed") return <p className="py-6 text-sm text-(--bad)">{t("The employer's page says this job is closed.")}</p>;
  if (job.state !== "ok") {
    return (
      <div className="space-y-3 py-6 text-sm text-(--soft)">
        <p>{job.state === "failed" ? job.error : t("This site only shows the job in a browser. Open the posting to read it.")}</p>
        <Control onClick={() => { setJob(null); setAttempt((n) => n + 1); }}>{t("Try again")}</Control>
      </div>
    );
  }

  const have = job.skills.filter((skill) => skill.inCv);
  const lack = job.skills.filter((skill) => !skill.inCv);
  return (
    <div className="py-6">
      {job.skills.length > 0 && (
        <div className="mb-7">
          <p className="text-lg font-semibold tracking-tight">
            {job.against === "tailored"
              ? t("This CV names {have} of the {all} skills in the posting", { have: have.length, all: job.skills.length })
              : t("Your main CV names {have} of the {all} skills in the posting", { have: have.length, all: job.skills.length })}
          </p>
          <p className="mt-2 text-sm leading-7">
            {have.map((skill) => <span key={skill.name}><mark>{skill.name}</mark>{"  "}</span>)}
          </p>
          {lack.length > 0 && (
            <p className="mt-1 text-sm leading-7 text-(--soft)">
              {t("Not in it:")} {lack.map((skill, i) => <span key={skill.name}>{i > 0 && ", "}<span className="lacking text-(--ink)">{skill.name}</span></span>)}.{" "}
              {t("Add one only if you have really used it.")}
            </p>
          )}
        </div>
      )}
      <div className="max-w-[68ch] space-y-3 text-[15px] leading-relaxed">
        {descriptionBlocks(job.text, title).map((block, i) => {
          const words = markSkills(block.text, job.skills).map((part, n) =>
            part.inCv === null ? part.text : part.inCv ? <mark key={n}>{part.text}</mark> : <span key={n} className="lacking">{part.text}</span>);
          if (block.kind === "heading") return <h3 key={i} className="pt-3 text-base font-semibold">{words}</h3>;
          if (block.kind === "bullet") return <p key={i} className="relative pl-5 before:absolute before:left-1 before:content-['•']">{words}</p>;
          return <p key={i}>{words}</p>;
        })}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { cvDownloadName } from "@/lib/board.mjs";
import { useT } from "@/components/i18n-provider";
import { cn } from "@/lib/cn";
import { fileHref, type Job } from "@/components/desk/ui";

/** The CV for this job, drawn from the PDF itself, lying on the mat. */
export function CvSheet({ job }: { job: Job }) {
  const t = useT();
  return (
    <div className="on-mat min-h-full bg-(--mat) p-6 text-(--mat-ink) max-sm:p-4">
      {job.cv ? (
        <>
          <div className="mb-4 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-base font-semibold">{job.kind === "sent" ? t("The CV you sent") : t("The CV to send")}</h2>
              <p className="truncate text-xs text-(--mat-soft)" title={cvDownloadName(job.cv, job.company)}>{cvDownloadName(job.cv, job.company)}</p>
            </div>
            <a href={fileHref(job.cv)} target="_blank" rel="noopener noreferrer" className="press inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg bg-(--mat-up) px-3 text-sm font-medium hover:bg-(--mat-ink) hover:text-(--mat)">
              <ExternalLink className="size-3.5" aria-hidden="true" /> {t("Full size")}
            </a>
          </div>
          <PdfPages key={job.cv} href={fileHref(job.cv)} label={t("CV for {company}", { company: job.company })} />
        </>
      ) : job.kind === "sent" ? (
        <p className="max-w-xs text-sm text-(--mat-soft)">{t("The tracker does not say which CV went out with this application.")}</p>
      ) : (
        <NoCv job={job} />
      )}
    </div>
  );
}

function PdfPages({ href, label }: { href: string; label: string }) {
  const t = useT();
  const holder = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let live = true;
    let close = () => {};
    (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      const task = pdfjs.getDocument({ url: href });
      close = () => void task.destroy();
      const pdf = await task.promise;
      const pages: HTMLCanvasElement[] = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const viewport = page.getViewport({ scale: 1300 / page.getViewport({ scale: 1 }).width });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.className = "desk-sheet block h-auto w-full bg-white";
        await page.render({ canvas, viewport }).promise;
        pages.push(canvas);
      }
      if (!live) return;
      holder.current?.replaceChildren(...pages);
      setState("ready");
    })().catch(() => live && setState("failed"));
    return () => {
      live = false;
      close();
    };
  }, [href]);

  return (
    <>
      {state === "loading" && <div className="aspect-[8.5/11] w-full bg-(--mat-up)" role="status" aria-label={t("Loading the CV")} />}
      {state === "failed" && <p className="text-sm text-(--mat-soft)">{t("The preview could not be drawn. Full size still opens the file.")}</p>}
      <div ref={holder} role="img" aria-label={label} className={cn("space-y-5", state !== "ready" && "hidden")} />
    </>
  );
}

function NoCv({ job }: { job: Job }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const request = `Tailor a CV for ${job.role} at ${job.company} and link it on the Job board. Posting: ${job.url}`;
  return (
    <div className="desk-sheet flex aspect-[8.5/11] w-full flex-col items-start justify-center bg-white p-[12%] text-[#14201a]">
      <h2 className="text-2xl font-semibold tracking-tight text-balance">{t("No CV for this job yet")}</h2>
      <p className="mt-2 max-w-[34ch] text-[15px] leading-relaxed text-[#4d5c53]">
        {job.score !== null && job.score < 4
          ? t("This one scored below 4.0, so a CV is only worth making if you have a reason to go for it.")
          : t("Your AI assistant makes these. Copy the request, paste it in the chat, and the CV shows up here.")}
      </p>
      <button
        type="button"
        onClick={() => navigator.clipboard.writeText(request).then(() => setCopied(true), () => setCopied(false))}
        className="press mt-5 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#123a2c] px-4 text-sm font-medium text-white hover:bg-[#1d5441] focus-visible:!outline-[#14201a]"
      >
        {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
        <span aria-live="polite">{copied ? t("Copied") : t("Copy the request")}</span>
      </button>
    </div>
  );
}

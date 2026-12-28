"use client";

import { createContext, useContext, useState, type ComponentProps } from "react";
import type { Application } from "@/lib/career-ops";
import type { DESK_STAGES } from "@/lib/board.mjs";
import { cn } from "@/lib/cn";

export type Stage = (typeof DESK_STAGES)[number];

type Shared = {
  id: string;
  stage: Stage;
  url: string;
  company: string;
  role: string;
  location: string;
  score: number | null;
  /** CV path under output/, or "". */
  cv: string;
};
export type Posting = Shared & {
  kind: "posting";
  pay: string;
  postedAt: string;
  fit: string;
  gap: string;
  sponsorship: string;
  check: { day: string; open: boolean } | null;
  appliedHere: string[];
  /** The tracker row, when this one was evaluated in full but never sent. */
  row: Application | null;
};
export type Sent = Shared & {
  kind: "sent";
  row: Application;
  reference: string;
  days: number | null;
};
export type Job = Posting | Sent;
export type Notice = { id: number; text: string; undo?: () => Promise<unknown> };
export type Announce = (notice: Omit<Notice, "id">) => void;

export const fileHref = (file: string) => `/api/output?file=${encodeURIComponent(file)}`;

export async function post(url: string, body: object): Promise<void> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error("The dashboard is not running. Start it again, then retry.");
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.ok !== true) throw new Error(result?.error || "Could not save. Please try again.");
}

/** Rereads the files. The desk provides it, so it knows when one is running. */
export const Refresh = createContext<() => void>(() => {});

/** One write at a time per control. The page rereads the files after it. */
export function useAction() {
  const refresh = useContext(Refresh);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(action: () => Promise<unknown>, saved?: () => void): Promise<void> {
    setBusy(true);
    setError("");
    try {
      await action();
      saved?.();
      refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export const control = (look: "go" | "line" | "quiet" = "line") =>
  cn(
    "press inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium disabled:pointer-events-none disabled:opacity-55 max-sm:min-h-11",
    look === "go" && "bg-(--go) text-(--go-ink) hover:bg-(--go-hover)",
    look === "line" && "border border-(--line) bg-(--paper) hover:bg-(--pick)",
    look === "quiet" && "text-(--soft) hover:bg-(--pick) hover:text-(--ink)",
  );

export function Control({ look, className, ...props }: ComponentProps<"button"> & { look?: "go" | "line" | "quiet" }) {
  return <button type="button" className={cn(control(look), className)} {...props} />;
}

export function Problem({ children }: { children: string }) {
  return children ? <p role="alert" className="text-sm text-(--bad)">{children}</p> : null;
}

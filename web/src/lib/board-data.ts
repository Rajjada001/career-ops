import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { careerOpsRoot, isRegularContainedFile, rootScript } from "@/lib/career-ops";
import { runCoreCli } from "@/lib/core-cli";
import { getProfilePath } from "@/lib/core/profile-path.mjs";
import { loadYaml } from "@/lib/core/yaml-document.mjs";
import { contactFields, workHistory } from "@/lib/board.mjs";
import { extractPdfText } from "@/lib/pdf-text.mjs";

/** Load one of the core's own modules, so the desk never copies its rules. */
export const loadCore = <T,>(script: string): Promise<T> =>
  import(/* webpackIgnore: true */ pathToFileURL(rootScript(script)).href) as Promise<T>;

/** A file, or null when there is none. Any other error is thrown. */
function readIfThere(file: string): string | null {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

/** A file under data/, or null when there is none. */
export const readDataFile = (name: string) => readIfThere(path.join(careerOpsRoot(), "data", name));

/** The path when that CV is on disk, else "": the desk never links a missing file. */
export function cvOnDisk(file: string): string {
  return file && fs.existsSync(path.join(careerOpsRoot(), file)) ? file : "";
}

export type FormKit = { contact: { label: string; value: string }[]; work: ReturnType<typeof workHistory>; error: string };

/** What application forms ask for again and again, from profile.yml and cv.md. */
export function readFormKit(): FormKit {
  const root = careerOpsRoot();
  try {
    const profile = readIfThere(getProfilePath(root));
    return {
      contact: contactFields(profile === null ? null : (loadYaml(profile) as Record<string, unknown>)),
      work: workHistory(readIfThere(path.join(root, "cv.md"))),
      error: "",
    };
  } catch (err) {
    return { contact: [], work: [], error: `config/profile.yml could not be read: ${(err as Error).message}` };
  }
}

type Captures = { findCaptureForUrl: (dir: string, url: string, opts: { extensions: string[] }) => { path: string } | null };
type Matcher = {
  keywordsFromJdText: (text: string) => string[];
  analyzeCoverage: (keywords: string[], cvText: string) => { present: string[]; missing: string[] };
  expandTerms: (keyword: string) => string[];
};
export type Description =
  | { state: "ok"; text: string; skills: { name: string; terms: string[]; inCv: boolean }[]; against: "tailored" | "main" }
  | { state: "closed" | "unavailable" };

// Live fetches only. A capture in jds/ is read from disk each time.
const fetched = new Map<string, string>();

/** The posting's own text: the copy saved in jds/, else the core's fetch-jd.mjs. */
async function postingText(url: string): Promise<string | "closed" | null> {
  const dir = path.join(careerOpsRoot(), "jds");
  const { findCaptureForUrl } = await loadCore<Captures>("jd-capture");
  const saved = findCaptureForUrl(dir, url, { extensions: [".md", ".txt"] });
  if (saved) return fs.readFileSync(saved.path, "utf8");
  const known = fetched.get(url);
  if (known) return known;
  const run = await runCoreCli("fetch-jd", [url, "--visible"]);
  if (run.code === 3) return "closed";
  const text = run.stdout.trim();
  if (run.code !== 0 || !text) return null;
  fetched.set(url, text);
  return text;
}

async function cvText(cv: string): Promise<string | null> {
  const root = careerOpsRoot();
  const file = path.join(root, cv);
  if (!cv || !isRegularContainedFile(file, path.join(root, "output"))) return null;
  const problem = "The CV could not be read.";
  return extractPdfText(fs.readFileSync(file), {
    maxPages: 10,
    maxChars: 100_000,
    messages: { tooManyPages: problem, tooMuchText: problem, noText: problem, password: problem, invalid: problem },
  });
}

/** The description, and which of the skills it names are in the CV that goes out. */
export async function readDescription(url: string, cv: string): Promise<Description> {
  const text = await postingText(url);
  if (text === "closed") return { state: "closed" };
  if (text === null) return { state: "unavailable" };
  const { keywordsFromJdText, analyzeCoverage, expandTerms } = await loadCore<Matcher>("keyword-match");
  const tailored = await cvText(cv);
  const main = tailored ?? readIfThere(path.join(careerOpsRoot(), "cv.md")) ?? "";
  const { present, missing } = analyzeCoverage(keywordsFromJdText(text), main);
  const skill = (inCv: boolean) => (name: string) => ({ name, terms: expandTerms(name), inCv });
  return { state: "ok", text, skills: [...present.map(skill(true)), ...missing.map(skill(false))], against: tailored ? "tailored" : "main" };
}

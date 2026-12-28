import type { Application } from "@/lib/career-ops";
import { loadCore, readDataFile } from "@/lib/board-data";
import { replyStatusChange } from "@/lib/board.mjs";

type Candidate = { message_id?: string; from?: string; subject?: string; body_snippet?: string };
type Match = { application_num: number | null; application_nums?: number[]; confidence: string };
type CoreMatcher = {
  matchCandidates: (candidates: Candidate[], apps: object[], followups: object[]) => Match[];
  classifyReply: (candidate: Candidate) => { type: string; suggestedTrackerUpdate: string };
};
type CoreFollowups = { parseFollowups: (text: string) => object[] };

export type BoardReply = {
  id: string;
  from: string;
  subject: string;
  body: string;
  type: string;
  confidence: string;
  /** Tracker numbers the reply belongs to. Empty when it could not be placed. */
  applications: string[];
  /** Status to offer, only when exactly one application matched. */
  change: string | null;
};

/** Saved replies, newest first, placed and classified by the core's own
 *  reply-matcher.mjs. Not reply-watch.mjs: that CLI writes sample emails when
 *  the file is missing. */
export async function readBoardReplies(applications: Application[]): Promise<{ replies: BoardReply[]; error: string | null }> {
  try {
    const text = readDataFile("reply-candidates.json");
    if (text === null) return { replies: [], error: null };
    const candidates = JSON.parse(text) as Candidate[];
    if (!Array.isArray(candidates)) throw new Error("it is not a list");
    const { matchCandidates, classifyReply } = await loadCore<CoreMatcher>("reply-matcher");
    const { parseFollowups } = await loadCore<CoreFollowups>("followup-cadence");
    const matches = matchCandidates(
      candidates,
      applications.map((app) => ({ ...app, num: Number(app.n) })),
      parseFollowups(readDataFile("follow-ups.md") ?? ""),
    );
    const byNumber = new Map(applications.map((app) => [Number(app.n), app]));
    const replies = candidates.map((candidate, i) => {
      const match = matches[i];
      const nums = match.application_num !== null ? [match.application_num] : match.application_nums ?? [];
      const placed = nums.flatMap((num) => byNumber.get(num) ?? []);
      const { type, suggestedTrackerUpdate } = classifyReply(candidate);
      return {
        id: candidate.message_id || String(i),
        from: candidate.from ?? "",
        subject: candidate.subject ?? "",
        body: candidate.body_snippet ?? "",
        type,
        confidence: match.confidence,
        applications: placed.map((app) => app.n),
        change: placed.length === 1 ? replyStatusChange(suggestedTrackerUpdate, placed[0].status) : null,
      };
    });
    return { replies: replies.reverse(), error: null };
  } catch (err) {
    return { replies: [], error: `data/reply-candidates.json could not be read: ${(err as Error).message}` };
  }
}

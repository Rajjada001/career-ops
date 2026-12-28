import test from "node:test";
import assert from "node:assert/strict";
import {
  DESK_STAGES, applicationStage, appliedByCompany, boardPostings, contactFields, cvDownloadName, cvFromNotes, daysBetween, descriptionBlocks, markSkills, noteValue,
  parseCvLinks, parseLiveness, placeKind, postingStage, replyStatusChange, shortDate, splitReason, statusTarget, tidyLocation, workHistory,
} from "../../src/lib/board.mjs";

const row = (id, rankStamp, extra = {}) => ({ url: `https://jobs.example.com/job/${id}`, company: "Acme", role: "Java Developer", done: false, rankStamp, ...extra });

test("a stamp's reason splits into fit, gap and sponsorship", () => {
  assert.deepEqual(splitReason("Java, Kafka; Austin. Gap: pay $45-110K. Sponsorship: none offered"), { fit: "Java, Kafka; Austin", gap: "pay $45-110K", sponsorship: "none offered" });
  assert.deepEqual(splitReason("Strong match"), { fit: "Strong match", gap: "", sponsorship: "" });
  assert.deepEqual(splitReason("Java. Sponsorship: considered"), { fit: "Java", gap: "", sponsorship: "considered" });
});

test("scored postings come first, best score on top, and no stamp is never a score", () => {
  const board = boardPostings([row(4), row(1, "3.9/5 — Java"), row(2, "4.0/5 — Java"), row(3, "4.5/5 — Java"), row(5, "4.8/5 — Java", { done: true })], new Map());
  assert.deepEqual(board.map((job) => job.score), [4.5, 4, 3.9, null]);
});

test("a posting is ready only at 4.0 or higher with a CV", () => {
  assert.deepEqual([postingStage(4, "output/a.pdf"), postingStage(4, ""), postingStage(3.9, "output/a.pdf"), postingStage(null, "")], ["ready", "needs-cv", "low", "unscored"]);
});

test("every tracker status has one stage, and a row never sent has none", () => {
  const stages = Object.fromEntries(["Evaluated", "Speculative", "Applied", "Responded", "Assessment", "Interview", "Offer", "Hired", "Rejected", "Discarded", "SKIP"].map((status) => [status, applicationStage(status)]));
  assert.deepEqual(stages, { Evaluated: null, Speculative: null, Applied: "waiting", Responded: "active", Assessment: "active", Interview: "active", Offer: "active", Hired: "closed", Rejected: "closed", Discarded: "closed", SKIP: "closed" });
  for (const stage of Object.values(stages)) assert.ok(stage === null || DESK_STAGES.includes(stage));
});

test("a CV is linked by posting URL, so a same-titled opening does not get it", () => {
  const links = parseCvLinks("# url\tcv\nhttps://jobs.example.com/job/2\toutput/a.pdf\nhttps://jobs.example.com/job/3\t../secret.pdf\nhttps://jobs.example.com/job/4\toutput/../x.pdf\n");
  assert.equal(links.size, 1);
  const board = boardPostings([row(1, "4.0/5 — Java"), row(2, "4.0/5 — Java")], links);
  assert.deepEqual(board.map((job) => job.cv), ["output/a.pdf", ""]);
});

test("the CV sent is read from the tracker note", () => {
  assert.equal(cvFromNotes("req 1; CV output/cv-a-2026-12-18.pdf; Location: Austin"), "output/cv-a-2026-12-18.pdf");
  assert.equal(cvFromNotes("no cv here"), "");
});

test("locations lose the country codes", () => {
  assert.equal(tidyLocation("New York, USA-NY, USA, 10110; Chicago, USA-IL, USA, 60606"), "New York, NY; Chicago, IL");
  assert.equal(tidyLocation("Remote - USA"), "Remote - USA");
  assert.equal(tidyLocation("New York, New York, United States of America"), "New York, New York");
  assert.equal(tidyLocation("Saint Petersburg Florida United States"), "Saint Petersburg Florida");
  assert.equal(tidyLocation("Campbell, CA, United States, Remote"), "Campbell, CA, Remote");
  assert.equal(tidyLocation("United States (Remote)"), "United States (Remote)");
  assert.equal(tidyLocation("Americas · United States · Remote"), "Americas · United States · Remote");
});

test("a reply only moves an open application forward, or to Rejected", () => {
  assert.equal(replyStatusChange("Interview", "Applied"), "Interview");
  assert.equal(replyStatusChange("Rejected", "Interview"), "Rejected");
  assert.equal(replyStatusChange("Responded", "Interview"), null);
  assert.equal(replyStatusChange("Interview", "Interview"), null);
  assert.equal(replyStatusChange("Interview", "Rejected"), null);
  assert.equal(replyStatusChange("none", "Applied"), null);
  assert.equal(replyStatusChange("Needs Review", "Applied"), null);
});

test("a posting shows its latest real open or closed check", () => {
  const url = "https://jobs.example.com/job/1";
  const checks = parseLiveness(`url\tchecked_at\tresult\n${url}\t2026-12-18T11:00:00-05:00\tactive\n${url}\t2026-12-27T12:00:00-05:00\texpired\n${url}\t2026-12-28T12:00:00-05:00\tuncertain\n`);
  const board = boardPostings([row(1, "4.0/5 — Java"), row(2, "4.0/5 — Java")], new Map(), { liveness: checks });
  assert.deepEqual(board.map((job) => job.check), [{ day: "2026-12-27", open: false }, null]);
});

test("a posting lists roles already sent to that company, not ones only evaluated", () => {
  const applied = appliedByCompany([
    { company: "acme ", role: "Java Lead", status: "Applied" },
    { company: "Acme", role: "Architect", status: "Rejected" },
    { company: "Acme", role: "Intern", status: "Evaluated" },
    { company: "Other", role: "Java Lead", status: "Applied" },
  ]);
  const board = boardPostings([row(1, "4.0/5 — Java")], new Map(), { applied });
  assert.deepEqual(board[0].appliedHere, ["Java Lead", "Architect"]);
});

test("dates, note values and places", () => {
  assert.equal(shortDate("2026-12-16"), "Dec 16");
  assert.equal(shortDate("soon"), "");
  assert.equal(noteValue("req R1; Location: Austin, TX; x", "Location:"), "Austin, TX");
  assert.equal(noteValue("requested; x", "req"), "");
  assert.equal(daysBetween("2026-12-18", "2026-12-27T09:00:00Z"), 9);
  assert.equal(daysBetween("", "2026-12-27"), null);
  assert.deepEqual(["Miami, FL; Remote", "Remote, US", "Flint, MI", undefined].map(placeKind), ["florida", "remote", "", ""]);
});

test("two CVs for the same title save under different names", () => {
  assert.equal(cvDownloadName("output/upload/a/A-D-Senior-Software-Engineer-CV.pdf", "Bloomberg"), "A-D-Senior-Software-Engineer-Bloomberg-CV.pdf");
  assert.equal(cvDownloadName("output/upload/b/A-D-Senior-Software-Engineer-CV.pdf", "U.S. Bank"), "A-D-Senior-Software-Engineer-U-S-Bank-CV.pdf");
  assert.equal(cvDownloadName("output/cv-a-d-fortinet-x.pdf", "Fortinet"), "cv-a-d-fortinet-x.pdf");
});

test("a row without a report is saved by number, since the route refuses an empty report", () => {
  assert.equal(statusTarget({ n: "16", report: "—" }), "16");
  assert.deepEqual(statusTarget({ n: "1", report: "[001](reports/001-a.md)" }), { n: "1", report: "[001](reports/001-a.md)" });
});

test("work history gives each job its own copyable parts", () => {
  const cv = "# Me\n\n## Professional Experience\n\n### Acme -- Austin, TX\n\n**Platform Developer**\nJan 2024 - Present\n\n- Built **Java** services\n- Ran Kafka\n\n### Beta\n\n**Engineer**\n2020 - 2023\n\n- Tested\n\n## Education\n\n### School\n";
  assert.deepEqual(workHistory(cv), [
    { company: "Acme", place: "Austin, TX", title: "Platform Developer", dates: "Jan 2024 - Present", bullets: "Built Java services\nRan Kafka" },
    { company: "Beta", place: "", title: "Engineer", dates: "2020 - 2023", bullets: "Tested" },
  ]);
  assert.deepEqual(workHistory(null), []);
});

test("form details come only from the profile, never work authorization, sponsorship or pay", () => {
  const fields = contactFields({ candidate: { full_name: "Ana B Diaz", email: "a@example.com", location: "Austin, TX", linkedin: "linkedin.com/in/a", visa_status: "secret" }, compensation: { target_range: "secret" }, location: { visa_status: "secret" } });
  assert.deepEqual(fields.map((field) => [field.label, field.value]), [["First name", "Ana"], ["Last name", "Diaz"], ["Email", "a@example.com"], ["City", "Austin"], ["State", "TX"], ["LinkedIn", "https://linkedin.com/in/a"]]);
  assert.deepEqual(contactFields(null), []);
});

test("a description becomes headings, bullets and text, without repeating the title", () => {
  assert.deepEqual(descriptionBlocks("# Java Developer\nLocation: Austin\n\n## About\nWe build things.\n- Java\n• Kafka\n---\nREQUIREMENTS", "Java Developer"), [
    { kind: "heading", text: "About" },
    { kind: "text", text: "We build things." },
    { kind: "bullet", text: "Java" },
    { kind: "bullet", text: "Kafka" },
    { kind: "heading", text: "REQUIREMENTS" },
  ]);
});

test("skills are marked as whole words, and everyday words only when written as a skill", () => {
  const skills = [{ terms: ["Java"], inCv: true }, { terms: ["Go"], inCv: false }, { terms: ["C"], inCv: false }];
  const marked = (text) => markSkills(text, skills).filter((part) => part.inCv !== null).map((part) => [part.text, part.inCv]);
  assert.deepEqual(marked("Java, not JavaScript; go far with Go or C++"), [["Java", true], ["Go", false]]);
  assert.equal(markSkills("Java and Go", skills).map((part) => part.text).join(""), "Java and Go");
  assert.deepEqual(markSkills("Java", []), [{ text: "Java", inCv: null }]);
});

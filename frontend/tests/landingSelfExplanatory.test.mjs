import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, "..");
const read = (relativePath) => fs.readFileSync(path.join(frontend, relativePath), "utf8");

const landing = read("components/LandingPage.js");
const styles = read("components/LandingPage.module.css");

test("hero names the reader, the outcome, and defines a Signal in plain words", () => {
  assert.match(landing, /For builders who ship more than they post/);
  assert.match(landing, /Turn one thing you learned this week into a LinkedIn and X post you'd actually sign\./);
  assert.match(landing, /Write a thought, lesson, or milestone — that's a Signal\./);
  assert.match(landing, /SignalFlow drafts both posts in your voice and shows you the exact words\./);
  assert.match(landing, /Nothing is copyable until you approve it/);
  assert.match(landing, /nothing auto-posts: you copy the approved text and post it yourself/);
  assert.match(landing, /Saves in this browser\. Drafts need your private owner key\. No account, no auto-posting\./);
});

test("hero proof strip states the loop and no longer sells GitHub capture", () => {
  assert.match(landing, /1 Signal → LinkedIn \+ X drafts/);
  assert.match(landing, /Approve the exact words first/);
  assert.match(landing, /You copy and post it yourself/);
  assert.doesNotMatch(landing, /Manual \+ GitHub signals/);
});

test("flow ends at Copy, never Publish, and headline copy drops exact-revision machinery", () => {
  assert.match(landing, /\["Copy", "Approval unlocks the exact text\. Copy it and post it yourself — SignalFlow never posts for you\."\]/);
  assert.doesNotMatch(landing, /"Publish"/);
  assert.doesNotMatch(landing, /exact revision/i);
  assert.doesNotMatch(landing, /exact-revision/i);
});

test("theatre deletes fabricated precision and says where the draft came from", () => {
  assert.doesNotMatch(landing, /92 relevance/);
  assert.doesNotMatch(landing, /not previously said/);
  assert.match(landing, /Written from the Signal on the left · In your Voice/);
});

test("manual thought leads lane one and GitHub is demoted with an in-testing badge", () => {
  const thoughtAt = landing.indexOf("This was bigger than a settings change");
  const githubBadgeAt = landing.indexOf("GitHub capture — in testing, not needed for your first Signal");
  assert.ok(thoughtAt > -1, "manual thought missing");
  assert.ok(githubBadgeAt > -1, "GitHub in-testing badge missing");
  assert.ok(thoughtAt < githubBadgeAt, "manual thought must come before the GitHub card");
  assert.doesNotMatch(landing, /Connected sources/);
});

test("worked example is honestly labelled and changes only on user click", () => {
  assert.match(landing, /Worked example — try the approval step/);
  assert.doesNotMatch(landing, /Live story flow/);
  assert.doesNotMatch(landing, /setInterval|setTimeout/);
  assert.match(landing, /Example only\. In Studio, SignalFlow writes this from your Signal and your Voice\./);
  assert.match(landing, /<a href="\/signals">Try it with your own thought/);
});

test("demo gates Copy behind approval state and copies via the clipboard with a fallback", () => {
  assert.match(landing, /import \{ useState \} from "react"/);
  assert.match(landing, /const \[approved, setApproved\] = useState\(false\)/);
  assert.match(landing, /onClick=\{handleApprove\}/);
  assert.match(landing, /disabled=\{!approved\}/);
  assert.match(landing, /Copy unlocks after approval/);
  assert.match(landing, /Copy approved text/);
  assert.match(landing, /navigator\.clipboard\.writeText/);
  assert.match(landing, /execCommand\("copy"\)/);
  assert.match(landing, /Approved exactly as shown/);
  assert.match(landing, /onClick=\{handleStartOver\}>Start over</);
});

test("demo shows one Signal as a LinkedIn and X pair behind a toggle", () => {
  assert.match(landing, /aria-pressed=\{platform === "linkedin"\}/);
  assert.match(landing, /aria-pressed=\{platform === "x"\}/);
  assert.match(landing, /platform="x"/);
  assert.match(landing, /Privacy didn't become another setting\. It became an architecture decision\./);
});

test("every primary CTA uses one label and one destination", () => {
  const unified = landing.match(/>Capture your first Signal</g) ?? [];
  assert.equal(unified.length, 3);
  assert.doesNotMatch(landing, /Capture a Signal|Open SignalFlow Studio/);
  assert.doesNotMatch(landing, /href="\/plan"/);
});

test("replaced-tools line no longer claims a scheduler", () => {
  assert.doesNotMatch(landing, /scheduler/i);
  assert.match(landing, /a notes app, an AI chat and two post composers just to say one useful thing/);
});

test("system diagram section and its slogans are gone", () => {
  assert.doesNotMatch(landing, /styles\.systemSection/);
  assert.doesNotMatch(landing, /More than a post generator/);
  assert.doesNotMatch(landing, /Context becomes narrative/);
  assert.doesNotMatch(landing, /Automation everywhere except the judgment/);
  assert.match(landing, /SignalFlow does the middle work\. You make the call\./);
});

test("principles and closing headline use the plain product language", () => {
  assert.match(landing, /Starts from what happened/);
  assert.match(landing, /Drafts in your Voice/);
  assert.match(landing, /Nothing copyable until you approve the exact words/);
  assert.match(landing, /Write what happened\. Approve what you'd sign\./);
  assert.doesNotMatch(landing, /Surfaces judgment|Protects the boundary/);
});

test("theatre type has a 0.75rem floor and the demo sits nearer the fold", () => {
  assert.match(styles, /\.theatre\{margin-top:2rem\}/);
  assert.match(styles, /\.laneCaption[^{]*\{font-size:\.75rem\}/);
  assert.match(styles, /\.platformToggle button\{[^}]*font-size:\.75rem/);
});

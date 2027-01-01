# Launch Kit — GP1 Demo and Channel Drafts

> Status: **draft copy for the owner to review and post manually.**
>
> Everything in this kit demonstrates only the accepted browser-local
> Golden Path 1 (GP1) loop plus the installable PWA shell. Golden
> Path 2 remains in owner acceptance (see `GP2_ACCEPTANCE_RUNBOOK.md`
> and `acceptance/GOLDEN_PATH_2_OWNER_ACCEPTANCE.md`). Nothing here
> is posted automatically, and no draft below may be published until
> the pre-publish claim-check at the end of this file passes.
>
> Authority order for every claim: live runtime at the recorded
> deployed SHA → `CURRENT_EXECUTION_STATE.md` →
> `CAPABILITY_MATRIX.md`. If a draft disagrees with either document,
> fix the draft, never the truth documents.

## The one truthful wedge

SignalFlow Studio is an approval-first content operating system. The
demonstrated loop today is GP1: capture a Signal, let SignalFlow judge
whether it is worth saying, draft LinkedIn/X text in your explicit
Voice, check evidence and authenticity on the exact revision, approve
that exact revision in Today, then copy the exact approved text and
post it yourself. Your job stays judgment; everything between the
work and that judgment is SignalFlow's job. Silence — deciding a
Signal is not worth posting — is a valid outcome, not a failure.

The public acceptance ledger is part of the credibility story: GP1 is
accepted with evidence (`acceptance/GOLDEN_PATH_1_OWNER_ACCEPTANCE.md`),
and GP2 progress and blockers are recorded openly instead of marketed
early. Lead with that honesty. Do not lead with channel breadth: the
12-destination Studio builder is a retained compatibility path, not
the product center.

## 90-second GP1 demo script

Prerequisites (off-camera): an unlocked owner session, one configured
real model route, and an explicit Voice saved. Record at the deployed
SHA noted during the claim-check. Use a real, low-stakes Signal from
your own recent work — never a fabricated result.

| Time | On screen | Narration (say this, or close to it) |
| --- | --- | --- |
| 0:00–0:10 | Landing (`/`) → open Signals (`/signals`) | "I shipped something small today. Instead of stopping to write a post about it, I capture it as a Signal." |
| 0:10–0:25 | Type a thought, choose **Save thought**, then choose **Prepare for review** on the saved thought | "I save the thought in this browser. Then I ask SignalFlow whether it's worth sharing." |
| 0:25–0:40 | If SignalFlow asks you to choose a direction, open Plan. Otherwise, wait for **Review drafts** on the saved thought. | "SignalFlow can use a clear recommendation. When a direction needs my judgment, I can pick an angle or write my own." |
| 0:40–0:55 | LinkedIn/X drafts with evidence and authenticity notes | "Drafts are written against my saved Voice and checked for evidence and authenticity on this exact revision — not a vibe, a specific text." |
| 0:55–1:10 | Today (`/today`): read the exact revision; approve it (or request a change / reject) | "In Today I approve the exact visible revision. If I edit it, it needs my judgment again. Approval never means 'whatever is latest'." |
| 1:10–1:20 | Copy the exact approved text; paste it into LinkedIn or X yourself | "Then I copy the exact approved text and post it myself. SignalFlow prepared everything up to the judgment — I still press post." |
| 1:20–1:30 | PWA beat: installed app icon / standalone window opening on Today | "And it installs as a PWA, so review lives on my home screen. Same loop: capture, judge, approve, copy, post." |

If **Prepare for review** concludes the Signal is not worth posting,
show that instead and end early: "It talked me out of a weak post.
That is the product working." Never re-record until you get a more
exciting outcome, and never stage a GitHub-event automation moment —
that journey is still in acceptance and does not belong in this demo.

### PWA facts you may state

- Installable PWA (`frontend/public/manifest.webmanifest`): name
  "SignalFlow Studio", standalone display, `start_url` `/today`.
- Home-screen shortcuts: Review decisions (`/today`), Capture a
  Signal (`/signals`), Create a campaign (`/studio`).
- The service worker provides an offline shell only. API,
  owner-session, and model traffic always goes to the network and is
  never cached — do not describe offline drafting or offline AI.
- Android is served by this installable PWA. There is no separate
  store listing to link to; say "install from the browser", not
  "download the app".

## Shot list (current UI only)

Shoot or capture only what the deployed build at the recorded SHA
actually shows. No mockups, no roadmap screens, no cropped-out
warnings, no sped-up "automation" montage.

1. Landing hero at `/` with the visible entry into Signals.
2. Signals at `/signals`: **Save thought**, then **Prepare for review**
   on the saved thought.
3. **Review drafts** on the saved thought. If preparation asks for a
   direction first, show the angle choice in Plan.
4. A LinkedIn or X draft beside its evidence/authenticity notes.
5. Today at `/today`: the exact revision with Approve / Request
   change / Reject visible.
6. The copy action on the approved exact text, then your own manual
   paste into the destination composer (show your hand on the final
   step — that honesty is the point).
7. The installed PWA: home-screen icon and the standalone window
   opening on Today.

Do not shoot: GP2 readiness or trace panels as if they prove the
GitHub journey, any calendar/scheduling surface as a current
capability, connector settings as proof of production posting, or
any screen from a branch that is not the recorded deployed SHA.

## Canonical description and topics

Use verbatim from `DISCOVERABILITY.md` when a channel asks for a
one-line description or tags. Do not revive retired positioning.

Recommended description:

> Approval-first content operating system that turns meaningful work
> and connected signals into evidence-backed, reviewable
> communication.

Recommended website: https://signal-flow-studio.vercel.app/

Recommended topics:

```text
signalflow-studio
content-operating-system
content-operations
content-signals
approval-first
narrative-planning
creator-tools
developer-tools
github-integration
bring-your-own-ai
nextjs
open-source
local-first
```

Retired topics to remove wherever the owner controls metadata:
`autoposting`, `post-generator`, `gif-generator`, `fastapi`.
Changing GitHub About/topics is a manual owner-admin action; verify
it live afterward and never report it done from this file.

## Channel drafts (owner posts each one manually)

Rules for every draft:

- Replace `<FULL-DEPLOYED-SHA>` with the full SHA of the Production
  deployment you actually demoed (step 0 of the claim-check). Never
  substitute a branch name or PR number, and never publish a draft
  still containing the placeholder.
- Keep the Limitations paragraph with the draft it belongs to. If a
  channel forces a shorter format, link the full text instead of
  deleting the limitations.
- These drafts are copy for manual posting only. Pasting a draft
  into a channel is the owner's explicit act; nothing in this kit
  schedules, queues, or submits anything.

### Draft A — GitHub release notes

```text
SignalFlow Studio — GP1 approval-first loop (deployed SHA: <FULL-DEPLOYED-SHA>)

What you can do today: capture a Signal from your own work, click
Prepare for review, choose (or write) an angle, review LinkedIn/X
drafts checked for evidence and authenticity against your saved
Voice, approve the exact revision in Today, then copy the exact
approved text and post it yourself. The Studio also installs as a
PWA that opens on Today for review.

Try it: https://signal-flow-studio.vercel.app/ — start in Signals,
write one honest thought from today's work, and see whether
SignalFlow thinks it is worth saying at all. Sometimes the right
answer is "do not post", and it will tell you.

Limitations: Golden Path 2 (real GitHub event → automatic
opportunity and screenshot evidence → exact review) remains in
owner acceptance and is not part of this release claim. SignalFlow
does not post on your behalf; you copy the exact approved text and
post it yourself. Durable scheduling (GP3), cloud campaign sync,
accounts, and collaboration are not part of this release either.
Android is the installable PWA. Verify current truth in
docs/CURRENT_EXECUTION_STATE.md and docs/CAPABILITY_MATRIX.md at
this SHA before relying on any line above.
```

### Draft B — LinkedIn (owner voice; adapt the first line, keep Limitations)

```text
I kept finishing real work and then not posting about it, because
"what do I even say?" became a second job.

So I built my workflow around judgment instead. I capture a Signal —
one honest thought from the work. SignalFlow judges whether it is
worth saying, proposes angles, and drafts in my voice. I review the
exact revision, approve it, copy the exact text, and post it myself.

The part I trust most: it can talk me out of a weak post. Silence is
a valid outcome.

Demo build: <FULL-DEPLOYED-SHA>. Link in comments.

Limitations, plainly: the GitHub-event automation journey (GP2) is
still in my own acceptance process — what I am showing you is the
manual Signal loop (GP1) that I have actually accepted. Nothing
posts itself; I copy and post by hand. Scheduling, sync, and team
accounts do not exist in this build yet. I would rather show you the
ledger than a roadmap dressed as a feature.
```

### Draft C — X (thread; post each part yourself, in order)

```text
1/ I stopped asking "what should I post?" and started capturing
Signals instead: one honest thought from the work I already did.

2/ Prepare for review → SignalFlow judges if it is worth saying →
I pick the angle → drafts checked for evidence + authenticity in my
voice → I approve the exact revision in Today.

3/ Then I copy the exact approved text and post it myself. My job
is the judgment. Everything before it is the tool's job. (This
thread included.)

4/ Installs as a PWA that opens on my review queue. Demo build:
<FULL-DEPLOYED-SHA>.

5/ Limitations: GP2 (GitHub event → automatic opportunity +
screenshot) is still in my acceptance ledger, not in this demo.
No self-posting, no scheduling, no sync/accounts yet. GP1 manual
loop only — because that is the part with evidence.
```

### Draft D — Hacker News (Show HN)

```text
Show HN: SignalFlow Studio — approval-first content OS (GP1 loop, PWA)

I built SignalFlow for one person first (me): a developer who ships
work and does not want posting about it to become a second job.

The accepted loop today: capture a Signal (a thought/lesson/release
note) → Prepare for review judges whether it is worth saying at all
→ pick or write an angle → LinkedIn/X drafts against an explicit
saved Voice with evidence/authenticity checks on the exact revision
→ approve that exact revision in Today → copy the exact text and
post it yourself. Approval binds the visible revision; edits demand
judgment again. It also installs as a PWA (offline shell only; API
and model traffic are never cached).

Repo + live build (<FULL-DEPLOYED-SHA>) linked below. The
acceptance ledgers in docs/acceptance/ are public, including what
is blocked and why. Feedback I want: where does the
"is this worth saying?" judgment feel wrong to you?

Limitations: GP2 — real GitHub event → automatic opportunity and
bounded screenshot → exact review — is built but still in owner
acceptance; I am not claiming it here. There is no posting on your
behalf, no durable scheduling (GP3), and no cloud campaign sync,
accounts, or collaboration in this build. Connected-source records
exist where configured, which is weaker than acceptance — the
capability matrix in the repo keeps those separate, and so should
your mental model.
```

### Draft E — Product Hunt

```text
Name: SignalFlow Studio
Tagline: You do the work. SignalFlow brings you the exact draft to judge.
Build shown: <FULL-DEPLOYED-SHA>

SignalFlow turns one honest Signal from your work into a reviewable
LinkedIn/X draft: Prepare for review decides whether it is worth
saying, you choose the angle, evidence and authenticity checks run
on the exact revision, and you approve that exact text in Today
before you copy it and post it yourself. Install it as a PWA and
your review queue lives on your home screen.

First comment (maker): I am one builder dogfooding this daily. The
feature I am proudest of is the refusal: when a Signal is weak,
SignalFlow says "do not post" and explains why. Try to get talked
out of a post — then tell me if it was right.

Limitations: today's launch is the GP1 manual Signal loop only.
The GitHub-event journey (GP2) remains in owner acceptance.
SignalFlow does not post for you, and scheduling (GP3), sync, and
accounts are future work, not launch features. "Coming soon" would
be dishonest here; the public ledger shows exactly what is left.
```

### Draft F — Reddit (adapt to the subreddit's self-promo rules first)

```text
Title: I made my posting workflow start with "is this worth saying?" instead of a blank composer

Context: solo dev, built this for myself first. The loop I actually
use: capture a Signal from today's work → Prepare for review →
choose an angle → draft in my saved voice with evidence checks →
approve the exact revision → copy the exact text → I post it by
hand. Demo build <FULL-DEPLOYED-SHA>; happy to answer how the
exact-revision approval and the "do not post" judgment work.

Limitations up front, because this sub will ask: the automated
GitHub-event path (GP2) is still in my acceptance process — this
post is only about the manual GP1 loop plus the installable PWA.
Nothing posts itself. No scheduler, no sync, no accounts yet. If
that makes it not for you today, I get it; the repo's capability
matrix says the same thing in table form.
```

Read the target community's promotion rules before using Draft F,
disclose that you built SignalFlow, and do not post the same text to
multiple communities unchanged.

## Pre-publish claim-check (required, every time)

Do not publish, record, or submit anything from this kit until each
box passes. If a box cannot pass, fix the copy or do not publish.

- [ ] Recorded the exact Production deployment SHA being demoed
      (Vercel deployment identity, not a branch or PR) and replaced
      every `<FULL-DEPLOYED-SHA>` placeholder.
- [ ] Re-read `docs/CURRENT_EXECUTION_STATE.md` at that SHA:
      GP1/GP2/GP3 status lines still match every draft verbatim in
      meaning (GP1 accepted; GP2 active, in acceptance; GP3 not
      accepted end to end).
- [ ] Re-read `docs/CAPABILITY_MATRIX.md` rows touched by the copy
      (GP2, GP3, media/capture, connectors, sync/accounts) and
      confirmed nothing is described beyond its row.
- [ ] Confirmed each draft still carries its Limitations paragraph
      covering: GP2 in acceptance; owner copies and posts manually;
      scheduling, sync, and accounts not included.
- [ ] Searched the final copy for claims this kit never makes and
      removed any that crept in during editing: accepted GP2
      journey, posting without the owner, shipped scheduling,
      cloud sync/accounts/billing, a store app for Android, live
      screenshot or inference proof without probe evidence,
      production equality with an undeployed SHA, channel breadth
      as the headline, and any user/revenue numbers.
- [ ] Verified every screenshot/clip against the shot list: current
      UI at the recorded SHA only, warnings visible, no roadmap
      surfaces presented as current.
- [ ] Verified description and topics match the canonical block
      above (source: `DISCOVERABILITY.md`).
- [ ] First-person usage claims in the drafts are literally true
      or deleted: the "(This thread included.)" line stays only if
      that exact thread was produced through SignalFlow, and
      "dogfooding this daily" stays only if the maker used it
      that day. Verbatim templates do not make usage claims true.
- [ ] Read the final text once as a skeptic: could a reader believe
      SignalFlow will post, schedule, or sync for them today? If
      yes, rewrite until the answer is clearly no.

When in doubt, link the evidence instead of strengthening the claim:
`docs/acceptance/GOLDEN_PATH_1_OWNER_ACCEPTANCE.md` for what GP1
proved, `docs/acceptance/GOLDEN_PATH_2_OWNER_ACCEPTANCE.md` for what
GP2 still owes, and `GP2_ACCEPTANCE_RUNBOOK.md` for how that debt
gets paid.

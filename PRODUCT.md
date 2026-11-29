# SignalFlow Studio — Product Context

> Captured 2026-11-29 from `README.md`, `docs/PRODUCT_VISION.md`,
> `docs/CAPABILITY_MATRIX.md`, and the owner's GP1-first direction.
> If this file and the capability matrix disagree, the matrix wins.

## One line

An approval-first content operating system: you do the work, SignalFlow
finds what is worth saying, drafts it in your voice, and brings you the
exact revision to approve, change, or reject.

## Who it is for

One builder first (the owner): a developer/founder who ships real work
and does not want posting about it to become a second job. Broader
creators, maintainers, DevRel, and small teams come later, in that order.

## The core loop (Golden Path 1 — accepted, browser-local)

```text
Capture a Signal (a thought, lesson, release, event)
  → SignalFlow judges whether it is worth saying (silence is valid)
  → pick or write the story angle
  → LinkedIn/X drafts written against your explicit Voice
  → evidence + authenticity checks on the exact revision
  → you approve, request a change, or reject in Today
  → copy the exact approved text and post it yourself
  → SignalFlow remembers what was approved and learns from corrections
```

Success looks like: one thought becomes one approvable draft with no
taxonomy exam, no provider setup in the middle of the flow, and no
screen the user must decode before they can act.

## Principles

- The user's job is judgment. Everything between the work and that
  judgment is SignalFlow's job.
- Not every Signal deserves content. Not every draft deserves approval.
- Approval binds the exact visible revision. Edits require judgment again.
- Upload never equals permission to publish. Originals stay immutable.
- Identity and explicit boundaries outrank engagement and learned style.
- Nothing publishes without the owner. No unreviewed autoposting.
- Truth over optimism: planned is not coded, coded is not configured,
  configured is not accepted. `/api/capabilities` is the live contract.

## Surfaces and modes

- Landing (`/`) — Persuade. One job: get a first Signal captured.
- Today, Signals, Plan, Studio, Voice, Library, Connections, Settings —
  Operate. Calm decision room; scanability and recovery beat expression.
- Legal/docs — Read.

## Current truth (do not overclaim)

- GP1 manual loop works end-to-end in the browser with a configured
  model route and an unlocked owner session.
- GP2 (GitHub event → automatic opportunity + screenshot) is built but
  not owner-accepted; it must not be sold as working.
- Durable scheduling/publishing (GP3), carousels, video editing, image
  generation, accounts, sync, billing, and a native mobile app do not
  exist yet. Android is served as an installable PWA.
- The manual Studio campaign builder (12 destinations) is a retained
  compatibility path, not the product center.

## Non-goals for now

Canva/Premiere replacements, dozens of networks, generic analytics,
team collaboration, or any UI that makes the owner grade the system's
internal scores before seeing a draft.

"use client";

import { useState } from "react";
import BrandMark from "./BrandMark";
import PlatformIcon from "./PlatformIcon";
import styles from "./LandingPage.module.css";

const FLOW = [
  ["Capture", "Write down a thought, lesson, or milestone. That note is a Signal, saved with what happened."],
  ["Shape", "SignalFlow checks whether the Signal is worth saying out loud, and suggests a direction."],
  ["Create", "The Signal becomes a LinkedIn draft and an X draft written in your Voice."],
  ["Review", "You see the exact words before anything is copyable. Approve them, ask for a change, or reject them. Silence remains a valid outcome."],
  ["Copy", "Approval unlocks the exact text. Copy it and post it yourself — SignalFlow never posts for you."],
];

const PRINCIPLES = [
  ["Starts from what happened", "No blank-page ritual. SignalFlow begins with a real thought, lesson, or milestone from your work."],
  ["Drafts in your Voice", "SignalFlow drafts LinkedIn and X posts the way you write, not in a generic content voice."],
  ["Nothing copyable until you approve the exact words", "You read the exact words first. Only your approval unlocks the copy button — and you post it yourself."],
];

const EXAMPLE_DRAFTS = {
  linkedin: [
    "Privacy did not become another setting. It became an architectural boundary.",
    "That changed how the system is allowed to fail — protected context now fails closed instead of silently falling back.",
  ],
  x: [
    "Privacy didn't become another setting. It became an architecture decision.",
    "Protected context now fails closed instead of silently falling back. That is the whole point.",
  ],
};

function Arrow() {
  return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 10h12M11 5.5 15.5 10 11 14.5" /></svg>;
}

function ProductTheatre() {
  const [platform, setPlatform] = useState("linkedin");
  const [approved, setApproved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const draftParagraphs = EXAMPLE_DRAFTS[platform];

  const choosePlatform = (next) => {
    setPlatform(next);
    setApproved(false);
    setCopied(false);
    setCopyFailed(false);
  };

  const handleApprove = () => {
    setApproved(true);
    setCopied(false);
    setCopyFailed(false);
  };

  const handleStartOver = () => {
    setApproved(false);
    setCopied(false);
    setCopyFailed(false);
  };

  const handleCopy = async () => {
    const text = draftParagraphs.join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      try {
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(area);
        setCopied(Boolean(ok));
        setCopyFailed(!ok);
      } catch {
        setCopied(false);
        setCopyFailed(true);
      }
    }
  };
  return (
    <div className={styles.theatre} aria-label="Worked example: a Signal becomes LinkedIn and X drafts you approve before copying">
      <div className={styles.theatreBar}>
        <div><img src="/icon.svg" alt="" aria-hidden="true" /><span>SignalFlow</span><i>Worked example — try the approval step</i></div>
        <small>Signal, drafts, approval, copy</small>
      </div>

      <div className={styles.theatreBody}>
        <section className={styles.sourceLane}>
          <div className={styles.laneLabel}><span>01</span><b>Real work</b></div>
          <article className={`${styles.manualEvent} ${styles.sourceEvent}`}>
            <div className={styles.eventTop}><span className={styles.noteDot}>✦</span><b>Thought</b><small>just now</small></div>
            <strong>&ldquo;This was bigger than a settings change.&rdquo;</strong>
            <p>A quick observation becomes a Signal, not another task to manage.</p>
            <div className={styles.eventMeta}><span>written by you</span><span>saved as a Signal</span></div>
          </article>
          <article className={styles.sourceEvent}>
            <div className={styles.eventTop}><span className={styles.githubDot}>G</span><b>GitHub</b><small>example event</small></div>
            <strong>Privacy boundaries shipped</strong>
            <p>Architecture changed so protected context can never silently downgrade.</p>
            <div className={styles.eventMeta}><span>release</span><span>evidence linked</span></div>
            <span className={styles.githubBadge}>GitHub capture — in testing, not needed for your first Signal</span>
          </article>
          <span className={styles.laneCaption}>Start with a note you write yourself</span>
        </section>

        <div className={styles.signalBridge} aria-hidden="true">
          <span /><span /><span />
          <div><img src="/icon.svg" alt="" /></div>
        </div>

        <section className={styles.storyLane}>
          <div className={styles.laneLabel}><span>02</span><b>SignalFlow</b></div>
          <article className={styles.opportunityCard}>
            <div className={styles.opportunityTop}><span>Story opportunity</span></div>
            <h3>Privacy became an architecture decision, not another setting.</h3>
            <p>Turn the implementation into a product principle: privacy should fail closed by design.</p>
            <div className={styles.storySignals}>
              <span>Written from the Signal on the left · In your Voice</span>
              
              
            </div>
          </article>
          <div className={styles.angleStrip}><span>Selected direction</span><b>Explain the decision, not the feature.</b></div>
          <span className={styles.laneCaption}>SignalFlow drafts from the Signal on the left</span>
        </section>

        <div className={styles.outputBridge} aria-hidden="true"><span /><b>ready</b></div>

        <section className={styles.reviewLane}>
          <div className={styles.laneLabel}><span>03</span><b>Your judgment</b></div>
          <article className={styles.draftCard}>
            <div className={styles.draftTop}>
              <div className={styles.platformToggle} role="group" aria-label="Choose draft platform">
                <button type="button" aria-pressed={platform === "linkedin"} onClick={() => choosePlatform("linkedin")}><PlatformIcon platform="linkedin" size={16} branded /> LinkedIn</button>
                <button type="button" aria-pressed={platform === "x"} onClick={() => choosePlatform("x")}><PlatformIcon platform="x" size={16} branded /> X</button>
              </div>
              <small>Example draft</small>
            </div>
            {draftParagraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            
            
          </article>
          <div className={styles.reviewAction}>
            <div><span>{approved ? "Approved exactly as shown" : "Exact words"}</span><small>{approved ? "Copy is unlocked for this draft" : "Changes require approval again"}</small></div>
            <button type="button" onClick={handleStartOver}>Start over</button>
            <button type="button" onClick={handleApprove} disabled={approved}>{approved ? "Approved" : "Approve"}</button>
            <button type="button" onClick={handleCopy} disabled={!approved}>{approved ? (copied ? "Copied" : "Copy approved text") : "Copy unlocks after approval"}</button>
          </div>
          {copyFailed ? <span className={styles.copyHint}>Copy did not work here — select the draft text above and copy it manually.</span> : null}
          <span className={styles.laneCaption}>You decide. Nothing posts itself.</span>
        </section>
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className={styles.page} id="top">
      <header className={styles.header}>
        <a className={styles.brand} href="#top"><BrandMark tone="dark" /></a>
        <nav aria-label="Public navigation"><a href="#why">Why SignalFlow</a><a href="#flow">How it works</a><a href="#control">Control</a></nav>
        <a className={styles.openButton} href="/signals">Capture your first Signal</a>
      </header>

      <main id="main-content">
        <section className={styles.hero}>

          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>For builders who ship more than they post</span>
            <h1>Turn one thing you learned this week into a LinkedIn and X post you'd actually sign.</h1>
            <p>Write a thought, lesson, or milestone — that's a Signal. SignalFlow drafts both posts in your voice and shows you the exact words. Nothing is copyable until you approve it, and nothing auto-posts: you copy the approved text and post it yourself.</p>
            <div className={styles.heroActions}>
              <a href="/signals">Capture your first Signal</a>
              <a href="#why">See what makes it different</a>
            </div>
            <p className={styles.heroMicrocopy}>Saves in this browser. Drafts need your private owner key. No account, no auto-posting.</p>
            <div className={styles.heroProof}>
              <span>1 Signal → LinkedIn + X drafts</span>
              <span>Approve the exact words first</span>
              <span>You copy and post it yourself</span>
            </div>
          </div>
          <ProductTheatre />
          <p className={styles.exampleCaption}>Example only. In Studio, SignalFlow writes this from your Signal and your Voice. <a href="/signals">Try it with your own thought →</a></p>
        </section>

        <section className={styles.statementSection} id="why">
          <div className={styles.statementLead}>
            <span>The idea</span>
            <h2>Content should come from the work, not sit beside it as another job.</h2>
          </div>
          <div className={styles.statementCompare}>
            <div><small>Most content tools start here</small><p>“What do you want to post today?”</p></div>
            <div className={styles.compareArrow}><Arrow /></div>
            <div><small>SignalFlow starts here</small><p>“What happened in your work that is actually worth saying?”</p></div>
          </div>
        </section>

        <section className={styles.flowSection} id="flow">
          <div className={styles.sectionHeader}>
            <div><span>How it works</span><h2>From a moment in your work to words you'd sign.</h2></div>
            <p>You should not have to move context between a notes app, an AI chat and two post composers just to say one useful thing.</p>
          </div>
          <div className={styles.flowRail}>
            {FLOW.map(([title, body], index) => (
              <article key={title} className={index === 3 ? styles.flowActive : ""}>
                <div><span>{String(index + 1).padStart(2, "0")}</span><i /></div>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </section>

        

        <section className={styles.controlSection} id="control">
          <div className={styles.sectionHeader}>
            <div><span>Human control</span><h2>SignalFlow does the middle work. You make the call.</h2></div>
            <p>SignalFlow drafts and prepares. Nothing is copyable until you approve the exact words, and posting stays in your hands.</p>
          </div>
          <div className={styles.principleGrid}>
            {PRINCIPLES.map(([title, body], index) => <article key={title}><span>{String(index + 1).padStart(2, "0")}</span><h3>{title}</h3><p>{body}</p></article>)}
          </div>
        </section>

        <section className={styles.finalSection}>
          <div>
            <span>Start with one Signal</span>
            <h2>Write what happened. Approve what you'd sign.</h2>
          </div>
          <a href="/signals">Capture your first Signal</a>
        </section>
      </main>

      <footer><BrandMark tone="dark" compact /><span>Signal to story to judgment.</span><a href="/today">Returning? Open Today</a></footer>
    </div>
  );
}

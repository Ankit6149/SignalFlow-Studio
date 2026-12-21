"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import BrandMark from "./BrandMark";
import GithubSourceConnectionPanel from "./GithubSourceConnectionPanel";
import Gp2ReadinessPanel from "./Gp2ReadinessPanel";
import Gp2TracePanel from "./Gp2TracePanel";
import OwnerSessionUnlockPanel from "./OwnerSessionUnlockPanel";
import styles from "./WorkspaceShell.module.css";


const NAV_GROUPS = [
  { label: null, items: [
    { id: "signals", label: "Signals", href: "/signals", status: "available" },
    { id: "today", label: "Today", href: "/today", status: "available" },
    { id: "library", label: "Library", href: "/library", status: "available" },
  ]},
  { label: "More tools", items: [
    { id: "plan", label: "Plan", href: "/plan", status: "available" },
    { id: "create", label: "Create", href: "/studio", status: "available" },
    { id: "voice", label: "Voice", href: "/voice", status: "available" },
    { id: "connections", label: "Connections", href: "/connections", status: "available" },
    { id: "settings", label: "Settings", href: "/settings", status: "available" },
  ]},
];

function Glyph({ id }) {
  const paths = {
    today: "M5 6.5h14M7 3.5v5M17 3.5v5M5.5 6.5h13v13h-13zM9 11h2M14 11h2M9 15h2M14 15h2",
    signals: "M4 16c3-6 5-3 8-9s5-1 8-4M4 20h16",
    plan: "M5 5h14M5 12h9M5 19h6M17 11l2 2-4 4",
    create: "M5 18.5 6.1 14l8.7-8.7 3.9 3.9-8.7 8.7L5 18.5ZM13.7 6.4l3.9 3.9M5 18.5l4.4-1.1",
    library: "M5 4.5h4v15H5zM10.5 4.5h4v15h-4zM16 5.5l3 13.2-3.2.8-3-13.2z",
    connections: "M8 8.5 5.5 11a3.5 3.5 0 0 0 5 5l2.5-2.5M16 15.5l2.5-2.5a3.5 3.5 0 0 0-5-5L11 10.5M9 15l6-6",
    voice: "M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3ZM6 11.5a6 6 0 0 0 12 0M12 17.5v3",
    settings: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM19 12l2-1-2-3-2.2.4-1.5-1.5.4-2.2-3-2-1 2-2.2-.4-1.5 1.5.4 2.2-2 1 2 3 2.2-.4 1.5 1.5-.4 2.2 3 2 1-2 2.2.4 1.5-1.5z",
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[id]} /></svg>;
}


export default function WorkspaceShell({ activeItem, children, onNavigate, statusLabel = "Ready", statusTone = "ready", contextLabel = "Owner workspace", showOwnerPanel = true }) {
  const [open, setOpen] = useState(false);

  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);
  const restoreMenuFocus = useRef(false);

  function closeNavigation() {
    restoreMenuFocus.current = true;
    setOpen(false);
  }

  useEffect(() => {
    if (!open) {
      if (restoreMenuFocus.current) {
        restoreMenuFocus.current = false;
        menuButtonRef.current?.focus();
      }
      return;
    }

    closeButtonRef.current?.focus();
    const mobile = window.matchMedia("(max-width: 980px)");
    const closeOnDesktop = () => {
      if (!mobile.matches) setOpen(false);
    };
    mobile.addEventListener("change", closeOnDesktop);
    return () => mobile.removeEventListener("change", closeOnDesktop);
  }, [open]);

  function handleNavigationKey(event) {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeNavigation();
      return;
    }
    if (event.key !== "Tab") return;

    const controls = Array.from(event.currentTarget.querySelectorAll("a[href], button:not(:disabled), summary"))
      .filter((element) => {
        const collapsed = element.closest("details:not([open])");
        return element.getClientRects().length > 0 && (!collapsed || collapsed.firstElementChild === element);
      });
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  function navItem(item) {
    const active = activeItem === item.id;
    const content = <><span className={styles.navIcon}><Glyph id={item.id} /></span><span>{item.label}</span></>;
    if (onNavigate?.[item.id]) {
      return (
        <button
          key={item.id}
          type="button"
          className={`${styles.navItem} ${active ? styles.navItemActive : ""}`}
          aria-current={active ? "page" : undefined}
          onClick={() => { setOpen(false); onNavigate[item.id](); }}
        >
          {content}
        </button>
      );
    }
    return (
      <Link
        key={item.id}
        href={item.href}
        className={`${styles.navItem} ${active ? styles.navItemActive : ""}`}
        aria-current={active ? "page" : undefined}
        onClick={() => setOpen(false)}
      >
        {content}
      </Link>
    );
  }

  return (
    <div className={`app-shell ${styles.shell}`} data-workspace-route={activeItem || "unknown"}>
      <a className={styles.skipLink} href="#workspace-content" tabIndex={open ? -1 : undefined}>Skip to workspace</a>
      <header className={styles.mobileHeader} inert={open}>
        <Link href="/" className={styles.mobileBrand}><BrandMark tone="dark" /></Link>
        <button
          type="button"
          className={styles.menuButton}
          ref={menuButtonRef}
          onClick={() => setOpen(true)}
          aria-label="Menu, workspace navigation"
          aria-expanded={open}
          aria-controls="workspace-primary-navigation"
        ><span /><span /><b>Menu</b></button>
      </header>
      {open && <div className={styles.backdrop} aria-hidden="true" onClick={closeNavigation} />}

      <aside
        id="workspace-primary-navigation"
        className={`${styles.rail} ${open ? styles.railOpen : ""}`}
        role={open ? "dialog" : undefined}
        aria-modal={open || undefined}
        aria-label={open ? "Workspace navigation" : undefined}
        onKeyDown={handleNavigationKey}
      >
        {open && <button type="button" className={styles.closeButton} ref={closeButtonRef} onClick={closeNavigation}>Close navigation</button>}
        <div className={styles.railTop}>
          <Link href="/" className={styles.brandLink}><BrandMark tone="dark" /></Link>
          <div className={styles.contextBlock}><span>{contextLabel}</span></div>
        </div>
        <nav className={styles.navigation} aria-label="SignalFlow workspace">
          <div className={styles.navGroup}><div>{NAV_GROUPS[0].items.map(navItem)}</div></div>
          <details className={styles.navGroup} open={NAV_GROUPS[1].items.some((item) => item.id === activeItem) || undefined}>
            <summary>{NAV_GROUPS[1].label}</summary>
            <div>{NAV_GROUPS[1].items.map(navItem)}</div>
          </details>
        </nav>
        <div className={styles.railFooter}>{statusLabel && <div className={styles.statusLine} data-tone={statusTone}><i /><span>{statusLabel}</span></div>}</div>
      </aside>

      <div className={styles.mainColumn} inert={open}>
        <main id="workspace-content" tabIndex={-1} className={styles.workspaceCanvas}>
          {activeItem === "today" && showOwnerPanel && (
            <OwnerSessionUnlockPanel
              title="Unlock Today to see connected work."
              description="Work saved in this browser stays usable, but GitHub-connected opportunities and reviews need your private owner session. Unlock here and continue on the same page."
            />
          )}
          {activeItem === "plan" && (<OwnerSessionUnlockPanel title="Unlock to let SignalFlow prepare work for you." description="Saving a Signal in this browser works without unlocking. Finding ideas, planning, and writing drafts use your private owner session — unlock here and continue on the same page." />)}
          {activeItem === "create" && (<OwnerSessionUnlockPanel title="Unlock to let SignalFlow write drafts for you." description="You can write your brief now. Writing drafts uses the workspace model, which needs your private owner session — unlock here and continue on the same page. Or add your own temporary API key in step 2." hint="Only for writing drafts — your brief saves here now." />)}
          {activeItem === "connections" && <GithubSourceConnectionPanel />}
          {children}
          {activeItem === "connections" && (<section className={styles.automationHealth} aria-labelledby="automation-health-title"><h2 id="automation-health-title">GitHub automation health</h2><p>Readiness checks, blocked-work recovery, and a read-only trace for one exact GitHub event.</p><Gp2ReadinessPanel /><Gp2TracePanel /></section>)}
        </main>
      </div>
    </div>
  );
}

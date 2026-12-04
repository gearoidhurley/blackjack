import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { hashFor, PAGES, type Page } from "../pages";

/**
 * The page title doubles as the menu: tap "≡ Blackjack" (or "≡ Drills"…) to
 * switch between the table, the drills and the simulator.
 */
export function SiteMenu({ current }: { current: Page }) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const title =
    current === "table"
      ? "Blackjack"
      : PAGES.find((p) => p.id === current)!.name;

  return (
    <>
      <button
        className="site-menu-button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`${title}: open menu`}
      >
        <span className="site-menu-icon" aria-hidden="true">
          ≡
        </span>
        {title}
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className="site-menu"
          aria-label="Menu"
          onClose={() => setOpen(false)}
          onClick={(e) => e.target === dialog.current && setOpen(false)}
        >
          <nav>
            <ul>
              {PAGES.map((p) => (
                <li key={p.id}>
                  <a
                    href={hashFor(p.id)}
                    className={p.id === current ? "current" : ""}
                    aria-current={p.id === current ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    <strong>{p.name}</strong>
                    <span>{p.hint}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </dialog>,
        document.body,
      )}
    </>
  );
}

import type { ReactNode } from 'react';
import { SiteMenu } from '../components/SiteMenu';
import type { Page } from '../pages';

/** A page around a game: its start screen and its result. */
export function ModePage({ page, children }: { page: Page; children: ReactNode }) {
  return (
    <div className="page">
      <header className="topbar">
        <h1>
          <SiteMenu current={page} />
        </h1>
        <a className="pill-button link-button" href="#">
          ← Table
        </a>
      </header>
      <main className="page-body mode-page">{children}</main>
    </div>
  );
}

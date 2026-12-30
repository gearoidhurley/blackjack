import type { ReactNode } from 'react';

/** A screen with a title and a way back. */
export function Page({ title, back = '#', children }: { title: string; back?: string; children: ReactNode }) {
  return (
    <div className="page">
      <header className="top">
        <a className="back" href={back} aria-label="Back">
          ←
        </a>
        <h1>{title}</h1>
      </header>
      <main>{children}</main>
    </div>
  );
}

/** Where the charts came from. The first chart's license requires this credit. */
export function ChartCredit() {
  return (
    <p className="credit">
      The charts are approximations, not perfect play. Ranges:{' '}
      <a href="https://github.com/a-hanamoto/leakproof-preflop-ranges">Leakproof 6max-100bb-norake 1.0.0</a>,{' '}
      <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, simplified. Opening hands are also compared with{' '}
      <a href="https://github.com/cpunk7385-sys/preflop-ranges">a second chart</a>.
    </p>
  );
}

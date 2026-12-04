import { useState } from 'react';
import { currentDevice, dismissHint, hintDismissed, shouldShowInstallHint } from '../installHint';

/** A one-time tip on iPhone/iPad: how to put the app on the home screen. */
export function InstallHint() {
  const [show, setShow] = useState(() => shouldShowInstallHint(currentDevice(), hintDismissed()));
  if (!show) return null;
  const close = () => {
    dismissHint();
    setShow(false);
  };
  return (
    <div className="install-hint-backdrop">
      <aside className="install-hint" role="dialog" aria-modal="true" aria-labelledby="install-hint-title">
        <h2 id="install-hint-title">Put Blackjack on your home screen</h2>
        <InstallSteps />
        <p className="install-hint-note">It opens full screen, without the browser bars, and works offline.</p>
        <button className="btn primary" onClick={close} autoFocus>
          Got it
        </button>
      </aside>
    </div>
  );
}

/** The two steps, with Safari's Share icon. */
export function InstallSteps() {
  return (
    <ol className="install-steps">
      <li>
        Tap{' '}
        <svg className="share-icon" viewBox="0 0 20 24" aria-label="Share" role="img">
          <path
            d="M10 2v13M5.5 6.5 10 2l4.5 4.5M6 10H3v12h14V10h-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>{' '}
        <strong>Share</strong> in Safari’s toolbar.
      </li>
      <li>
        Choose <strong>Add to Home Screen</strong>.
      </li>
    </ol>
  );
}

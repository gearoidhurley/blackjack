// When to show the "Add to Home Screen" hint: on an iPhone or iPad, not
// already opened from the home screen, and not dismissed before. (iPhones
// have no install button, so people need telling where it is.)
import { browserStorage, readJsonObject, writeJson, type ReadStorage, type WriteStorage } from '../storage';

export const INSTALL_HINT_KEY = 'blackjack.installHint.v1';

export interface DeviceInfo {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  /** Opened from the home screen (full screen, no browser bars). */
  standalone: boolean;
}

/** iPhone, iPod or iPad (newer iPads say they're Macs, but Macs have no touch screen). */
export function isAppleMobile(d: DeviceInfo): boolean {
  return /iPhone|iPad|iPod/.test(d.userAgent) || (d.platform === 'MacIntel' && d.maxTouchPoints > 1);
}

export function shouldShowInstallHint(d: DeviceInfo, dismissed: boolean): boolean {
  return !dismissed && !d.standalone && isAppleMobile(d);
}

export function currentDevice(): DeviceInfo {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    userAgent: nav.userAgent,
    platform: nav.platform ?? '',
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    standalone: nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true,
  };
}

export function hintDismissed(storage: ReadStorage | undefined = browserStorage()): boolean {
  return readJsonObject(INSTALL_HINT_KEY, storage)?.dismissed === true;
}

export function dismissHint(storage: WriteStorage | undefined = browserStorage()): void {
  writeJson(INSTALL_HINT_KEY, { dismissed: true }, storage);
}

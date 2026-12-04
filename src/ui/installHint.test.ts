import { describe, expect, it } from 'vitest';
import { dismissHint, hintDismissed, isAppleMobile, shouldShowInstallHint, type DeviceInfo } from './installHint';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const device = (patch: Partial<DeviceInfo>): DeviceInfo => ({
  userAgent: IPHONE,
  platform: 'iPhone',
  maxTouchPoints: 5,
  standalone: false,
  ...patch,
});

describe('install hint', () => {
  it('shows on an iPhone or iPad in the browser, until dismissed', () => {
    expect(shouldShowInstallHint(device({}), false)).toBe(true);
    expect(shouldShowInstallHint(device({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 5 }), false)).toBe(true); // iPad
    expect(shouldShowInstallHint(device({}), true)).toBe(false);
  });

  it('never shows once installed, or on other devices', () => {
    expect(shouldShowInstallHint(device({ standalone: true }), false)).toBe(false);
    expect(isAppleMobile(device({ userAgent: MAC, platform: 'MacIntel', maxTouchPoints: 0 }))).toBe(false); // a Mac
    expect(isAppleMobile(device({ userAgent: ANDROID, platform: 'Linux armv8l' }))).toBe(false);
  });

  it('remembers being dismissed', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    expect(hintDismissed(storage)).toBe(false);
    dismissHint(storage);
    expect(hintDismissed(storage)).toBe(true);
  });
});

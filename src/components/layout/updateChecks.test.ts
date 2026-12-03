import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scheduleUpdateChecks } from './updateChecks';

function setVisibility(state: DocumentVisibilityState) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('scheduleUpdateChecks', () => {
  const update = vi.fn<() => Promise<ServiceWorkerRegistration>>();
  let stop: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    // Rejects as it does offline; an unhandled rejection would fail the run.
    update.mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
    stop = scheduleUpdateChecks({ update });
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('checks when the app becomes visible, not when it is hidden', () => {
    setVisibility('hidden');
    expect(update).not.toHaveBeenCalled();
    setVisibility('visible');
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('checks when the app comes back online and every hour', () => {
    window.dispatchEvent(new Event('online'));
    expect(update).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('stops checking after cleanup', () => {
    stop();
    window.dispatchEvent(new Event('online'));
    setVisibility('visible');
    vi.advanceTimersByTime(60 * 60 * 1000);
    expect(update).not.toHaveBeenCalled();
  });
});

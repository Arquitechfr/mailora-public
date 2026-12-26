import { sleep } from 'n8n-workflow';

/**
 * n8n does not let community nodes set timers of their own. The bundled SDK
 * waits between two attempts with this one, made of the n8n helper.
 */
interface Timer {
  cancelled: boolean;
}

export function setTimeout(callback: () => void, delay = 0): Timer {
  const timer: Timer = { cancelled: false };
  void sleep(delay).then(() => {
    if (!timer.cancelled) callback();
  });
  return timer;
}

export function clearTimeout(timer: Timer | undefined): void {
  if (timer) timer.cancelled = true;
}

/** What the bundled packages find in place of `globalThis`, which n8n keeps for itself. */
export const n8nGlobals = { crypto, fetch, setTimeout };

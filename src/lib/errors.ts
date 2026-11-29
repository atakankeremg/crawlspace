import { AIError } from 'firebase/ai';

/** Turns AI and network failures into a sentence a technician can act on. */
export function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (e instanceof Error && e.name === 'OnDeviceOnlyError') return `${msg} Download Gemini Nano, or choose Hybrid in Settings.`;
  const status = e instanceof AIError ? e.customErrorData?.status : undefined;
  if (!navigator.onLine || /Failed to fetch|NetworkError|network-request-failed/i.test(msg) || (e instanceof AIError && e.code === 'fetch-error' && !status)) {
    return 'No connection, and no on-device model is available for this step. It will work again when you are online.';
  }
  if (status === 429) return 'The cloud model is busy right now. Try again in a minute.';
  if (status === 401 || status === 403) return 'The cloud model refused the request (app verification failed). Reload the page and try again.';
  if (status) return `The cloud model returned an error (${status}). Try again in a moment.`;
  if (/on-device|ONLY_ON_DEVICE|not available on device|LanguageModel/i.test(msg)) {
    return 'The on-device model is not available. Download Gemini Nano from the sidebar, or switch AI mode in Settings.';
  }
  console.error('[crawlspace]', e);
  return 'Something went wrong. Please try again.';
}

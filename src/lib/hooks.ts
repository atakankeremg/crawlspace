import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { onDeviceSpeech, type SpeechAvailability } from './speech';
import { deviceAvailability, type DeviceAvailability } from '../ai/engine';

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/**
 * Calls `fn` with the latest value after `ms` of inactivity. A pending call is
 * flushed immediately when the component unmounts or the page is hidden, so
 * nothing typed in the last moments before navigating away is lost.
 */
export function useDebounced<T>(fn: (value: T) => void, ms: number) {
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<{ value: T } | null>(null);
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  useEffect(() => {
    const flush = () => {
      window.clearTimeout(timer.current);
      const p = pending.current;
      pending.current = null;
      if (p) latest.current(p.value);
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);
  const call = (value: T) => {
    window.clearTimeout(timer.current);
    pending.current = { value };
    timer.current = window.setTimeout(() => {
      pending.current = null;
      latest.current(value);
    }, ms);
  };
  /** Drops a pending call, for when a newer value is being saved right now. */
  call.cancel = () => {
    window.clearTimeout(timer.current);
    pending.current = null;
  };
  return call;
}

/** Seconds elapsed while `active` is true, for progress labels. */
export function useElapsed(active: boolean): number {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t0 = performance.now();
    const id = window.setInterval(() => setS(Math.floor((performance.now() - t0) / 1000)), 250);
    return () => {
      window.clearInterval(id);
      setS(0);
    };
  }, [active]);
  return active ? s : 0;
}

export function useSpeechAvailability(lang: string): SpeechAvailability | 'checking' {
  const [state, setState] = useState<{ lang: string; value: SpeechAvailability | 'checking' }>({ lang, value: 'checking' });
  useEffect(() => {
    let alive = true;
    const check = () =>
      void onDeviceSpeech(lang).then((v) => {
        if (alive) setState({ lang, value: v });
      });
    check();
    const id = window.setInterval(check, 8000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [lang]);
  return state.lang === lang ? state.value : 'checking';
}

/** Whether this browser can run Gemini Nano (checked once; the sidebar card keeps polling). */
export function useNanoStatus(): DeviceAvailability | 'checking' {
  const [status, setStatus] = useState<DeviceAvailability | 'checking'>('checking');
  useEffect(() => {
    let alive = true;
    void deviceAvailability().then((s) => {
      if (alive) setStatus(s);
    });
    return () => {
      alive = false;
    };
  }, []);
  return status;
}

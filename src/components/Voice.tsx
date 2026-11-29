import { useEffect, useRef, useState } from 'react';
import { Cloud, Cpu, Download, LoaderCircle, Mic, Square } from 'lucide-react';
import { transcribeAudio } from '../ai/engine';
import { useElapsed, useOnline, useSpeechAvailability } from '../lib/hooks';
import { DICTATION_LANGS, updateSettings, useSettings } from '../lib/settings';
import { installOnDeviceSpeech, startOnDeviceDictation, startRecording, type Dictation, type Recording } from '../lib/speech';
import type { LedgerEntry } from '../lib/types';

type VoiceState = 'idle' | 'preparing' | 'listening' | 'recording' | 'transcribing';

function join(base: string, add: string): string {
  if (!add) return base;
  if (!base.trim()) return add;
  return `${base.replace(/\s+$/, '')}${/[.!?]$/.test(base.trim()) ? ' ' : '. '}${add}`;
}

/**
 * Dictation into a text field. On-device speech first; cloud Gemini
 * transcription only as an opt-in fallback. Every transcription is reported
 * through `onLedger` so it appears in "Where your data went".
 */
export function VoiceControl({
  value,
  onChange,
  onLedger,
  size = 'md',
  disabled = false,
  onLiveChange,
}: {
  value: string;
  onChange: (text: string) => void;
  onLedger: (entry: LedgerEntry) => void;
  size?: 'md' | 'xl';
  disabled?: boolean;
  /** Told when dictation starts or stops, so the parent can hold actions until the text is final. */
  onLiveChange?: (live: boolean) => void;
}) {
  const online = useOnline();
  const settings = useSettings();
  const lang = settings.dictationLang;
  const cloudVoice = settings.cloudVoice;
  const availability = useSpeechAvailability(lang);
  const [state, setState] = useState<VoiceState>('idle');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const [offerCloud, setOfferCloud] = useState(false);
  const seconds = useElapsed(state === 'listening' || state === 'recording');
  const dictation = useRef<Dictation | null>(null);
  const recording = useRef<Recording | null>(null);
  const base = useRef('');
  const started = useRef(0);
  const latest = useRef({ onChange, onLedger });
  useEffect(() => {
    latest.current = { onChange, onLedger };
  });

  // Speech events can still arrive after the control unmounts (e.g. a dialog closed mid-dictation).
  const disposed = useRef(false);
  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
      dictation.current?.stop();
      recording.current?.cancel();
    };
  }, []);

  const langLabel = DICTATION_LANGS.find((l) => l.tag === lang)?.label ?? lang;

  const startOnDevice = () => {
    base.current = value;
    started.current = performance.now();
    setState('listening');
    dictation.current = startOnDeviceDictation(lang, {
      onText: (final, partial) => {
        if (disposed.current) return;
        latest.current.onChange(join(base.current, final));
        setInterim(partial);
      },
      onEnd: (final) => {
        dictation.current = null;
        if (disposed.current) return;
        setInterim('');
        setState('idle');
        if (!final) return;
        latest.current.onChange(join(base.current, final));
        const secs = Math.round((performance.now() - started.current) / 1000);
        latest.current.onLedger({
          id: crypto.randomUUID(),
          step: 'dictation',
          label: 'Voice note transcribed',
          where: 'on_device',
          engine: 'Chrome speech',
          ms: Math.round(performance.now() - started.current),
          sentChars: 0,
          at: Date.now(),
          detail: `${secs} s of speech, ${final.split(/\s+/).length} words, ${langLabel}`,
        });
      },
      onError: (msg) => {
        dictation.current = null;
        if (disposed.current) return;
        setInterim('');
        setState('idle');
        setError(msg);
      },
    });
  };

  const startCloud = async () => {
    base.current = value;
    setState('preparing');
    const rec = await startRecording();
    if (disposed.current) {
      rec.cancel();
      return;
    }
    recording.current = rec;
    setState('recording');
  };

  const start = async () => {
    setError('');
    setOfferCloud(false);
    if (availability === 'available') return startOnDevice();
    if (availability === 'downloadable' || availability === 'downloading') {
      setState('preparing');
      try {
        const ok = await installOnDeviceSpeech(lang);
        if (ok) return startOnDevice();
      } catch {
        /* fall through to the cloud option */
      }
      setState('idle');
    }
    if (settings.aiMode === 'only_on_device') {
      setError(`On-device speech is not available for ${langLabel} here, and On-device only mode never sends audio to the cloud. Type the note instead.`);
      return;
    }
    if (!cloudVoice) {
      setError(`On-device speech is not available for ${langLabel} on this device.`);
      setOfferCloud(true);
      return;
    }
    if (!online) {
      setError('On-device speech is not available and there is no connection for cloud transcription. Type the note for now.');
      return;
    }
    try {
      await startCloud();
    } catch (e) {
      setState('idle');
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const stop = async () => {
    if (state === 'listening') {
      dictation.current?.stop();
      return;
    }
    if (state === 'recording' && recording.current) {
      const rec = recording.current;
      recording.current = null;
      setState('transcribing');
      try {
        const audio = await rec.stop();
        const { text, entry } = await transcribeAudio(audio.base64, audio.seconds, langLabel);
        if (text) latest.current.onChange(join(base.current, text));
        latest.current.onLedger(entry);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setState('idle');
      }
    }
  };

  const live = state === 'listening' || state === 'recording';
  const capturing = live || state === 'preparing' || state === 'transcribing';
  useEffect(() => {
    onLiveChange?.(capturing);
  }, [capturing, onLiveChange]);
  const busy = state === 'preparing' || state === 'transcribing';
  const where =
    availability === 'available' ? (
      <span className="where where-on_device">
        <Cpu aria-hidden="true" /> On-device speech
      </span>
    ) : availability === 'downloadable' || availability === 'downloading' ? (
      <span className="where where-rules">
        <Download aria-hidden="true" /> {langLabel} speech pack: tap the mic to install
      </span>
    ) : availability === 'checking' ? null : (
      <span className={`where ${cloudVoice ? 'where-in_cloud' : 'where-rules'}`}>
        <Cloud aria-hidden="true" /> {cloudVoice ? 'Cloud transcription' : 'Voice needs on-device speech'}
      </span>
    );

  const status =
    state === 'listening'
      ? `Listening… ${seconds}s`
      : state === 'recording'
        ? `Recording… ${seconds}s`
        : state === 'preparing'
          ? `Installing ${langLabel} speech on this device…`
          : state === 'transcribing'
            ? 'Transcribing with cloud Gemini…'
            : 'Dictate';

  return (
    <div className={size === 'xl' ? 'quick-center' : 'voice-bar'}>
      <button
        type="button"
        className={`mic ${size === 'xl' ? 'mic-xl' : ''} ${live ? 'live' : ''}`}
        onClick={() => void (live ? stop() : start())}
        disabled={(disabled && !live) || busy || availability === 'checking'}
        aria-pressed={live}
        aria-label={live ? 'Stop dictation' : 'Start dictation'}
        title={live ? 'Stop' : 'Dictate the note'}
      >
        {busy ? <LoaderCircle className="spin" aria-hidden="true" /> : live ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
      </button>
      <div className={size === 'xl' ? 'stack-sm' : 'stack-sm grow'} style={size === 'xl' ? { alignItems: 'center' } : undefined}>
        <div className="voice-status">
          <strong>{status}</strong>
          {where}
        </div>
        {interim && <div className="interim small">{interim}</div>}
        {error && (
          <div className="small bad-text" role="alert">
            {error}
            {offerCloud && (
              <>
                {' '}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    updateSettings({ cloudVoice: true });
                    setError('');
                    setOfferCloud(false);
                  }}
                >
                  Allow cloud transcription
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

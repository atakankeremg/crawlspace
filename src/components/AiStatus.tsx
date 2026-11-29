import { useEffect, useState } from 'react';
import { AudioLines, Cloud, Cpu } from 'lucide-react';
import { deviceAvailability, prepareDeviceModel, type DeviceAvailability } from '../ai/engine';
import { useSettings } from '../lib/settings';
import { installOnDeviceSpeech } from '../lib/speech';
import { useSpeechAvailability } from '../lib/hooks';

function useDeviceModel() {
  const [status, setStatus] = useState<DeviceAvailability | 'checking'>('checking');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const check = () =>
      void deviceAvailability().then((s) => {
        if (alive) setStatus(s);
      });
    check();
    const id = window.setInterval(check, 5000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  const download = async () => {
    setError('');
    setProgress(0);
    try {
      await prepareDeviceModel((f) => setProgress(f));
      setStatus(await deviceAvailability());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  };

  return { status, progress, error, download };
}

const MODE_LABEL = {
  prefer_on_device: 'Hybrid: on-device first',
  only_on_device: 'On-device only',
  only_in_cloud: 'Cloud only',
} as const;

/** Compact status of the local models, with one-tap downloads. */
export function AiStatusCard() {
  const settings = useSettings();
  const nano = useDeviceModel();
  const speech = useSpeechAvailability(settings.dictationLang);
  const [installing, setInstalling] = useState(false);

  const nanoState =
    nano.progress !== null
      ? `${Math.round(nano.progress * 100)}%`
      : nano.status === 'available'
        ? 'Ready'
        : nano.status === 'downloadable'
          ? 'Not installed'
          : nano.status === 'downloading'
            ? 'Downloading'
            : nano.status === 'checking'
              ? '…'
              : settings.aiMode === 'only_on_device'
                ? 'Not on this device'
                : 'Using cloud';
  const nanoMissing = nano.status === 'unavailable' || nano.status === 'unsupported';

  const speechState = installing ? 'Installing' : speech === 'available' ? 'Ready' : speech === 'downloadable' ? 'Not installed' : speech === 'downloading' ? 'Downloading' : speech === 'checking' ? '…' : settings.cloudVoice ? 'Using cloud' : 'Typing only';

  const installSpeech = async () => {
    setInstalling(true);
    try {
      await installOnDeviceSpeech(settings.dictationLang);
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className="ai-card" role="group" aria-label="On-device AI status">
      <div className="ai-line">
        {settings.aiMode === 'only_in_cloud' ? <Cloud className="cloud-text" aria-hidden="true" /> : <Cpu className="ok-text" aria-hidden="true" />}
        <strong>{MODE_LABEL[settings.aiMode]}</strong>
      </div>
      <div className="ai-line">
        <Cpu aria-hidden="true" />
        Gemini Nano
        <span className={`state ${nano.status === 'available' ? 'ok-text' : nanoMissing && settings.aiMode !== 'only_on_device' ? 'cloud-text' : 'faint'}`}>{nanoState}</span>
      </div>
      {nanoMissing && settings.aiMode !== 'only_on_device' && (
        <span className="tiny muted">
          This browser can’t run Gemini Nano, so reports use cloud Gemini after redaction.{' '}
          <a href="https://developer.chrome.com/docs/ai/get-started" target="_blank" rel="noreferrer">
            Enable it in Chrome
          </a>
        </span>
      )}
      {nano.progress !== null && (
        <div className="progress" aria-hidden="true">
          <span style={{ width: `${Math.round(nano.progress * 100)}%` }} />
        </div>
      )}
      {(nano.status === 'downloadable' || nano.status === 'downloading') && nano.progress === null && (
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void nano.download()}>
          Download Gemini Nano
        </button>
      )}
      {nano.error && <span className="tiny bad-text">{nano.error}</span>}
      <div className="ai-line">
        <AudioLines aria-hidden="true" />
        Speech
        <span className={`state ${speech === 'available' ? 'ok-text' : 'faint'}`}>{speechState}</span>
      </div>
      {(speech === 'downloadable' || speech === 'downloading') && !installing && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void installSpeech()}>
          Install on-device speech
        </button>
      )}
    </div>
  );
}

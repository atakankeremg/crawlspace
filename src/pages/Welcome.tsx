import { useState } from 'react';
import { Cpu, ListChecks, LoaderCircle, Mic, ShieldCheck, TriangleAlert, WifiOff } from 'lucide-react';
import { SAFETY_DISCLAIMER } from '../lib/report-text';
import { paths } from '../lib/router';
import { Link } from '../ui/primitives';
import { Wordmark } from '../components/Brand';
import { GoogleIcon } from '../components/Account';
import { authErrorText, continueAsGuest, signInWithGoogle } from '../lib/session';

const POINTS = [
  { icon: WifiOff, title: 'Works with no signal', text: 'On Chrome with Gemini Nano, the report is written inside the browser, in the basement, the loft or the plant room.' },
  { icon: Mic, title: 'Speak instead of typing', text: 'Dictate the note with gloves on. Speech is recognised on the device.' },
  { icon: TriangleAlert, title: 'A safety check the AI can’t overrule', text: 'It runs before the AI. Hazard wording such as a gas smell or exposed wiring locks sign-off until you record what you did.' },
  { icon: ShieldCheck, title: 'Customer identity is masked', text: 'Names, addresses and phone numbers are replaced with placeholders before any model sees the note.' },
];

export function Welcome() {
  const [busy, setBusy] = useState<'guest' | 'google' | null>(null);
  const [error, setError] = useState('');

  const run = async (kind: 'guest' | 'google') => {
    setBusy(kind);
    setError('');
    try {
      await (kind === 'guest' ? continueAsGuest() : signInWithGoogle());
    } catch (e) {
      setError(authErrorText(e));
      setBusy(null);
    }
  };

  return (
    <div className="welcome">
      <section className="welcome-art">
        <Wordmark height={34} />
        <div className="stack">
          <h1>Write the report before you climb out of the crawlspace.</h1>
          <p>
            Field technicians lose signal in basements, plant rooms and rural sites, so reports get written hours later from memory. Crawlspace turns a rough spoken
            note into a complete work report on the spot.
          </p>
        </div>
        <ul className="welcome-points">
          {POINTS.map((p) => (
            <li key={p.title}>
              <p.icon aria-hidden="true" />
              <span>
                <strong>{p.title}</strong>
                {p.text}
              </span>
            </li>
          ))}
        </ul>
        <p className="tiny" style={{ color: '#8f95a0' }}>
          <Cpu aria-hidden="true" style={{ width: 14, height: 14, verticalAlign: -2 }} /> Hybrid AI with Firebase AI Logic: Gemini Nano on the device where available, Gemini in the cloud only when it helps.
        </p>
      </section>
      <section className="welcome-panel">
        <figure className="story">
          <img
            src="/illustrations/a-second-pair-of-eyes-720.webp"
            srcSet="/illustrations/a-second-pair-of-eyes-720.webp 720w, /illustrations/a-second-pair-of-eyes-1200.webp 1200w"
            sizes="(min-width: 900px) 440px, 100vw"
            width={1200}
            height={800}
            alt="A heating engineer kneels by a boiler and dictates a reading into her phone, while the customer's cat studies the pressure gauge."
          />
          <figcaption>There's no signal downstairs. Ari dictates the reading anyway, and the report is ready before she packs up.</figcaption>
        </figure>
        <div className="stack-sm">
          <h2>Get started</h2>
          <p className="muted">Sign in to keep your jobs on every device, or try it straight away as a guest.</p>
        </div>
        <button type="button" className="btn btn-ghost btn-lg wide" onClick={() => void run('google')} disabled={busy !== null}>
          {busy === 'google' ? <LoaderCircle className="spin" aria-hidden="true" /> : <GoogleIcon />}
          Continue with Google
        </button>
        <div className="divider">or</div>
        <button type="button" className="btn btn-primary btn-lg wide" onClick={() => void run('guest')} disabled={busy !== null}>
          {busy === 'guest' && <LoaderCircle className="spin" aria-hidden="true" />}
          Try it as a guest
        </button>
        <p className="tiny faint">
          Guest jobs are saved in this browser and in a private cloud space only your account can read. You can sign in with Google later and keep them.
        </p>
        <div className="notice">
          <ListChecks aria-hidden="true" />
          <span className="small">
            <strong>What you’ll see in two minutes:</strong> a sample site note becomes a report, a gas smell locks sign-off until you record an action, and <em>Where your data went</em> shows
            exactly what reached the cloud. Please use fictional data only.
          </span>
        </div>
        <p className="tiny faint">{SAFETY_DISCLAIMER}</p>
        <nav className="legal-links" aria-label="Legal">
          <Link to={paths.legal}>Privacy &amp; terms</Link>
          <a href="/third-party-licenses.md" target="_blank" rel="noreferrer">
            Licences
          </a>
        </nav>
        {error && (
          <p className="error" role="alert">
            <TriangleAlert aria-hidden="true" />
            {error}
          </p>
        )}
      </section>
    </div>
  );
}

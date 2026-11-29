import { useState, type ReactNode } from 'react';
import { Cloud, Cpu, Download, LogOut, Shuffle, Trash2, UserX } from 'lucide-react';
import { Avatar, GoogleIcon } from '../components/Account';
import { ThemeSeg } from '../components/AppShell';
import { cloudModelName } from '../lib/firebase';
import { LANGUAGES } from '../lib/report-text';
import { authErrorText, deleteEverything, signInWithGoogle, signOutUser, useSession } from '../lib/session';
import { paths } from '../lib/router';
import { ACCENTS, DICTATION_LANGS, updateSettings, useSettings, type AiMode, type Density } from '../lib/settings';
import { removeJob, useStore } from '../lib/store';
import { ConfirmDialog, Link, PageHead } from '../ui/primitives';
import { toast } from '../ui/toast';

const SECTIONS = [
  ['profile', 'Profile'],
  ['appearance', 'Appearance'],
  ['ai', 'AI & privacy'],
  ['voice', 'Voice notes'],
  ['account', 'Account'],
  ['data', 'Your data'],
] as const;

const MODES: { id: AiMode; title: string; icon: typeof Cpu; text: string }[] = [
  { id: 'prefer_on_device', title: 'Hybrid (recommended)', icon: Shuffle, text: 'Reports and photos run on Gemini Nano when the device has it, otherwise on cloud Gemini. Customer updates use the cloud.' },
  { id: 'only_on_device', title: 'On-device only', icon: Cpu, text: 'Nothing is ever sent to a cloud model. Needs Gemini Nano. Customer updates are written by Nano too.' },
  { id: 'only_in_cloud', title: 'Cloud only', icon: Cloud, text: 'Every step uses cloud Gemini, after redaction. For devices without Gemini Nano.' },
];

function Section({ id, title, sub, children }: { id: string; title: string; sub?: string; children: ReactNode }) {
  return (
    <section id={id} className="card" aria-labelledby={`${id}-h`}>
      <div className="grow">
        <h2 id={`${id}-h`}>{title}</h2>
        {sub && <p className="muted small">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

function Switch({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="switch-row">
      <span className="stack-sm" style={{ gap: 2 }}>
        <strong>{label}</strong>
        {hint && <span className="small muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function Settings() {
  const s = useSettings();
  const { user, isGuest } = useSession();
  const { jobs } = useStore();
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), jobs }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crawlspace-jobs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const google = async () => {
    try {
      await signInWithGoogle();
      toast('Signed in with Google');
    } catch (e) {
      const msg = authErrorText(e);
      if (msg) toast(msg, { kind: 'error' });
    }
  };

  return (
    <>
      <PageHead title="Settings" sub="Saved to your account and applied on every device you sign in on." />
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="nav-link">
              {label}
            </a>
          ))}
        </nav>
        <div className="stack">
          <Section id="profile" title="Profile" sub="Shown on printed reports and in greetings. Not sent to AI.">
            <div className="form-grid">
              <label className="field">
                Your name
                <input className="input" value={s.profile.name} onChange={(e) => updateSettings({ profile: { ...s.profile, name: e.target.value } })} placeholder={user?.displayName ?? 'Alex Morgan'} autoComplete="name" />
              </label>
              <label className="field">
                Company
                <input className="input" value={s.profile.company} onChange={(e) => updateSettings({ profile: { ...s.profile, company: e.target.value } })} placeholder="Morgan Heating Ltd" autoComplete="organization" />
              </label>
              <label className="field">
                Trade
                <input className="input" value={s.profile.trade} onChange={(e) => updateSettings({ profile: { ...s.profile, trade: e.target.value } })} />
              </label>
            </div>
          </Section>

          <Section id="appearance" title="Appearance">
            <div className="stack-sm">
              <span className="label-caps">Theme</span>
              <ThemeSeg value={s.theme} />
            </div>
            <div className="stack-sm">
              <span className="label-caps">Accent colour</span>
              <div className="swatches" role="group" aria-label="Accent colour">
                {ACCENTS.map((a) => (
                  <button key={a.id} type="button" className="swatch" style={{ background: a.swatch }} aria-pressed={s.accent === a.id} aria-label={a.label} title={a.label} onClick={() => updateSettings({ accent: a.id })} />
                ))}
              </div>
            </div>
            <div className="stack-sm">
              <span className="label-caps">Density</span>
              <div className="seg" role="group" aria-label="Density">
                {(['comfortable', 'compact'] as Density[]).map((d) => (
                  <button key={d} type="button" aria-pressed={s.density === d} onClick={() => updateSettings({ density: d })}>
                    {d === 'comfortable' ? 'Comfortable' : 'Compact'}
                  </button>
                ))}
              </div>
            </div>
          </Section>

          <Section id="ai" title="AI & privacy" sub="Firebase AI Logic routes each request between Gemini Nano in this browser and Gemini in the cloud.">
            <div className="radio-cards" role="radiogroup" aria-label="AI mode">
              {MODES.map((m) => (
                <label key={m.id} className="radio-card">
                  <input type="radio" name="ai-mode" checked={s.aiMode === m.id} onChange={() => updateSettings({ aiMode: m.id })} />
                  <strong>
                    <m.icon aria-hidden="true" style={{ width: 17, height: 17 }} />
                    {m.title}
                  </strong>
                  {m.text}
                </label>
              ))}
            </div>
            <div className="grid grid-2">
              <p className="small muted">On-device model and speech status are shown at the bottom of the sidebar, where you can also download them.</p>
              <div className="stack-sm">
                <span className="label-caps">Cloud model</span>
                <span className="mono">{cloudModelName()}</span>
                <span className="small muted">Set centrally with Firebase Remote Config, so it can change without an app update.</span>
              </div>
            </div>
            <label className="field" style={{ maxWidth: 320 }}>
              Default language for customer updates
              <select className="select" value={s.defaultLanguage} onChange={(e) => updateSettings({ defaultLanguage: e.target.value })}>
                {LANGUAGES.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            <Switch label="Write the report as soon as a quick note is saved" checked={s.autoReport} onChange={(v) => updateSettings({ autoReport: v })} />
          </Section>

          <Section id="voice" title="Voice notes" sub="Dictation uses on-device speech recognition in Chrome, so it works with no signal.">
            <label className="field" style={{ maxWidth: 320 }}>
              Dictation language
              <select className="select" value={s.dictationLang} onChange={(e) => updateSettings({ dictationLang: e.target.value })}>
                {DICTATION_LANGS.map((l) => (
                  <option key={l.tag} value={l.tag}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <Switch
              label="Allow cloud transcription as a fallback"
              hint={
                s.aiMode === 'only_on_device'
                  ? 'Off in On-device only mode: audio never leaves this device.'
                  : 'Only used when on-device speech is not available. The recording itself goes to cloud Gemini (audio cannot be redacted) and is listed in Privacy & AI.'
              }
              checked={s.cloudVoice && s.aiMode !== 'only_on_device'}
              disabled={s.aiMode === 'only_on_device'}
              onChange={(v) => updateSettings({ cloudVoice: v })}
            />
          </Section>

          <Section id="account" title="Account">
            <div className="row">
              <Avatar name={s.profile.name || user?.displayName || 'Guest'} photo={user?.photoURL} large />
              <div className="grow">
                <strong>{isGuest ? 'Guest account' : (user?.displayName ?? user?.email)}</strong>
                <div className="small muted">{isGuest ? 'Jobs are kept in a private space for this guest account only.' : user?.email}</div>
              </div>
            </div>
            <div className="row-wrap">
              {isGuest && (
                <button type="button" className="btn btn-ghost" onClick={() => void google()}>
                  <GoogleIcon /> Sign in with Google and keep my jobs
                </button>
              )}
              <button type="button" className="btn btn-danger-quiet" onClick={() => (isGuest ? setConfirmSignOut(true) : void signOutUser())}>
                <LogOut aria-hidden="true" /> Sign out
              </button>
            </div>
          </Section>

          <Section id="data" title="Your data" sub={`${jobs.length} job${jobs.length === 1 ? '' : 's'} in this account. Stored in your account and kept on this device for offline use.`}>
            <div className="row-wrap">
              <button type="button" className="btn btn-ghost" onClick={exportData} disabled={jobs.length === 0}>
                <Download aria-hidden="true" /> Export all jobs
              </button>
              <button type="button" className="btn btn-danger-quiet" onClick={() => setConfirmWipe(true)} disabled={jobs.length === 0}>
                <Trash2 aria-hidden="true" /> Delete all jobs
              </button>
              <button type="button" className="btn btn-danger-quiet" onClick={() => setConfirmErase(true)}>
                <UserX aria-hidden="true" /> Delete everything and sign out
              </button>
            </div>
            <p className="small muted">
              See <Link to={paths.legal}>Privacy &amp; terms</Link> for what is stored and where.
            </p>
          </Section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmWipe}
        onClose={() => setConfirmWipe(false)}
        title={`Delete all ${jobs.length} jobs?`}
        body="Every note, report, photo and data ledger in this account is deleted from this device and from the cloud. This cannot be undone. Export your jobs first if you may need them."
        confirmLabel="Delete everything"
        onConfirm={() => {
          for (const j of jobs) removeJob(j.id);
          toast('All jobs deleted');
        }}
      />
      <ConfirmDialog
        open={confirmErase}
        onClose={() => setConfirmErase(false)}
        title="Delete everything?"
        body="Every job, your settings and this account are deleted from the cloud and from this browser, and you are signed out. This cannot be undone."
        confirmLabel="Delete everything"
        onConfirm={() =>
          void deleteEverything().then((r) =>
            toast(r === 'account_deleted' ? 'Your data and account were deleted.' : 'Your data was deleted. Sign in again to remove the Google account link.', { kind: 'info' }),
          )
        }
      />
      <ConfirmDialog
        open={confirmSignOut}
        onClose={() => setConfirmSignOut(false)}
        title="Sign out of the guest account?"
        body="Guest jobs cannot be opened again after signing out. Sign in with Google first to keep them."
        confirmLabel="Sign out and lose guest jobs"
        onConfirm={() => void signOutUser()}
      />
    </>
  );
}

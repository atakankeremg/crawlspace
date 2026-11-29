import { useState, type ReactNode } from 'react';
import { Building2, Cloud, Cpu, Download, LogOut, Shuffle, Trash2, UserX } from 'lucide-react';
import { Avatar, GoogleIcon } from '../components/Account';
import { ThemeSeg } from '../components/AppShell';
import { cloudModelName } from '../lib/firebase';
import { LANGUAGES } from '../lib/report-text';
import { authErrorText, deleteEverything, signInWithGoogle, signOutUser, useSession } from '../lib/session';
import { paths } from '../lib/router';
import { ACCENTS, DICTATION_LANGS, updateSettings, useSettings, type AiMode, type Density } from '../lib/settings';
import { CURRENCIES, TAX_LABELS } from '../lib/money';
import { MoneyField, NumberField, TextField } from '../ui/fields';
import { mask, normalize, rule } from '../lib/validate';
import { BUSINESS_RULES } from '../lib/form-rules';
import { customers, expenses, invoices, suppliers } from '../lib/records';
import { loadDemoCompany, removeDemoCompany } from '../lib/demo';
import { jobUsage } from '../lib/integrity';
import { removeJob, useStore } from '../lib/store';
import { ConfirmDialog, Link, PageHead } from '../ui/primitives';
import { toast } from '../ui/toast';

const SECTIONS = [
  ['profile', 'Profile'],
  ['business', 'Company & billing'],
  ['appearance', 'Appearance'],
  ['ai', 'AI & privacy'],
  ['voice', 'Voice notes'],
  ['account', 'Account'],
  ['sample', 'Sample company'],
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
    const data = { exportedAt: new Date().toISOString(), jobs, customers: customers.get(), suppliers: suppliers.get(), invoices: invoices.get(), expenses: expenses.get() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crawlspace-export-${new Date().toISOString().slice(0, 10)}.json`;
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
          <Section id="profile" title="Profile" sub="Your name is printed on service reports as the technician. Not sent to AI.">
            <div className="form-grid">
              <TextField label="Your name" value={s.profile.name} maxLength={120} validate={rule.name('your name', false)} normalize={normalize.name} placeholder={user?.displayName ?? 'Alex Morgan'} autoComplete="name" onChange={(name) => updateSettings({ profile: { ...s.profile, name } })} />
              <TextField label="Trade" value={s.profile.trade} maxLength={80} normalize={normalize.name} placeholder="Heating & plumbing" onChange={(trade) => updateSettings({ profile: { ...s.profile, trade } })} />
            </div>
          </Section>

          <BusinessSection />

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

          <SampleSection />

          <Section id="data" title="Your data" sub={`${jobs.length} job${jobs.length === 1 ? '' : 's'} in this account. Stored in your account and kept on this device for offline use.`}>
            <div className="row-wrap">
              <button type="button" className="btn btn-ghost" onClick={exportData}>
                <Download aria-hidden="true" /> Export all data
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
        body="Every job that has not been invoiced is deleted from this device and from the cloud, with its note, report, photos and data ledger. Invoiced jobs are kept for your books. This cannot be undone; export your data first if you may need it."
        confirmLabel="Delete everything"
        onConfirm={() => {
          // Invoiced jobs, and jobs with costs booked to them, belong to the books and are kept.
          const kept = jobs.filter((j) => jobUsage(j, invoices.get(), expenses.get()).blocker);
          for (const j of jobs) if (!kept.includes(j)) removeJob(j.id);
          toast(kept.length ? `${jobs.length - kept.length} jobs deleted. ${kept.length} invoiced or costed jobs were kept for your books.` : 'All jobs deleted', { kind: kept.length ? 'info' : 'ok' });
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

/** Company details and billing defaults, printed on invoices and service reports. */
function BusinessSection() {
  const s = useSettings();
  const b = s.business;
  const set = (patch: Partial<typeof b>) => updateSettings({ business: patch });
  return (
    <Section id="business" title="Company & billing" sub="Printed on invoices and service reports. Rates are used when an invoice is drafted from a job.">
      <div className="form-grid">
        <TextField label="Company name" value={s.profile.company} maxLength={120} validate={BUSINESS_RULES.company} normalize={normalize.name} autoComplete="organization" onChange={(company) => updateSettings({ profile: { ...s.profile, company } })} />
        <TextField label="Company email" type="email" inputMode="email" value={b.email} maxLength={200} validate={BUSINESS_RULES.email} normalize={normalize.email} placeholder="office@example.com" onChange={(email) => set({ email })} />
        <TextField label="Company phone" type="tel" inputMode="tel" value={b.phone} maxLength={24} validate={BUSINESS_RULES.phone} mask={mask.phone} normalize={normalize.phone} placeholder="+44 20 7946 0000" onChange={(phone) => set({ phone })} />
        <TextField label="Tax / VAT number" value={b.taxId} maxLength={24} validate={BUSINESS_RULES.taxId} mask={mask.taxId} normalize={normalize.taxId} onChange={(taxId) => set({ taxId })} />
      </div>
      <TextField label="Company address" rows={2} value={b.address} maxLength={300} normalize={normalize.multiline} onChange={(address) => set({ address })} />
      <div className="form-grid">
        <label className="field">
          Currency
          <select className="select" value={b.currency} onChange={(e) => set({ currency: e.target.value })}>
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Tax name
          <select className="select" value={b.taxLabel} onChange={(e) => set({ taxLabel: e.target.value })}>
            {TAX_LABELS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <NumberField label="Tax rate" suffix="%" value={b.taxRate} min={0} max={50} required onChange={(v) => set({ taxRate: Math.min(50, Math.max(0, v ?? 0)) })} />
        <MoneyField label="Labour rate per hour" currency={b.currency} cents={b.labourRateCents} required maxCents={100_000} onChange={(labourRateCents) => set({ labourRateCents: Math.min(100_000, labourRateCents) })} />
        <MoneyField label="Call-out fee" currency={b.currency} cents={b.calloutCents} allowZero maxCents={100_000} hint="Use 0 for no call-out fee." onChange={(calloutCents) => set({ calloutCents: Math.min(100_000, calloutCents) })} />
        <NumberField label="Payment terms" suffix="days" integer value={b.paymentTermsDays} min={0} max={120} required onChange={(v) => set({ paymentTermsDays: Math.round(Math.min(120, Math.max(0, v ?? 0))) })} />
        <TextField label="Invoice number prefix" value={b.invoicePrefix} maxLength={12} mask={mask.prefix} hint={`Next invoices look like ${b.invoicePrefix || ''}0001.`} onChange={(invoicePrefix) => set({ invoicePrefix })} />
      </div>
      <TextField
        label="Payment details on invoices"
        rows={2}
        value={b.paymentDetails}
        maxLength={400}
        normalize={normalize.multiline}
        placeholder="e.g. Bank transfer to account 00000000, sort code 00-00-00, reference: invoice number"
        onChange={(paymentDetails) => set({ paymentDetails })}
      />
    </Section>
  );
}

/** Loads or removes the fictional sample business used to evaluate the app. */
function SampleSection() {
  const { jobs } = useStore();
  const c = customers.use().items;
  const i = invoices.use().items;
  const [confirm, setConfirm] = useState(false);
  const count = [...jobs, ...c, ...i].filter((r) => r.demo).length;
  return (
    <Section
      id="sample"
      title="Sample company"
      sub="A fictional heating and plumbing business with six months of jobs, customers, suppliers, invoices and expenses, so every screen and report can be tried straight away. Every sample record is marked and can be removed in one step."
    >
      <div className="row-wrap">
        {count === 0 ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              const n = loadDemoCompany();
              toast(`Sample company loaded: ${n} records`);
            }}
          >
            <Building2 aria-hidden="true" /> Load sample company
          </button>
        ) : (
          <button type="button" className="btn btn-danger-quiet" onClick={() => setConfirm(true)}>
            <Trash2 aria-hidden="true" /> Remove sample data
          </button>
        )}
      </div>
      <p className="small muted">All names, addresses and numbers in the sample are invented. Sample jobs carry no AI history, so Privacy &amp; AI only counts the AI steps you run yourself.</p>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Remove the sample company?"
        body="Every record marked as sample is deleted: jobs, customers, suppliers, invoices and expenses. Your own records are kept."
        confirmLabel="Remove sample data"
        onConfirm={() => toast(`${removeDemoCompany()} sample records removed`)}
      />
    </Section>
  );
}


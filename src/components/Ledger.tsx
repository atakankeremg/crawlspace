import { ShieldCheck } from 'lucide-react';
import type { LedgerEntry } from '../lib/types';
import { WhereBadge } from '../ui/primitives';

function formatMs(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function LedgerItem({ e }: { e: LedgerEntry }) {
  return (
    <li>
      <WhereBadge where={e.where} engine={e.engine ?? (e.where === 'on_device' ? 'Gemini Nano' : e.where === 'in_cloud' ? 'Gemini' : undefined)} />
      <span className="ledger-label">{e.label}</span>
      <span className="ledger-meta">{formatMs(e.ms)}</span>
      {e.detail && <p className="ledger-detail">{e.detail}</p>}
      {e.sentPayload && (
        <details className="payload">
          <summary>
            Inspect exactly what was sent ({e.sentChars.toLocaleString('en')} characters{e.redactions ? `, ${e.redactions} identity item${e.redactions > 1 ? 's' : ''} removed` : ''})
          </summary>
          <pre>{e.sentPayload}</pre>
        </details>
      )}
    </li>
  );
}

/** Shows where each AI step ran and exactly what left the device. */
export function Ledger({ entries }: { entries: LedgerEntry[] }) {
  if (entries.length === 0) return null;
  const sent = entries.reduce((n, e) => n + e.sentChars, 0);
  const local = entries.filter((e) => e.where !== 'in_cloud').length;
  const cloud = entries.filter((e) => e.where === 'in_cloud');
  const media = cloud.filter((e) => e.step === 'nameplate' || e.step === 'dictation').length;
  return (
    <section className="card" aria-labelledby="ledger-h">
      <div className="card-head">
        <div className="grow">
          <h2 id="ledger-h">Where your data went</h2>
          <p className="muted small">
            {local} of {entries.length} steps ran on this device.{' '}
            {cloud.length === 0 ? (
              <strong className="ok-text">Nothing was sent to the cloud.</strong>
            ) : (
              <strong className="cloud-text">
                {cloud.length} cloud call{cloud.length > 1 ? 's' : ''} · {sent.toLocaleString('en')} redacted characters
                {media > 0 ? ` · ${media} photo or recording${media > 1 ? 's' : ''}` : ''}
              </strong>
            )}
          </p>
        </div>
        <span className="card-icon">
          <ShieldCheck aria-hidden="true" />
        </span>
      </div>
      <ol className="ledger-list">
        {entries.map((e) => (
          <LedgerItem key={e.id} e={e} />
        ))}
      </ol>
    </section>
  );
}

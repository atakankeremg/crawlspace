import { ShieldCheck, Sparkles, TriangleAlert } from 'lucide-react';
import { HAZARD_LABELS } from '../lib/safety';
import type { HazardFlag, HazardResolution } from '../lib/types';

const RESOLUTIONS: { value: HazardResolution; label: string }[] = [
  { value: 'made_safe', label: 'Made safe' },
  { value: 'reported_to_utility', label: 'Reported to utility / emergency line' },
  { value: 'customer_warned_isolated', label: 'Isolated, customer warned' },
  { value: 'false_alarm', label: 'False alarm' },
];

const time = (ts: number) => new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(ts);

export function Hazards({
  hazards,
  onResolve,
  onNote,
  locked = false,
}: {
  hazards: HazardFlag[];
  onResolve: (id: string, r: HazardResolution | undefined) => void;
  onNote: (id: string, note: string) => void;
  locked?: boolean;
}) {
  if (hazards.length === 0) return null;
  const open = hazards.filter((h) => !h.resolution).length;
  return (
    <section className={`card ${open ? 'hazards-open' : 'hazards-closed'}`} aria-labelledby="hz-h">
      <div className="card-head">
        <div className="grow">
          <h2 id="hz-h" className="row" aria-live="polite">
            {open ? <TriangleAlert aria-hidden="true" /> : <ShieldCheck className="ok-text" aria-hidden="true" />}
            {open ? `Safety check: ${open} open hazard${open > 1 ? 's' : ''}` : 'Safety check: every hazard handled'}
          </h2>
          <p className="muted small no-print">
            {open
              ? 'Flagged by the on-device safety guard. Record what you did for each one; sign-off stays locked until then.'
              : 'Your actions, with the time they were recorded, are included in the report and the customer update.'}
          </p>
        </div>
      </div>
      <ul className="hazard-list">
        {hazards.map((h) => (
          <li key={h.id}>
            <div className="hz-top">
              <strong>{HAZARD_LABELS[h.category]}</strong>
              <span className="tag">
                {h.source === 'rules' ? <ShieldCheck aria-hidden="true" style={{ width: 12, height: 12 }} /> : <Sparkles aria-hidden="true" style={{ width: 12, height: 12 }} />}
                {h.source === 'rules' ? 'Safety rules' : 'Flagged by AI'}
              </span>
              {h.resolution && (
                <span className="status status-resolved" title={h.resolvedAt ? new Date(h.resolvedAt).toLocaleString() : undefined}>
                  Action recorded{h.resolvedAt ? ` ${time(h.resolvedAt)}` : ''}
                </span>
              )}
            </div>
            <q className="hz-evidence">{h.evidence}</q>
            <p className="print-only">
              <strong>Action taken:</strong> {RESOLUTIONS.find((r) => r.value === h.resolution)?.label ?? 'None recorded'}
              {h.resolvedAt ? ` at ${new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(h.resolvedAt)}` : ''}
              {h.note ? `. ${h.note}` : ''}
            </p>
            <div className="chips no-print" role="group" aria-label={`Action taken for ${HAZARD_LABELS[h.category]}`}>
              {RESOLUTIONS.map((r) => (
                <button key={r.value} type="button" className="chip" disabled={locked} aria-pressed={h.resolution === r.value} onClick={() => onResolve(h.id, h.resolution === r.value ? undefined : r.value)}>
                  {r.label}
                </button>
              ))}
            </div>
            {h.resolution && (
              <label className="hz-record no-print">
                <span className="hint">Detail for the record (optional)</span>
                <input
                  className="input"
                  defaultValue={h.note ?? ''}
                  maxLength={300}
                  readOnly={locked}
                  placeholder="e.g. emergency line reference, who was told, what was isolated…"
                  onChange={(e) => onNote(h.id, e.target.value)}
                />
              </label>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

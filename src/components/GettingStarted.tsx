import { useState } from 'react';
import { Circle, CircleCheck, X } from 'lucide-react';
import { paths } from '../lib/router';
import type { Job } from '../lib/types';
import { Link } from '../ui/primitives';

const DISMISSED = 'crawlspace.onboarding.dismissed';
const SEEN_PRIVACY = 'crawlspace.seen.privacy';

/**
 * A short tour of what makes Crawlspace different, ticked off from real use.
 * It disappears once everything is done or the technician dismisses it.
 */
export function GettingStarted({ jobs, onSample }: { jobs: Job[]; onSample: () => void }) {
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED) === '1');
  const steps = [
    { done: jobs.some((j) => j.report), label: 'Write a report from a note', hint: 'Open a sample job or record a quick note.', action: <button type="button" className="btn btn-ghost btn-sm" onClick={onSample}>Try a sample</button> },
    { done: jobs.some((j) => j.hazards.some((h) => h.resolution)), label: 'Record what you did about a hazard', hint: 'The gas sample has one. Sign-off stays locked until you do.' },
    { done: jobs.some((j) => j.signedOff), label: 'Sign off a job with signatures', hint: 'Technician and customer sign on the screen; it prints on the PDF.' },
    { done: localStorage.getItem(SEEN_PRIVACY) === '1', label: 'See where your data went', hint: 'Every AI step, where it ran, and the exact text that left the device.', action: <Link to={paths.privacy} className="btn btn-ghost btn-sm">Open Privacy & AI</Link> },
  ];
  const done = steps.filter((s) => s.done).length;
  if (dismissed || done === steps.length) return null;
  return (
    <section className="card" aria-labelledby="gs-h" style={{ marginBottom: 'var(--gap)' }}>
      <div className="card-head">
        <div className="grow">
          <h2 id="gs-h">Getting started</h2>
          <p className="muted small">
            {done} of {steps.length} done. Two minutes to see the whole flow.
          </p>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label="Hide getting started"
          onClick={() => {
            localStorage.setItem(DISMISSED, '1');
            setDismissed(true);
          }}
        >
          <X />
        </button>
      </div>
      <div className="progress" aria-hidden="true">
        <span style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="checklist">
        {steps.map((s) => (
          <li key={s.label} className={s.done ? 'done' : ''}>
            {s.done ? <CircleCheck className="ok-text" aria-hidden="true" /> : <Circle aria-hidden="true" />}
            <span className="grow">
              <strong>{s.label}</strong>
              <span className="small muted" style={{ display: 'block' }}>
                {s.hint}
              </span>
            </span>
            {!s.done && s.action}
            <span className="sr-only">{s.done ? 'Done' : 'Not done yet'}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

import { useState } from 'react';
import { PenLine, TriangleAlert, UserRoundPen } from 'lucide-react';
import { linesToList, parsePartLine, parseReadingLine, partLine, readingLine, STATUS_LABEL } from '../lib/report-text';
import { effectiveStatus, HAZARD_LABELS } from '../lib/safety';
import type { HazardFlag, Nameplate, WorkReport } from '../lib/types';
import { StateChip } from '../ui/primitives';

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="rv-block">
      <h3 className="label-caps">{title}</h3>
      <ul>
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

export function NameplateView({ nameplate }: { nameplate: Nameplate }) {
  const rows: [string, string][] = [
    ['Manufacturer', nameplate.manufacturer],
    ['Model', nameplate.model_number],
    ['Serial', nameplate.serial_number],
    ['Year', nameplate.manufacture_year],
  ];
  return (
    <div className="rv-block">
      <h3 className="label-caps">Nameplate</h3>
      <dl className="kv">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className={v ? 'mono' : 'faint'}>{v || 'Not legible'}</dd>
          </div>
        ))}
      </dl>
      {nameplate.ratings.length > 0 && <p className="mono small muted">{nameplate.ratings.join(' · ')}</p>}
    </div>
  );
}

export function ReportView({
  report,
  hazards,
  nameplate,
  done,
  onToggleFollowUp,
  editedAt,
  onEdit,
}: {
  report: WorkReport;
  hazards: HazardFlag[];
  nameplate?: Nameplate;
  done: string[];
  onToggleFollowUp: (text: string, done: boolean) => void;
  editedAt?: number;
  /** Present when the technician may correct the report; absent when the job is locked. */
  onEdit?: (report: WorkReport) => void;
}) {
  const { status, overridden } = effectiveStatus(report.status, hazards);
  // The summary is model-written; open hazards come from the rules and lead it, so the model cannot leave them out.
  const openHazards = [...new Set(hazards.filter((h) => !h.resolution).map((h) => HAZARD_LABELS[h.category]))];
  const [editing, setEditing] = useState(false);
  if (editing && onEdit)
    return (
      <ReportEditor
        report={report}
        onCancel={() => setEditing(false)}
        onSave={(r) => {
          onEdit(r);
          setEditing(false);
        }}
      />
    );
  return (
    <section className="card" aria-labelledby="rv-h">
      <div className="card-head">
        <div className="grow">
          <div className="label-caps">Work report</div>
          <h2 id="rv-h" style={{ marginTop: 2 }}>
            {report.equipment || 'Work report'}
          </h2>
          {report.location && <p className="muted small">{report.location}</p>}
        </div>
        <div className="stack-sm no-print" style={{ alignItems: 'flex-end' }}>
          <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
            {editedAt && (
              <span className="tag" title={`Corrected by the technician ${new Date(editedAt).toLocaleString()}`}>
                <UserRoundPen aria-hidden="true" style={{ width: 12, height: 12 }} /> Edited by technician
              </span>
            )}
            <StateChip state={status} />
            {onEdit && (
              <button type="button" className="btn btn-quiet btn-sm no-print" onClick={() => setEditing(true)}>
                <PenLine aria-hidden="true" /> Edit
              </button>
            )}
          </div>
          {overridden && (
            <span className="override" title={`The AI suggested "${STATUS_LABEL[report.status]}". The safety guard changed it.`}>
              <TriangleAlert aria-hidden="true" />
              AI said “{STATUS_LABEL[report.status]}”, safety guard overrode
            </span>
          )}
        </div>
      </div>
      {(report.summary || openHazards.length > 0) && (
        <p className="rv-summary">
          {openHazards.length > 0 && (
            <strong className="rv-summary-hazard">
              <TriangleAlert aria-hidden="true" />
              {openHazards.join(', ')}: no action recorded yet.
            </strong>
          )}
          {report.summary}
        </p>
      )}
      {report.problem && (
        <div className="rv-block">
          <h3 className="label-caps">Fault found</h3>
          <p>{report.problem}</p>
        </div>
      )}
      <List title="Work done" items={report.actions} />
      <div className="grid grid-2">
        {report.parts.length > 0 && (
          <div className="rv-block">
            <h3 className="label-caps">Parts used</h3>
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col">Part</th>
                  <th scope="col" className="num">
                    Qty
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.parts.map((p, i) => (
                  <tr key={i}>
                    <td>{p.name}</td>
                    <td className="num mono">{p.qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {report.readings.length > 0 && (
          <div className="rv-block">
            <h3 className="label-caps">Readings</h3>
            <table className="tbl">
              <tbody>
                {report.readings.map((r, i) => (
                  <tr key={i}>
                    <th scope="row">{r.label}</th>
                    <td className="num mono">
                      {r.value} {r.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {nameplate && <NameplateView nameplate={nameplate} />}
      {report.follow_ups.length > 0 && (
        <div className="rv-block">
          <h3 className="label-caps">Follow-ups</h3>
          <ul className="followup-list">
            {report.follow_ups.map((f, i) => {
              const isDone = done.includes(f);
              return (
                <li key={i}>
                  <label className={`check ${isDone ? 'done' : ''}`}>
                    <input type="checkbox" checked={isDone} onChange={(e) => onToggleFollowUp(f, e.target.checked)} />
                    <span>{f}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Plain-language correction of the AI report: one item per line, nothing to learn. */
function ReportEditor({ report, onSave, onCancel }: { report: WorkReport; onSave: (r: WorkReport) => void; onCancel: () => void }) {
  const [f, setF] = useState({
    equipment: report.equipment,
    location: report.location,
    summary: report.summary,
    problem: report.problem,
    actions: report.actions.join('\n'),
    parts: report.parts.map(partLine).join('\n'),
    readings: report.readings.map(readingLine).join('\n'),
    follow_ups: report.follow_ups.join('\n'),
  });
  const field = (key: keyof typeof f, label: string, rows = 0, hint?: string) => (
    <label className="field">
      {label}
      {hint && <span className="hint">{hint}</span>}
      {rows ? (
        <textarea className="textarea" rows={rows} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
      ) : (
        <input className="input" value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
      )}
    </label>
  );
  return (
    <section className="card" aria-labelledby="rv-edit-h">
      <div className="card-head">
        <div className="grow">
          <h2 id="rv-edit-h">Edit report</h2>
          <p className="muted small">Correct anything the AI got wrong. Your edits are kept if you sign off; rewriting the report from the note replaces them.</p>
        </div>
      </div>
      <div className="form-grid">
        {field('equipment', 'Equipment')}
        {field('location', 'Location')}
      </div>
      {field('summary', 'Summary', 2)}
      {field('problem', 'Fault found', 2)}
      {field('actions', 'Work done', 4, 'One item per line')}
      <div className="grid grid-2">
        {field('parts', 'Parts used', 3, 'One per line, e.g. 2 x fuse')}
        {field('readings', 'Readings', 3, 'One per line, e.g. Flow temp: 68 C')}
      </div>
      {field('follow_ups', 'Follow-ups', 3, 'One per line')}
      <div className="dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            onSave({
              ...report,
              equipment: f.equipment.trim(),
              location: f.location.trim(),
              summary: f.summary.trim(),
              problem: f.problem.trim(),
              actions: linesToList(f.actions),
              parts: linesToList(f.parts).map(parsePartLine),
              readings: linesToList(f.readings).map(parseReadingLine),
              follow_ups: linesToList(f.follow_ups),
            })
          }
        >
          Save changes
        </button>
      </div>
    </section>
  );
}

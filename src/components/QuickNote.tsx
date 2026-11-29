import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { navigate, paths } from '../lib/router';
import { useSettings } from '../lib/settings';
import { newJob, requestAutoReport, saveJob } from '../lib/store';
import { customers } from '../lib/records';
import { normalize } from '../lib/validate';
import type { LedgerEntry } from '../lib/types';
import { Dialog, DialogHead } from '../ui/primitives';
import { toast } from '../ui/toast';
import { VoiceControl } from './Voice';

const EMPTY = { note: '', name: '', address: '', ledger: [] as LedgerEntry[] };

/**
 * One-tap capture for when your hands are full: speak the note, name the
 * customer if you know it, and Crawlspace writes the report straight away.
 * A stray tap outside the dialog never throws away what was dictated.
 */
export function QuickNote({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useSettings();
  const customerList = customers.use().items;
  const [form, setForm] = useState(EMPTY);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const dirty = Boolean(form.note.trim() || form.name.trim() || form.address.trim());

  const close = () => {
    setForm(EMPTY);
    setConfirmDiscard(false);
    setCapturing(false);
    onClose();
  };
  const askClose = () => (dirty ? setConfirmDiscard(true) : close());

  const saved = customerList.find((c) => c.name === form.name.trim());
  const save = (writeReport: boolean) => {
    const job = {
      ...newJob(settings.defaultLanguage),
      rawNote: form.note.trim(),
      // A saved customer picked by name brings the full contact details and links the job to the record.
      ...(saved ? { customerId: saved.id, customer: { name: saved.name, address: saved.address, email: saved.email, phone: saved.phone } } : { customer: { name: normalize.name(form.name), address: form.address.trim(), email: '', phone: '' } }),
      ledger: form.ledger,
    };
    saveJob(job);
    if (writeReport && job.rawNote) requestAutoReport(job.id);
    close();
    navigate(paths.job(job.id));
    toast(writeReport && job.rawNote ? 'Note saved. Writing the report…' : 'Note saved as a draft');
  };

  return (
    <Dialog open={open} onClose={close} onDismiss={askClose} labelledBy="qn-h" wide>
      <DialogHead id="qn-h" title="Quick note" onClose={askClose}>
        <p className="muted small">Say what you found and what you did. Readings, parts, anything odd. It is transcribed on this device when possible.</p>
      </DialogHead>
      <VoiceControl value={form.note} onChange={(note) => setForm((f) => ({ ...f, note }))} onLedger={(e) => setForm((f) => ({ ...f, ledger: [...f.ledger, e] }))} size="xl" onLiveChange={setCapturing} />
      <label className="field">
        Note
        <textarea className="textarea" rows={5} maxLength={20000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Or type it here…" />
      </label>
      <div className="form-grid">
        <label className="field">
          Customer name <span className="hint">Optional. Never sent to AI.</span>
          <input
            className="input"
            list="quick-customer-names"
            maxLength={200}
            value={form.name}
            onChange={(e) => {
              const rec = customerList.find((c) => c.name === e.target.value);
              setForm({ ...form, name: e.target.value, address: rec ? rec.address : form.address });
            }}
            autoComplete="off"
          />
          <datalist id="quick-customer-names">
            {customerList.map((c) => (
              <option key={c.id} value={c.name}>
                {c.address}
              </option>
            ))}
          </datalist>
        </label>
        <label className="field">
          Address <span className="hint">Optional</span>
          <input className="input" maxLength={400} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} autoComplete="off" />
        </label>
      </div>
      {confirmDiscard ? (
        <div className="notice warn" role="alert">
          <span className="grow">Discard this note? What you dictated or typed will be lost.</span>
          <div className="row-wrap">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDiscard(false)} autoFocus>
              Keep editing
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={close}>
              Discard
            </button>
          </div>
        </div>
      ) : (
        <div className="dialog-actions">
          {capturing && <span className="small muted grow">Stop dictation to save.</span>}
          <button type="button" className="btn btn-ghost" onClick={() => save(false)} disabled={!dirty || capturing}>
            Save draft
          </button>
          <button type="button" className="btn btn-primary" onClick={() => save(settings.autoReport)} disabled={!form.note.trim() || capturing}>
            <Sparkles aria-hidden="true" />
            {settings.autoReport ? 'Save and write report' : 'Save note'}
          </button>
        </div>
      )}
    </Dialog>
  );
}

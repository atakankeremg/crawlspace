import { useEffect, useRef, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { dismissToast, useToasts } from './toast';
import { ArrowLeft, ChevronRight, CircleCheck, Cloud, Cpu, Info, ShieldCheck, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import { goBack, linkHandler } from '../lib/router';
import { STATUS_LABEL } from '../lib/report-text';
import type { JobState } from '../lib/insights';
import type { StepWhere } from '../lib/types';

// ---------- Links ----------

export function Link({ to, className, children, onNavigate, ...rest }: { to: string; className?: string; children: ReactNode; onNavigate?: () => void } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  return (
    <a href={to} className={className} onClick={linkHandler(to, onNavigate)} {...rest}>
      {children}
    </a>
  );
}

// ---------- Dialog ----------

/**
 * A modal <dialog>; `open` drives showModal()/close(). Escape and backdrop
 * clicks call `onDismiss` when given (so a form with unsaved input can ask
 * first), otherwise `onClose`.
 */
export function Dialog({
  open,
  onClose,
  onDismiss,
  labelledBy,
  wide,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  labelledBy: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const dismiss = onDismiss ?? onClose;
  return (
    <dialog
      ref={ref}
      className={`dialog ${wide ? 'dialog-wide' : ''}`}
      aria-labelledby={labelledBy}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      {open && <div className="dialog-body">{children}</div>}
    </dialog>
  );
}

export function DialogHead({ id, title, onClose, children }: { id: string; title: string; onClose: () => void; children?: ReactNode }) {
  return (
    <div className="dialog-head">
      <div className="grow">
        <h2 id={id}>{title}</h2>
        {children}
      </div>
      <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
        <X />
      </button>
    </div>
  );
}

/** Confirmation for destructive actions; never uses window.confirm. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} labelledBy="confirm-h">
      <DialogHead id="confirm-h" title={title} onClose={onClose} />
      <div className="muted">{body}</div>
      <div className="dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}

// ---------- Toasts ----------

export function Toasts() {
  const list = useToasts();
  return (
    <div className="toasts">
      {list.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>
          {t.kind === 'error' ? <TriangleAlert aria-hidden="true" /> : t.kind === 'info' ? <Info aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}
          <span>{t.text}</span>
          {t.action && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                t.action?.run();
                dismissToast(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------- Badges ----------

const STATE_ICON: Partial<Record<JobState, LucideIcon>> = { unsafe: TriangleAlert, resolved: CircleCheck };

export function StateChip({ state }: { state: JobState }) {
  if (state === 'draft') return <span className="status status-draft">Draft</span>;
  const Icon = STATE_ICON[state];
  return (
    <span className={`status status-${state}`}>
      {Icon && <Icon aria-hidden="true" />}
      {STATUS_LABEL[state]}
    </span>
  );
}

export function SignedChip({ at }: { at: number }) {
  return (
    <span className="status status-signed" title={new Date(at).toLocaleString()}>
      <ShieldCheck aria-hidden="true" />
      Signed off
    </span>
  );
}

const WHERE: Record<StepWhere, { label: string; Icon: LucideIcon }> = {
  on_device: { label: 'On device', Icon: Cpu },
  in_cloud: { label: 'Cloud', Icon: Cloud },
  rules: { label: 'Rules', Icon: ShieldCheck },
};

export function WhereBadge({ where, engine }: { where: StepWhere; engine?: string }) {
  const { label, Icon } = WHERE[where];
  return (
    <span className={`where where-${where}`}>
      <Icon aria-hidden="true" />
      {label}
      {engine && where !== 'rules' ? ` · ${engine}` : ''}
    </span>
  );
}

// ---------- Layout helpers ----------

export function PageHead({ title, sub, eyebrow, actions, crumbs }: { title: string; sub?: ReactNode; eyebrow?: string; actions?: ReactNode; crumbs?: ReactNode }) {
  return (
    <header className="page-head">
      <div className="grow">
        {crumbs && <nav className="crumbs" aria-label="Breadcrumb">{crumbs}</nav>}
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 tabIndex={-1}>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="row-wrap">{actions}</div>}
    </header>
  );
}

export function Empty({ icon: Icon, title, children, action, as: Heading = 'h3' }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode; as?: 'h1' | 'h2' | 'h3' }) {
  return (
    <div className="empty">
      <span className="card-icon">
        <Icon aria-hidden="true" />
      </span>
      <Heading className="empty-title">{title}</Heading>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Stat({ icon: Icon, label, value, note, alert, to }: { icon: LucideIcon; label: string; value: ReactNode; note?: ReactNode; alert?: boolean; to?: string }) {
  const body = (
    <>
      <div className="stat-top">
        {label}
        <span className="card-icon">
          <Icon aria-hidden="true" />
        </span>
      </div>
      <div className="stat-value">{value}</div>
      {note && <div className="stat-note">{note}</div>}
    </>
  );
  const cls = `card stat ${alert ? 'alert' : ''}`;
  return to ? (
    <Link to={to} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** The explicit "Open" control at the end of a clickable table row. */
export function OpenCell({ to, onOpen, label }: { to?: string; onOpen?: () => void; label: string }) {
  return (
    <td className="open-cell">
      {to ? (
        <Link to={to} className="open-btn" aria-label={`Open ${label}`}>
          Open <ChevronRight aria-hidden="true" />
        </Link>
      ) : (
        <button type="button" className="open-btn" aria-label={`Open ${label}`} onClick={onOpen}>
          Open <ChevronRight aria-hidden="true" />
        </button>
      )}
    </td>
  );
}

/** A clear Back button for detail pages: back to the previous app page, or to the list it belongs to. */
export function BackButton({ to, label }: { to: string; label: string }) {
  return (
    <button type="button" className="back-btn no-print" onClick={() => goBack(to)}>
      <ArrowLeft aria-hidden="true" /> {label}
    </button>
  );
}


import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ChartColumn,
  ClipboardList,
  CloudOff,
  House,
  ListChecks,
  LogOut,
  Menu,
  Mic,
  Monitor,
  ReceiptText,
  Moon,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  Sun,
  Truck,
  UserRound,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useOnline } from '../lib/hooks';
import { isEmptyDraft, openFollowUps, openHazardCount } from '../lib/insights';
import { invoiceState } from '../lib/money';
import { invoices } from '../lib/records';
import { errorText } from '../lib/errors';
import { buildCustomerUpdate } from '../lib/pipeline';
import { navigate, paths, useLocationKey, useRoute, type Route } from '../lib/router';
import { setSearchQuery, useSearchQuery } from '../lib/search';
import { authErrorText, signInWithGoogle, signOutUser, useSession } from '../lib/session';
import { updateSettings, useSettings, type ThemePref } from '../lib/settings';
import { localBlankIds, onQuickNoteRequest } from '../lib/sample-jobs';
import { getJobs, removeJob, saveJob, useStore } from '../lib/store';
import { AiStatusCard } from './AiStatus';
import { QuickNote } from './QuickNote';
import { ConfirmDialog, Link, Toasts } from '../ui/primitives';
import { toast } from '../ui/toast';
import { Avatar, GoogleIcon } from './Account';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  match: Route['name'][];
  count?: number;
  /** What the count means, for the tooltip and screen readers. */
  hint?: string;
  alert?: boolean;
}

export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 32 32">
        <path d="M4 14 16 5l12 9v13H4z" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M4 21h24" stroke="currentColor" strokeWidth="2.4" />
        <circle cx="16" cy="25" r="1.9" fill="currentColor" />
      </svg>
    </span>
  );
}

/** Phone navigation: the main places one thumb-tap away, with Quick note in the middle. */
function TabBar({ onQuickNote, onMenu }: { onQuickNote: () => void; onMenu: () => void }) {
  const route = useRoute();
  const { jobs } = useStore();
  const follow = jobs.reduce((n, j) => n + openFollowUps(j).length, 0);
  const hazards = jobs.reduce((n, j) => n + openHazardCount(j), 0);
  const tab = (to: string, label: string, Icon: LucideIcon, match: Route['name'][], badge?: number, alert?: boolean) => (
    <Link to={to} className="tab" aria-current={match.includes(route.name) ? 'page' : undefined}>
      <span className="tab-icon">
        <Icon aria-hidden="true" />
        {badge ? <span className={`tab-badge ${alert ? 'alert' : ''}`}>{badge}</span> : null}
      </span>
      {label}
    </Link>
  );
  return (
    <nav className="tabbar" aria-label="Main (mobile)">
      {tab(paths.today, 'Today', House, ['today'], hazards || undefined, true)}
      {tab(paths.jobs(), 'Jobs', ClipboardList, ['jobs', 'job'])}
      <button type="button" className="tab tab-primary" onClick={onQuickNote}>
        <span className="tab-fab">
          <Mic aria-hidden="true" />
        </span>
        Quick note
      </button>
      {tab(paths.followups, 'Follow-ups', ListChecks, ['followups'], follow || undefined)}
      <button type="button" className="tab" onClick={onMenu}>
        <span className="tab-icon">
          <Menu aria-hidden="true" />
        </span>
        More
      </button>
    </nav>
  );
}

function useNavItems(): NavItem[][] {
  const { jobs } = useStore();
  const hazards = jobs.reduce((n, j) => n + openHazardCount(j), 0);
  const follow = jobs.reduce((n, j) => n + openFollowUps(j).length, 0);
  const open = jobs.filter((j) => !j.signedOff).length;
  const inv = invoices.use().items;
  const [now] = useState(() => Date.now());
  const unpaid = inv.filter((i) => i.status === 'sent').length;
  const overdue = inv.filter((i) => invoiceState(i, now) === 'overdue').length;
  return [
    [
      { to: paths.today, label: 'Today', icon: House, match: ['today'], count: hazards || undefined, alert: hazards > 0, hint: `${hazards} open hazard${hazards === 1 ? '' : 's'}` },
      { to: paths.jobs(), label: 'Jobs', icon: ClipboardList, match: ['jobs', 'job'], count: open || undefined, hint: `${open} not signed off` },
      { to: paths.followups, label: 'Follow-ups', icon: ListChecks, match: ['followups'], count: follow || undefined, hint: `${follow} open follow-up${follow === 1 ? '' : 's'}` },
    ],
    [
      { to: paths.invoices(), label: 'Invoices', icon: ReceiptText, match: ['invoices', 'invoice'], count: unpaid || undefined, alert: overdue > 0, hint: `${unpaid} unpaid${overdue ? `, ${overdue} overdue` : ''}` },
      { to: paths.expenses, label: 'Expenses', icon: Wallet, match: ['expenses'] },
      { to: paths.reports, label: 'Reports', icon: ChartColumn, match: ['reports'] },
    ],
    [
      { to: paths.customers, label: 'Customers', icon: Users, match: ['customers', 'customer'] },
      { to: paths.suppliers, label: 'Suppliers', icon: Truck, match: ['suppliers'] },
      { to: paths.equipment, label: 'Equipment', icon: Wrench, match: ['equipment'] },
    ],
    [
      { to: paths.privacy, label: 'Privacy & AI', icon: ShieldCheck, match: ['privacy'] },
      { to: paths.settings, label: 'Settings', icon: SettingsIcon, match: ['settings'] },
    ],
  ];
}

const SECTION_LABELS = ['Work', 'Money', 'Records', 'Account'];

function Nav({ onNavigate, onQuickNote }: { onNavigate?: () => void; onQuickNote: () => void }) {
  const route = useRoute();
  const groups = useNavItems();
  return (
    <nav className="nav" aria-label="Main">
      <Link to={paths.today} className="brand" onNavigate={onNavigate}>
        <BrandMark />
        <span>
          <span className="brand-name">Crawlspace</span>
          <span className="brand-tag">Field reports, no signal needed</span>
        </span>
      </Link>
      <button
        type="button"
        className="btn btn-primary wide"
        onClick={() => {
          onNavigate?.();
          onQuickNote();
        }}
      >
        <Mic aria-hidden="true" /> Quick note
      </button>
      {groups.map((items, i) => (
        <div key={SECTION_LABELS[i]}>
          <div className="nav-section">{SECTION_LABELS[i]}</div>
          <ul className="nav-list">
            {items.map((it) => (
              <li key={it.to}>
                <Link to={it.to} className="nav-link" aria-current={it.match.includes(route.name) ? 'page' : undefined} onNavigate={onNavigate}>
                  <it.icon aria-hidden="true" />
                  {it.label}
                  {it.count !== undefined && (
                    <span className={`nav-count ${it.alert ? 'alert' : ''}`} title={it.hint}>
                      {it.count}
                      <span className="sr-only"> {it.hint}</span>
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="nav-foot">
        <AiStatusCard />
        <UserChip />
      </div>
    </nav>
  );
}

/** The account menu opens next to whichever button opened it: upwards from the sidebar, downwards from the top bar. */
function menuFrom(where: 'side' | 'top') {
  const m = document.getElementById('user-menu');
  if (m) m.dataset.from = where;
}

function UserChip() {
  const { user, isGuest } = useSession();
  const settings = useSettings();
  const name = settings.profile.name || user?.displayName || (isGuest ? 'Guest technician' : 'Technician');
  return (
    <>
      <button type="button" className="user-chip" popoverTarget="user-menu" aria-label="Account menu" onClick={() => menuFrom("side")}>
        <Avatar name={name} photo={user?.photoURL} />
        <span className="who">
          <strong>{name}</strong>
          <span>{isGuest ? 'Guest account' : (user?.email ?? 'Signed in')}</span>
        </span>
      </button>
    </>
  );
}

function UserMenu() {
  const { user, isGuest } = useSession();
  const settings = useSettings();
  const [confirm, setConfirm] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const name = settings.profile.name || user?.displayName || (isGuest ? 'Guest technician' : 'Technician');
  const close = () => menu.current?.hidePopover();

  const google = async () => {
    close();
    try {
      await signInWithGoogle();
      toast('Signed in. Your jobs now sync across devices.');
    } catch (e) {
      const msg = authErrorText(e);
      if (msg) toast(msg, { kind: 'error' });
    }
  };

  return (
    <>
      <div ref={menu} id="user-menu" popover="auto" className="menu">
        <div className="menu-head">
          <Avatar name={name} photo={user?.photoURL} large />
          <div className="stack-sm" style={{ gap: 0, minWidth: 0 }}>
            <strong>{name}</strong>
            <span className="tiny muted">{isGuest ? 'Guest: jobs are stored on this device and in your private cloud space.' : user?.email}</span>
          </div>
        </div>
        {isGuest && (
          <button type="button" className="menu-item" onClick={() => void google()}>
            <GoogleIcon /> Sign in with Google to keep your jobs
          </button>
        )}
        <Link to={paths.settings} className="menu-item" onNavigate={close}>
          <SettingsIcon aria-hidden="true" /> Settings
        </Link>
        <Link to={`${paths.settings}#profile`} className="menu-item" onNavigate={close}>
          <UserRound aria-hidden="true" /> Profile
        </Link>
        <div className="menu-sep" />
        <div style={{ padding: '4px 6px 6px' }}>
          <ThemeSeg value={settings.theme} />
        </div>
        <div className="menu-sep" />
        <button
          type="button"
          className="menu-item danger"
          onClick={() => {
            close();
            if (isGuest) setConfirm(true);
            else void signOutUser();
          }}
        >
          <LogOut aria-hidden="true" /> Sign out
        </button>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Sign out of the guest account?"
        body="Guest jobs are tied to this guest account. After signing out they cannot be opened again. Sign in with Google first to keep them."
        confirmLabel="Sign out and lose guest jobs"
        onConfirm={() => void signOutUser()}
      />
    </>
  );
}

const THEMES: { id: ThemePref; label: string; icon: LucideIcon }[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'Auto', icon: Monitor },
];

export function ThemeSeg({ value }: { value: ThemePref }) {
  return (
    <div className="seg" role="group" aria-label="Theme">
      {THEMES.map((t) => (
        <button key={t.id} type="button" aria-pressed={value === t.id} onClick={() => updateSettings({ theme: t.id })}>
          <t.icon aria-hidden="true" />
          {t.label}
        </button>
      ))}
    </div>
  );
}

function ThemeButton() {
  const { theme } = useSettings();
  const order: ThemePref[] = ['system', 'light', 'dark'];
  const next = order[(order.indexOf(theme) + 1) % order.length];
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;
  return (
    <button type="button" className="icon-btn" onClick={() => updateSettings({ theme: next })} aria-label={`Theme: ${theme}. Switch to ${next}`} title={`Theme: ${theme}`}>
      <Icon />
    </button>
  );
}

/** The query is kept in memory, never in the URL, so customer names don't end up in history or logs. */
function SearchBox() {
  const route = useRoute();
  const q = useSearchQuery();
  return (
    <form
      className="search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (route.name !== 'jobs') navigate(paths.jobs());
      }}
    >
      <Search aria-hidden="true" />
      <input
        type="search"
        value={q}
        onChange={(e) => {
          setSearchQuery(e.target.value);
          if (route.name !== 'jobs' && e.target.value.trim()) navigate(paths.jobs());
        }}
        placeholder="Search jobs, customers, serial numbers…"
        aria-label="Search jobs"
      />
    </form>
  );
}

const TITLES: Record<Route['name'], string> = {
  today: 'Today',
  jobs: 'Jobs',
  job: 'Job',
  followups: 'Follow-ups',
  customers: 'Customers',
  customer: 'Customer',
  equipment: 'Equipment',
  privacy: 'Privacy & AI',
  settings: 'Settings',
  legal: 'Privacy & terms',
  invoices: 'Invoices',
  invoice: 'Invoice',
  expenses: 'Expenses',
  suppliers: 'Suppliers',
  reports: 'Reports',
  not_found: 'Not found',
};

/** Jobs opened with "New job" and left empty are discarded once the technician moves on. */
function useDiscardEmptyDrafts() {
  const { jobs } = useStore();
  const route = useRoute();
  const current = route.name === 'job' ? route.id : null;
  useEffect(() => {
    // Read the store directly: a just-unmounted editor may have flushed its last edit in this commit.
    for (const j of getJobs()) {
      if (!localBlankIds.has(j.id) || j.id === current || !isEmptyDraft(j)) continue;
      localBlankIds.delete(j.id);
      removeJob(j.id);
    }
  }, [jobs, current]);
}

/** Customer updates requested while offline are drafted as soon as the connection returns. */
function useQueueDrain(online: boolean) {
  const { jobs } = useStore();
  const draining = useRef(new Set<string>());
  // A job whose queued update failed is not retried on every keystroke; it waits for the next reconnect.
  const failed = useRef(new Set<string>());
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current) failed.current.clear();
    wasOnline.current = online;
    if (!online) return;
    for (const job of jobs) {
      if (!job.customerUpdateQueued || !job.report || draining.current.has(job.id) || failed.current.has(job.id)) continue;
      draining.current.add(job.id);
      buildCustomerUpdate(job)
        .then((built) => {
          // Patch only what the drain owns onto the latest version of the job.
          const cur = getJobs().find((x) => x.id === job.id);
          if (!cur) return;
          saveJob({
            ...cur,
            customerUpdate: built.customerUpdate,
            customerUpdateQueued: false,
            customerUpdateError: undefined,
            ledger: [...cur.ledger, ...built.ledger.slice(job.ledger.length)],
            updatedAt: Date.now(),
          });
          toast(`Customer update drafted for ${cur.customer.name || cur.title || 'a queued job'}`);
        })
        .catch((e: unknown) => {
          failed.current.add(job.id);
          const cur = getJobs().find((x) => x.id === job.id);
          if (cur) saveJob({ ...cur, customerUpdateError: errorText(e), updatedAt: Date.now() });
        })
        .finally(() => draining.current.delete(job.id));
    }
  }, [online, jobs]);
}

export function AppShell({ children }: { children: ReactNode }) {
  const online = useOnline();
  const route = useRoute();
  const { pendingIds } = useStore();
  const drawer = useRef<HTMLDialogElement>(null);
  const [quick, setQuick] = useState(false);
  useQueueDrain(online);
  useDiscardEmptyDrafts();
  useEffect(() => onQuickNoteRequest(() => setQuick(true)), []);
  // The installed app's "Quick note" shortcut opens /?quick=1.
  useEffect(() => {
    if (new URLSearchParams(location.search).get('quick') !== '1') return;
    navigate(paths.today, { replace: true });
    requestAnimationFrame(() => setQuick(true));
  }, []);

  useEffect(() => {
    document.title = `${TITLES[route.name]} · Crawlspace`;
  }, [route.name]);

  // Move focus to the new page's heading so keyboard and screen-reader users know the page changed.
  const firstRoute = useRef(true);
  const locationKey = useLocationKey();
  const pathname = new URL(locationKey, location.origin).pathname;
  useEffect(() => {
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    requestAnimationFrame(() => document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true }));
  }, [pathname]);

  const closeDrawer = () => drawer.current?.close();
  const openQuick = () => setQuick(true);

  return (
    <div className="app">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Nav onQuickNote={openQuick} />
      <dialog ref={drawer} className="drawer" aria-label="Menu" onClick={(e) => e.target === e.currentTarget && closeDrawer()}>
        <Nav onNavigate={closeDrawer} onQuickNote={openQuick} />
        <button type="button" className="icon-btn drawer-close" onClick={closeDrawer} aria-label="Close menu">
          <X />
        </button>
      </dialog>
      <div className="main-col">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" onClick={() => drawer.current?.showModal()} aria-label="Open menu">
            <Menu />
          </button>
          <span className="topbar-title desktop-only">{TITLES[route.name]}</span>
          <SearchBox />
          <div className="topbar-right">
            {pendingIds.size > 0 && (
              <span className="pill pill-warn" title="Saved on this device. Syncs automatically when the connection returns.">
                <CloudOff aria-hidden="true" />
                <span className="pill-label">{pendingIds.size} waiting to sync</span>
              </span>
            )}
            <span className={`pill ${online ? 'pill-ok' : 'pill-off'}`} role="status">
              {online ? <Wifi aria-hidden="true" /> : <WifiOff aria-hidden="true" />}
              <span className="pill-label">{online ? 'Online' : 'Offline'}</span>
            </span>
            <ThemeButton />
            <TopbarAvatar />
          </div>
        </header>
        <main className="content" id="main">
          {children}
        </main>
      </div>
      <TabBar onQuickNote={openQuick} onMenu={() => drawer.current?.showModal()} />
      <UserMenu />
      <QuickNote open={quick} onClose={() => setQuick(false)} />
      <Toasts />
    </div>
  );
}

function TopbarAvatar() {
  const { user, isGuest } = useSession();
  const settings = useSettings();
  const name = settings.profile.name || user?.displayName || (isGuest ? 'Guest' : 'Technician');
  return (
    <button type="button" className="icon-btn mobile-only" popoverTarget="user-menu" aria-label="Account menu" onClick={() => menuFrom("top")}>
      <Avatar name={name} photo={user?.photoURL} />
    </button>
  );
}


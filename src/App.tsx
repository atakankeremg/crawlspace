import { useEffect, useState } from 'react';
import { MapPinOff } from 'lucide-react';
import { LogoMark } from './components/Brand';
import { AppShell } from './components/AppShell';
import { loadRemoteConfig } from './lib/firebase';
import { paths, useRoute } from './lib/router';
import { useSession } from './lib/session';
import { useStore } from './lib/store';
import { customers, expenses, invoices, suppliers } from './lib/records';
import { JobPage } from './pages/JobPage';
import { Jobs } from './pages/Jobs';
import { Privacy } from './pages/Privacy';
import { Equipment, FollowUps } from './pages/Records';
import { CustomerPage, Customers } from './pages/Customers';
import { InvoicePage, Invoices } from './pages/Invoices';
import { Expenses, Suppliers } from './pages/Expenses';
import { Reports } from './pages/Reports';
import { Settings } from './pages/Settings';
import { Legal } from './pages/Legal';
import { Today } from './pages/Today';
import { Welcome } from './pages/Welcome';
import { Empty, Link } from './ui/primitives';

function Page() {
  const route = useRoute();
  const { ready } = useStore();
  const recordsReady = [customers.use(), suppliers.use(), invoices.use(), expenses.use()].every((r) => r.ready);
  // Never show "all clear" or empty states before the first snapshot (from cache or server) arrives.
  if ((!ready || !recordsReady) && route.name !== 'settings') {
    return <QuietLoading />;
  }
  switch (route.name) {
    case 'today':
      return <Today />;
    case 'jobs':
      return <Jobs status={route.status} />;
    case 'job':
      return <JobPage id={route.id} />;
    case 'followups':
      return <FollowUps />;
    case 'customers':
      return <Customers />;
    case 'customer':
      return <CustomerPage ckey={route.key} />;
    case 'equipment':
      return <Equipment />;
    case 'invoices':
      return <Invoices status={route.status} />;
    case 'invoice':
      return <InvoicePage id={route.id} />;
    case 'expenses':
      return <Expenses />;
    case 'suppliers':
      return <Suppliers />;
    case 'reports':
      return <Reports />;
    case 'privacy':
      return <Privacy />;
    case 'legal':
      return <Legal />;
    case 'settings':
      return <Settings />;
    default:
      return (
        <Empty as="h1" icon={MapPinOff} title="Page not found" action={<Link to={paths.today} className="btn btn-ghost">Go to Today</Link>}>
          This address does not match any page in Crawlspace.
        </Empty>
      );
  }
}

/** Start-up screen; on a weak signal, restoring the session can take a while, so say so. */
/** Waiting for the first records: nothing for a moment (no flash), then the mark, quietly. */
function QuietLoading() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setShow(true), 700);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div className="splash splash-inline" role="status" style={{ opacity: show ? 1 : 0 }}>
      <LogoMark size={44} className="splash-mark" />
      <span className="sr-only">Loading your records</span>
    </div>
  );
}

function Starting() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 4000);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div className="splash" role="status">
      <LogoMark size={72} className="splash-mark" />
      {slow ? <p>Restoring your session. The signal looks weak; this can take up to a minute.</p> : <span className="sr-only">Loading Crawlspace</span>}
    </div>
  );
}

export default function App() {
  const session = useSession();
  const route = useRoute();

  useEffect(() => {
    void loadRemoteConfig();
  }, []);

  // The privacy notice must be readable before anyone signs in.
  if (route.name === 'legal' && session.status !== 'signed_in') return <Legal standalone />;
  if (session.status === 'loading') return <Starting />;
  if (session.status === 'signed_out') return <Welcome />;
  return (
    <AppShell>
      <Page />
    </AppShell>
  );
}

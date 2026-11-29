import { useEffect, useState } from 'react';
import { LoaderCircle, MapPinOff } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { loadRemoteConfig } from './lib/firebase';
import { paths, useRoute } from './lib/router';
import { useSession } from './lib/session';
import { useStore } from './lib/store';
import { JobPage } from './pages/JobPage';
import { Jobs } from './pages/Jobs';
import { Privacy } from './pages/Privacy';
import { CustomerPage, Customers, Equipment, FollowUps } from './pages/Records';
import { Settings } from './pages/Settings';
import { Legal } from './pages/Legal';
import { Today } from './pages/Today';
import { Welcome } from './pages/Welcome';
import { Empty, Link } from './ui/primitives';

function Page() {
  const route = useRoute();
  const { ready } = useStore();
  // Never show "all clear" or empty states before the first snapshot (from cache or server) arrives.
  if (!ready && route.name !== 'settings') {
    return (
      <div className="empty" style={{ minHeight: '50dvh', justifyContent: 'center' }}>
        <LoaderCircle className="spin" aria-hidden="true" />
        <p>Loading your jobs…</p>
      </div>
    );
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
function Starting() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSlow(true), 4000);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div className="empty" style={{ minHeight: '100dvh', justifyContent: 'center' }} role="status">
      <LoaderCircle className="spin" aria-hidden="true" />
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

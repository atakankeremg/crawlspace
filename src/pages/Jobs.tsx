import { useState } from 'react';
import { ClipboardList, Plus, SearchX } from 'lucide-react';
import { JobRow } from '../components/JobRow';
import { JOB_FILTERS, jobState, matchesFilter, matchesQuery } from '../lib/insights';
import { navigate, paths } from '../lib/router';
import { useSettings } from '../lib/settings';
import { useStore } from '../lib/store';
import { setSearchQuery, useSearchQuery } from '../lib/search';
import { createBlankJob } from '../lib/sample-jobs';
import type { Job } from '../lib/types';
import { Empty, PageHead } from '../ui/primitives';
import { SamplePicker } from './Today';

type Sort = 'newest' | 'oldest' | 'urgent';
const URGENCY = { unsafe: 0, needs_follow_up: 1, draft: 2, resolved: 3 } as const;

function sortJobs(jobs: Job[], sort: Sort): Job[] {
  if (sort === 'oldest') return jobs.toSorted((a, b) => a.createdAt - b.createdAt);
  if (sort === 'urgent') return jobs.toSorted((a, b) => URGENCY[jobState(a)] - URGENCY[jobState(b)] || b.createdAt - a.createdAt);
  return jobs.toSorted((a, b) => b.createdAt - a.createdAt);
}

export function Jobs({ status }: { status: string }) {
  const { jobs, pendingIds, ready } = useStore();
  const q = useSearchQuery();
  const settings = useSettings();
  const [sort, setSort] = useState<Sort>('newest');
  const searched = jobs.filter((j) => matchesQuery(j, q));
  const visible = sortJobs(
    searched.filter((j) => matchesFilter(j, status)),
    sort,
  );

  return (
    <>
      <PageHead
        title="Jobs"
        sub={ready ? `${jobs.length} job${jobs.length === 1 ? '' : 's'}${q ? `, ${searched.length} matching “${q}”` : ''}` : 'Loading…'}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => createBlankJob(settings.defaultLanguage)}>
            <Plus aria-hidden="true" /> New job
          </button>
        }
      />
      <div className="row-wrap between" style={{ marginBottom: 14 }}>
        <div className="chips scroll-x" role="group" aria-label="Filter jobs">
          {JOB_FILTERS.map((f) => {
            const count = searched.filter((j) => matchesFilter(j, f.id)).length;
            return (
              <button key={f.id} type="button" className="chip" aria-pressed={status === f.id} onClick={() => navigate(paths.jobs({ status: f.id }), { replace: true })}>
                {f.label} <span className="count">{count}</span>
              </button>
            );
          })}
        </div>
        <label className="row small muted">
          Sort
          <select className="select" style={{ width: 'auto', minHeight: 36 }} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="urgent">Most urgent first</option>
          </select>
        </label>
      </div>
      {jobs.length > 0 && (
        <div className="row-wrap small muted" style={{ marginBottom: 12 }}>
          Samples:
          <SamplePicker compact />
        </div>
      )}

      <section className="card card-flush">
        {visible.length > 0 ? (
          <ul className="rows">
            {visible.map((j) => (
              <li key={j.id}>
                <JobRow job={j} pending={pendingIds.has(j.id)} />
              </li>
            ))}
          </ul>
        ) : jobs.length === 0 && ready ? (
          <Empty icon={ClipboardList} title="No jobs yet" action={<SamplePicker compact />}>
            Record a quick note on site, or open a sample job to see the whole flow.
          </Empty>
        ) : (
          <Empty icon={SearchX} title="No jobs match" action={<button type="button" className="btn btn-ghost" onClick={() => {
                setSearchQuery('');
                navigate(paths.jobs(), { replace: true });
              }}>Clear search and filters</button>}>
            Try another word, or a different filter.
          </Empty>
        )}
      </section>
    </>
  );
}

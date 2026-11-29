import { ChevronRight, CloudOff, Cpu, Cloud } from 'lucide-react';
import { jobState, jobTitle, openHazardCount, relativeTime } from '../lib/insights';
import { paths } from '../lib/router';
import type { Job } from '../lib/types';
import { Link, SignedChip, StateChip } from '../ui/primitives';

function whereSummary(job: Job) {
  const ai = job.ledger.filter((e) => e.where !== 'rules');
  if (ai.length === 0) return null;
  const cloud = ai.filter((e) => e.where === 'in_cloud').length;
  return cloud === 0 ? (
    <span className="where where-on_device" title="Every AI step for this job ran on this device">
      <Cpu aria-hidden="true" /> All on device
    </span>
  ) : (
    <span className="where where-in_cloud" title={`${cloud} of ${ai.length} AI steps used the cloud`}>
      <Cloud aria-hidden="true" /> {cloud} cloud step{cloud > 1 ? 's' : ''}
    </span>
  );
}

export function JobRow({ job, pending, showCustomer = true }: { job: Job; pending?: boolean; showCustomer?: boolean }) {
  const hazards = openHazardCount(job);
  return (
    <Link to={paths.job(job.id)} className="row-link">
      <span className="row-title">{jobTitle(job)}</span>
      <span className="row-sub">
        <StateChip state={jobState(job)} />
        {job.signedOff && <SignedChip at={job.signedOff} />}
        {showCustomer && job.customer.name && <span className="dotsep">{job.customer.name}</span>}
        <span className="dotsep">{relativeTime(job.createdAt)}</span>
        {hazards > 0 && <span className="dotsep bad-text">{hazards} open hazard{hazards > 1 ? 's' : ''}</span>}
      </span>
      <span className="row-side">
        {pending && (
          <span className="sync" title="Saved on this device. Syncs when online.">
            <CloudOff aria-hidden="true" /> Not synced
          </span>
        )}
        <span className="desktop-only">{whereSummary(job)}</span>
        <ChevronRight aria-hidden="true" />
      </span>
    </Link>
  );
}

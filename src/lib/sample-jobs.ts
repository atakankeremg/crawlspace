import { preparePhoto } from './image';
import { SAMPLE_JOBS } from './samples';
import { navigate, paths } from './router';
import { newJob, requestAutoReport, saveJob, setPendingNameplate } from './store';
import type { Customer, Job } from './types';

/** Creates one of the fictional sample jobs and queues its report (and nameplate photo). */
export async function createSampleJob(key: string): Promise<string | null> {
  const s = SAMPLE_JOBS.find((x) => x.key === key);
  if (!s) return null;
  let job: Job = { ...newJob(s.language), title: s.label, customer: s.customer, rawNote: s.note };
  if (s.nameplate) {
    try {
      const blob = await (await fetch(s.nameplate)).blob();
      const { thumb } = await preparePhoto(blob);
      job = { ...job, photos: [{ id: crypto.randomUUID(), thumb }] };
      setPendingNameplate(job.id, blob);
    } catch {
      /* the sample photo is optional */
    }
  }
  saveJob(job);
  requestAutoReport(job.id);
  return job.id;
}

const QUICK_NOTE_EVENT = 'crawlspace:quick-note';

export function openQuickNote(): void {
  window.dispatchEvent(new Event(QUICK_NOTE_EVENT));
}

export function onQuickNoteRequest(fn: () => void): () => void {
  window.addEventListener(QUICK_NOTE_EVENT, fn);
  return () => window.removeEventListener(QUICK_NOTE_EVENT, fn);
}

/** Blank jobs opened in this tab; only these are discarded automatically if left empty. */
export const localBlankIds = new Set<string>();

export function createBlankJob(language: string, customer?: Customer): void {
  const job = customer ? { ...newJob(language), customer: { ...customer } } : newJob(language);
  localBlankIds.add(job.id);
  saveJob(job);
  navigate(paths.job(job.id));
}

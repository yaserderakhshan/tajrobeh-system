import { hash } from './site-lib.mjs';

// Reconcile previously merged but unpublished snippet code against an explicitly
// reviewed historical live version. The regular live equality/CAS guards still apply.
export function snippetBaseline({ entry, repository, file, before, git }) {
  const reviewed = entry.reviewedBaseline;
  if (reviewed === undefined) return repository;
  if (!reviewed || Object.keys(reviewed).sort().join(',') !== 'liveHash,repositoryHash,revision' ||
      !/^[a-f0-9]{40}$/.test(reviewed.revision) ||
      !/^[a-f0-9]{16}$/.test(reviewed.liveHash) || !/^[a-f0-9]{16}$/.test(reviewed.repositoryHash)) {
    throw new Error('Invalid reviewed snippet baseline');
  }
  if (repository === null || hash(repository) !== reviewed.repositoryHash) {
    throw new Error('Reviewed snippet baseline no longer matches repository; remove or review it again');
  }
  git('merge-base', '--is-ancestor', reviewed.revision, before);
  const baseline = git('show', `${reviewed.revision}:${file}`);
  if (hash(baseline) !== reviewed.liveHash) throw new Error('Reviewed live baseline hash mismatch');
  return baseline;
}

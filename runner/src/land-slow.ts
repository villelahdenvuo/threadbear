// How long a landing's check may take, and what happens when it's slow.
//
// A copy's own changes must land in minutes: past SLOW_CHECK_MS a thread is
// started to find out why while the check still runs, and at CHECK_MAX_MS
// (land-machine.ts) the check stops. A branch that brings in a release of
// Mike's (a refs/threadbear/upstream/* ref main doesn't have yet) is checked
// for as long as it takes: that's his whole release, not one change.

import { untrustedGit } from './safe-git.ts';

export const SLOW_CHECK_MS = 10 * 60_000;
export const RELEASE_CHECK_MAX_MS = 4 * 3600_000;
const RELEASE_REFS = 'refs/threadbear/upstream/';

async function git(cwd: string, args: string[]): Promise<{ ok: boolean; out: string }> {
  try {
    const r = await untrustedGit(cwd, args, { timeoutMs: 20_000 });
    return { ok: r.ok, out: r.stdout };
  } catch {
    return { ok: false, out: '' };
  }
}

// Whether HEAD brings in a release main doesn't have. Unsure is "no": the
// short limit is the safe side.
export async function bringsInRelease(cwd: string, main: string): Promise<boolean> {
  const refs = await git(cwd, ['for-each-ref', '--format=%(objectname)', RELEASE_REFS]);
  if (!refs.ok) return false;
  for (const sha of new Set(refs.out.split('\n').filter(Boolean))) {
    if ((await git(cwd, ['merge-base', '--is-ancestor', sha, 'HEAD'])).ok &&
        !(await git(cwd, ['merge-base', '--is-ancestor', sha, main])).ok) return true;
  }
  return false;
}

export type SlowCheck = { branch: string; commit: string; check: string; repo: string; worktree: string; minutes: number };

// What the investigating thread is told. It reads, measures and reports: it
// changes nothing on the landing and kills nothing it didn't start.
export function slowCheckBrief(s: SlowCheck): string {
  return [
    `The landing check for ${s.branch} (${s.commit.slice(0, 9)}) in ${s.worktree} has run ${s.minutes} min and is still going. A landing should take under 10 min; at 30 it is stopped.`,
    '',
    'Find out why it is slow, now, while it still runs. Split the work across parallel subagents, one per question:',
    '1. What is using the CPU, disk and memory on this Mac now (ps, top, iostat, load). Which of it is check work, from which worktree, and which is other apps.',
    `2. Which check steps and test files are running or ran long (${s.repo}/.git/threadbear-land-times.log, the check output, ps of node --test). Which test files are slow and what they wait on.`,
    '3. Why each test file reran instead of being skipped as passed (scripts/check-cache.mjs: changed files, check files in every key, the release skip).',
    '4. Other checks or landings running at the same time (.git/threadbear-land-queue, check.sh in other slots).',
    '',
    'Do not touch the landing\'s branch or worktree, and do not kill processes you did not start. Report to Ville in a few lines: the cause with numbers, and the fix you recommend. Ask before making it.',
  ].join('\n');
}

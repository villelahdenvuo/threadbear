// A small git repo holding just what deploy-backend.mjs reads at this
// checkout's HEAD (backend-snapshot.mjs's EXPORT_PATHS and the backfills
// list), for tests that run it with --dry-run. Given the whole checkout,
// every run checked all ~3700 of its objects first (deploy-git.mjs's
// verifyRepositoryObjects): 20 s or more each at a light load, and
// deploy-backend-self-hosted.test.ts, with about 15 runs, took 930 s under a
// landing's load (9 Dec 2026). Here it's about 180 files. The same paths
// hold the same files, so their tree ids are the checkout's.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { tmpDir } from './tmp.ts';

// Plain .mjs files with no types, loaded by URL as backend-stones.test.ts loads its.
const { EXPORT_PATHS } = (await import(pathToFileURL(path.join(import.meta.dirname, '..', '..', 'scripts', 'backend-snapshot.mjs')).href)) as { EXPORT_PATHS: string[] };
const { MIGRATIONS_FILE } = (await import(pathToFileURL(path.join(import.meta.dirname, '..', '..', 'scripts', 'backend-stones.mjs')).href)) as { MIGRATIONS_FILE: string };

const checkout = path.resolve(import.meta.dirname, '../../..');
let made: string | undefined;

function git(dir: string, args: string[], input?: Buffer): Buffer {
  const r = spawnSync('git', ['-C', dir, '-c', 'core.autocrlf=false', ...args], { input, maxBuffer: 512 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${String(r.stderr)}`);
  return r.stdout;
}

// Made once per test process; removed when it exits.
export function backendRepo(): string {
  if (made) return made;
  const dir = tmpDir();
  const paths = [...new Set<string>([...EXPORT_PATHS, MIGRATIONS_FILE, '.gitattributes'])];
  const present = git(checkout, ['ls-tree', '--name-only', 'HEAD', '--', ...paths]).toString('utf8').split('\n').filter(Boolean);
  const tar = git(checkout, ['archive', '--format=tar', 'HEAD', '--', ...present]);
  const x = spawnSync('tar', ['-x', '-C', dir], { input: tar });
  if (x.status !== 0) throw new Error(`tar failed: ${String(x.stderr)}`);
  git(dir, ['init', '-q']);
  git(dir, ['add', '-A']);
  git(dir, ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'backend files']);
  made = dir;
  return dir;
}

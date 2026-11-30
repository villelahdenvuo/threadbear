// makeHarness: a whole Runner with fake adapters. The lighter helpers are in
// basics.ts, exported again here; a test that doesn't need a Runner imports
// them from there.
import './clean-env.ts';
import os from 'node:os';
import type { Config } from '../../src/config.ts';
import { ensureHome } from '../../src/config.ts';
import { ThreadStore } from '../../src/store.ts';
import { Runner, type Notification, type RunnerDeps } from '../../src/runner.ts';
import { FakeClock } from '../../src/clock.ts';
import { nullLogger } from '../../src/log.ts';
import { TRUST_ALL } from '../../src/patch-trust.ts';
import { CODEX_FLAGS, FakeAccounts, FakeAdapter, testConfig, tmpDir } from './basics.ts';

export * from './basics.ts';

export type Harness = {
  home: string;
  cfg: Config;
  clock: FakeClock;
  adapter: FakeAdapter;
  codex: FakeAdapter; // Codex-style flags, archives
  runner: Runner;
  store: ThreadStore;
  notes: Notification[];
  events(threadId: string): any[];
  restart(): Harness;
};

export function makeHarness(home = tmpDir(), cfgExtra: Partial<Config> = {}, depsExtra: Partial<RunnerDeps> = {}): Harness {
  ensureHome(home);
  const cfg = testConfig(home, cfgExtra);
  const clock = new FakeClock();
  const adapter = new FakeAdapter();
  const codex = new FakeAdapter('codex', { ...CODEX_FLAGS, archives: true });
  const store = new ThreadStore(home);
  const runner = new Runner({
    config: cfg,
    store,
    adapters: { claude: adapter, codex },
    accounts: new FakeAccounts(),
    clock,
    log: nullLogger,
    defer: (fn) => fn(),
    // Patch trust has its own tests; the rest load every patch file.
    patchTrust: TRUST_ALL,
    // Never the real ~/.threadbear/patches: trusted as above, a home patch
    // would run its live commands (gh and the like) in every test's runner.
    // Tyler Lusk's fork found it: a Mac with a few home patches took over 40
    // minutes on the quick check and failed its timing tests (9 Nov 2026).
    // The preload makes HOME private, and all fixture temps live under it.
    // A sibling temp root would make ancestor scans walk past HOME.
    panelsRoot: os.homedir(),
    // Never touch a real Claude config dir from a test.
    copyTranscript: () => false,
    subagentTranscript: () => null,
    // Never probe the real network: the API is always there unless a test says.
    reachable: async () => true,
    // Setup and hooks at normal priority: on a busy Mac a background shell
    // can miss a test's wait. background.test.ts covers the real path.
    backgroundJobs: false,
    ...depsExtra,
  });
  const notes: Notification[] = [];
  runner.onNotification((n) => notes.push(n));
  runner.start();
  return {
    home,
    cfg,
    clock,
    adapter,
    codex,
    runner,
    store,
    notes,
    events: (threadId) =>
      notes.filter((n) => n.method === 'thread.event' && n.params.threadId === threadId).map((n) => (n as any).params.event),
    restart: () => makeHarness(home, cfgExtra, depsExtra),
  };
}

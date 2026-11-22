// Builds every server shape the scenarios use. The mock API answers 200 during the builds, because
// route extraction bootstraps the application and therefore runs the initializer.
//
//   node scripts/build.mjs            every build the ladder and scripts/noinit.mjs use
//   node scripts/build.mjs legacy     only the ones whose name contains "legacy"
import { spawn } from 'node:child_process';
import { startNode, waitForPort, stop, root } from './lib/lab.mjs';

const builds = [
  { name: 'modern (as generated)', args: ['build'], out: 'dist/ng-crash' },
  {
    name: 'modern-zone',
    args: ['build', '--configuration', 'production,zone'],
    out: 'dist/modern-zone',
  },
  {
    name: 'fastify',
    args: ['build', '--configuration', 'production,fastify'],
    out: 'dist/fastify',
  },
  { name: 'legacy', args: ['run', 'ng-crash:build-legacy'], out: 'dist/legacy' },
  {
    name: 'legacy-workaround',
    args: ['run', 'ng-crash:build-legacy:production,workaround'],
    out: 'dist/legacy-workaround',
  },
  // scripts/noinit.mjs: the same failing call made from a component or a resolver, no initializer.
  { name: 'noinit', args: ['build', '--configuration', 'production,noinit'], out: 'dist/noinit' },
  {
    name: 'noinit-zone',
    args: ['build', '--configuration', 'production,noinit-zone'],
    out: 'dist/noinit-zone',
  },
  {
    name: 'legacy-noinit',
    args: ['run', 'ng-crash:build-legacy:production,noinit'],
    out: 'dist/legacy-noinit',
  },
];

const filter = process.argv[2];
const selected = filter ? builds.filter((b) => b.name.includes(filter)) : builds;

function ng(args) {
  return new Promise((resolve) => {
    // The Angular CLI's JS entry point, run with this Node binary: no shell, same on every OS.
    const child = spawn(process.execPath, ['node_modules/@angular/cli/bin/ng.js', ...args], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, NG_CLI_ANALYTICS: 'false' },
    });
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

const api = startNode('api', ['backend/api.mjs'], { env: { API_STATUS: '200' } });
let failed = false;
try {
  await waitForPort(4401, { handle: api });
  for (const build of selected) {
    console.log(`\n=== ${build.name} -> ${build.out}`);
    const code = await ng(build.args);
    if (code !== 0) {
      console.error(`build "${build.name}" failed with exit code ${code}`);
      failed = true;
      break;
    }
  }
} finally {
  await stop(api);
}
process.exit(failed ? 1 : 0);

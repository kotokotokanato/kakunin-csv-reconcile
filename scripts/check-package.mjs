import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, copyFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, relative, isAbsolute, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const npmCli = process.env.npm_execpath;
assert.ok(npmCli?.endsWith('.js'), 'Run this check with npm run test:package');
const temporary = await mkdtemp(join(tmpdir(), 'kakunin-csv-package-'));
const run = (args, cwd = root) => execFileSync(process.execPath, args, {
  cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
});
try {
  const [packed] = JSON.parse(run([npmCli, 'pack', '--json', '--ignore-scripts', '--pack-destination', temporary]));
  const expected = [
    'package.json', 'lib/core.cjs', 'lib/core.d.cts', 'lib/index.js', 'lib/index.d.ts',
    'examples/reconcile.mjs', 'README.md', 'README.ja.md', 'LICENSE', 'CHANGELOG.md', 'PROVENANCE.md',
  ].sort();
  assert.deepEqual(packed.files.map(file => file.path).sort(), expected, 'Unexpected package contents');
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  assert.equal(Object.keys(pkg.dependencies ?? {}).length, 0);
  assert.ok(!pkg.scripts.preinstall && !pkg.scripts.install && !pkg.scripts.postinstall);
  await writeFile(join(temporary, 'package.json'), '{"private":true,"type":"module"}\n');
  run([npmCli, 'install', '--ignore-scripts', '--no-audit', '--no-fund', '--offline', join(temporary, packed.filename)], temporary);
  run(['--input-type=module', '--eval', `import assert from 'node:assert/strict'; import api, {parseCSV} from 'kakunin-csv-reconcile'; assert.equal(parseCSV('id\\n001').rows[0].id,'001'); assert.equal(api.parseCSV,parseCSV);`], temporary);
  run(['--input-type=commonjs', '--eval', `const assert=require('node:assert/strict'); const core=require('kakunin-csv-reconcile'); assert.equal(core.parseCSV('id\\n001').rows[0].id,'001');`], temporary);
  await copyFile(join(root, 'examples/reconcile.mjs'), join(temporary, 'example.mjs'));
  run(['example.mjs'], temporary);
  for (const name of ['esm.mts', 'commonjs.cts']) {
    await copyFile(join(root, 'test/types', name), join(temporary, name));
  }
  run([join(root, 'node_modules/typescript/lib/tsc.js'), '--noEmit', '--strict', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', 'esm.mts', 'commonjs.cts'], temporary);
  const regression = (await readFile(join(root, 'test/regression.cjs'), 'utf8')).replaceAll("'../lib/core.cjs'", "'kakunin-csv-reconcile'");
  await writeFile(join(temporary, 'regression.cjs'), regression);
  run(['regression.cjs'], temporary);
  console.log(`PASS packed artifact: ${expected.length} allowed files; offline install, ESM/CJS, example, TypeScript, 33 regression cases`);
} finally {
  const tempParent = await realpath(tmpdir());
  const tempTarget = await realpath(temporary);
  const within = relative(tempParent, tempTarget);
  assert.ok(within && !within.startsWith('..') && !isAbsolute(within) && basename(tempTarget).startsWith('kakunin-csv-package-'), 'Refusing cleanup outside the task temporary directory');
  await rm(temporary, { recursive: true, force: true });
}

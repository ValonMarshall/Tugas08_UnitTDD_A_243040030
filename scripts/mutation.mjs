// Mutation: hapus pemeriksaan fingerprint untuk key yang sudah dipakai, pada SALINAN sementara.
// Kode asli di src/ tidak diubah. Mutation dianggap terdeteksi hanya jika ada test yang gagal
// karena AssertionError (bukan galat sintaks/import/setup).
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = new URL('..', import.meta.url).pathname;
const tmp = mkdtempSync(join(tmpdir(), 'mut-'));
for (const d of ['src', 'test', 'support']) cpSync(join(root, d), join(tmp, d), { recursive: true });
writeFileSync(join(tmp, 'package.json'), readFileSync(join(root, 'package.json')));

const target = join(tmp, 'src/submitEnrollment.js');
const original = readFileSync(target, 'utf8');
const line = "    if (prior.fingerprint !== fingerprint) return { code: 'IDEMPOTENCY_CONFLICT' };\n";
if (!original.includes(line)) { console.error('Baris target mutation tidak ditemukan; mutation TIDAK diterapkan.'); process.exit(2); }
writeFileSync(target, original.replace(line, '    // MUTATION: pemeriksaan fingerprint dihapus\n'));

const run = (cwd) => spawnSync(process.execPath, ['--test', '--test-reporter=spec'], { cwd, encoding: 'utf8' });

console.log('== Suite pada kode ASLI ==');
const base = run(root);
console.log((base.stdout.match(/ℹ (tests|pass|fail) \d+/g) || []).join(' | '));

console.log('\n== Suite pada kode MUTASI (fingerprint dihapus) ==');
const mut = run(tmp);
const out = mut.stdout + mut.stderr;
console.log(out.split('\n').filter((l) => /✖|✔|ℹ (tests|pass|fail)|AssertionError|\+ actual|^\s+[+-] /.test(l)).join('\n'));

const setupError = /SyntaxError|ERR_MODULE_NOT_FOUND|Cannot find module|ReferenceError/.test(out);
const assertionFail = /AssertionError \[ERR_ASSERTION\]/.test(out);
const killed = mut.status !== 0 && assertionFail && !setupError;
console.log(`\nHasil mutation: ${killed ? 'TERDETEKSI (killed) oleh assertion perilaku' : 'LOLOS atau galat setup - perlu analisis'}`);

console.log('\n== Suite pada kode ASLI setelah mutation (kode benar dikembalikan/tidak pernah diubah) ==');
const after = run(root);
console.log((after.stdout.match(/ℹ (tests|pass|fail) \d+/g) || []).join(' | '), `exit=${after.status}`);
rmSync(tmp, { recursive: true, force: true });
process.exit(killed && after.status === 0 ? 0 : 1);

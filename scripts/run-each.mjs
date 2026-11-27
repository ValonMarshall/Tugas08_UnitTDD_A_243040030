// Menjalankan setiap test SENDIRI dalam urutan acak untuk membuktikan kemandirian test.
// (node:test pada Node 22.23 tidak punya opsi --test-randomize.)
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const src = readFileSync(new URL('../test/submitEnrollment.test.js', import.meta.url), 'utf8');
const ids = [...src.matchAll(/it\('(UT\d+)\s/g)].map((m) => m[1]);
for (let i = ids.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [ids[i], ids[j]] = [ids[j], ids[i]];
}
console.log('Urutan acak:', ids.join(' '));
let failed = 0;
for (const id of ids) {
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--test-name-pattern', `^${id} `], { encoding: 'utf8' });
  // Tepat satu test UTxx yang dijalankan (pass dihitung dari baris 'ok N - UTxx'), tidak ada yang gagal.
  const ran = (r.stdout.match(/^\s*ok \d+ - UT\d+ /gm) || []).length;
  const pass = ran === 1 && /^# fail 0$/m.test(r.stdout) && r.status === 0;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${id} (dijalankan sendiri)`);
  if (!pass) failed++;
}
console.log(failed === 0 ? `Semua ${ids.length} test lulus saat dijalankan sendiri.` : `${failed} test gagal.`);
process.exit(failed === 0 ? 0 : 1);

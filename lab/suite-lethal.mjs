import { run, save } from './fuzz.mjs';
import fs from 'node:fs';

/**
 * Takes every value the reachability sweep showed steering the outbound call and asks the only
 * question left: does it end the process on the shape that exits (CommonEngine + zone.js)?
 */
const sweep = JSON.parse(fs.readFileSync(new URL('./evidence/grammar-fastify.json', import.meta.url)));
const steered = sweep.filter((r) => r.outboundHits.length && r.outboundHits.some((h) => h.status >= 400 && h.status <= 599));

const cases = steered.map((r) => ({
  id: r.id,
  headers: Object.entries(r.sent),
  target: r.target ?? '/products/42',
  note: r.note,
}));

console.log(`suite: ${cases.length} values that steered the call at a 4xx/5xx, now against CommonEngine + zone.js\n`);
const results = await run('legacy-tight', cases);
const killed = results.filter((r) => r.process.startsWith('EXITED'));
console.log(`\nended the process: ${killed.length} of ${results.length}`);
save('lethal-legacy', results);

import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
const here = import.meta.dirname;
const id = crypto.randomUUID();
await sleep(10);
const data = structuredClone({ here, id, text: await readFile(new URL('./index.js', import.meta.url), 'utf8') });
console.log(data.id);

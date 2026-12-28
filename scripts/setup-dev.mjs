// Runs before `npm run dev` and `npm run preview`. The server won't start without a settings
// file, so this makes one with a random secret and leaves everything else blank.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const isNew = !existsSync('.dev.vars');
const before = readFileSync(isNew ? '.dev.vars.example' : '.dev.vars', 'utf8');
const after = before.replace(/^AUTH_SECRET=[ \t]*$/m, `AUTH_SECRET=${randomBytes(32).toString('hex')}`);
if (isNew || after !== before) {
  writeFileSync('.dev.vars', after);
  console.log('Set up .dev.vars for your local settings. Git ignores it.');
}

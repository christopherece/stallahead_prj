// Runs before `npm run dev`. The server won't start without a settings file, so make a blank one.
import { constants, copyFileSync } from 'node:fs';

try {
  copyFileSync('.dev.vars.example', '.dev.vars', constants.COPYFILE_EXCL);
  console.log('Created .dev.vars for your local settings. Git ignores it.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
}

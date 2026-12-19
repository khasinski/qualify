import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const dir = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'gtmb-site-answers');
export const file = join(dir, 'reader.json');

export function savedChoice() {
  try {
    return JSON.parse(readFileSync(file, 'utf8')).choice;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

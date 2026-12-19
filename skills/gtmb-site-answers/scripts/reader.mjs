import { mkdirSync, writeFileSync, realpathSync } from 'node:fs';
import { dir, file, savedChoice } from './preference.mjs';
import { pathToFileURL } from 'node:url';
import { localAvailable } from './crawl.mjs';

const choices = ['local', 'cloud', 'node'];
export function chooseReader({ local, mcp, key, choice }) {
  if (choice === 'node') return 'node';
  if (local) return 'firecrawl-local';
  if (mcp) return 'firecrawl-mcp';
  if (key) return 'firecrawl-api';
  return choices.includes(choice) ? 'node' : 'ask';
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [action, value] = process.argv.slice(2);
  if (action === 'remember') {
    if (!choices.includes(value)) throw new Error('Expected local, cloud or node');
    mkdirSync(dir, { recursive:true, mode:0o700 });
    writeFileSync(file, JSON.stringify({ choice:value }) + '\n', { mode:0o600 });
  } else if (action === 'check') {
    const choice = savedChoice();
    const local = choice !== 'node' && await localAvailable();
    const reader = chooseReader({ local, mcp:value === '--mcp',
      key:Boolean(process.env.FIRECRAWL_API_KEY?.trim()), choice });
    console.log(reader);
  } else throw new Error('Usage: reader.mjs check [--mcp] | remember local|cloud|node');
}

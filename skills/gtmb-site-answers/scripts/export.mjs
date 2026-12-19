import { realpathSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cacheRoot } from './crawl.mjs';
import { pathToFileURL } from 'node:url';

function check(ok, message) {
  if (!ok) throw new Error(message);
}

const text = value => typeof value === 'string' && value.trim().length > 0;
function url(value) {
  check(text(value) && /^https?:\/\//i.test(value), 'Expected an HTTP(S) URL');
  const parsed = new URL(value);
  check(!parsed.username && !parsed.password, 'Remove URL credentials');
  return value;
}

function index(rows, key, label) {
  check(Array.isArray(rows) && rows.length, 'Expected nonempty ' + label);
  const map = new Map();
  for (const row of rows) {
    const id = row?.[key];
    check(text(id) && !map.has(id), label + ': missing or duplicate ' + key + ' ' + id);
    map.set(id, row);
  }
  return map;
}

const clean = value => value.normalize('NFC').replace(/\s+/gu, ' ').trim();

function cachedTexts(cache, website, id) {
  check(cache && text(cache.root) && cache.root === (cacheRoot(website) ?? new URL(website).href),
    id + ': missing cache or wrong site root');
  const pages = index(cache.pages, 'url', id + ' cached pages');
  const texts = new Map();
  for (const [address, page] of pages) {
    check(text(page.text), id + ': missing cached page text for ' + address);
    texts.set(address, clean(page.text));
  }
  return texts;
}

export function normalize(request, findings, loadCache = () => undefined) {
  const sites = index(request.sites, 'id', 'sites');
  const questions = index(request.questions, 'id', 'questions');
  const results = index(findings, 'site_id', 'findings');
  const companies = Object.create(null);
  let position = 0;
  for (const [site_id, site] of sites) {
    position++;
    const website = url(site.url);
    const result = results.get(site_id);
    check(result, 'Missing site ' + site_id);
    const { checked_at, pages, failed } = result;
    check(text(checked_at) && checked_at.endsWith('Z') && Number.isFinite(Date.parse(checked_at)),
      site_id + ': expected UTC timestamp');
    check(Array.isArray(pages) && Array.isArray(failed) && pages.length + failed.length,
      site_id + ': record attempted pages');
    [...pages, ...failed].forEach(url);
    // A negative search result depends on the pages read even when no quote was found.
    const cache = pages.length ? loadCache(site_id, position) : null;
    const texts = pages.length ? cachedTexts(cache, website, site_id) : new Map();
    const failures = new Set([...failed, ...(cache?.failed ?? []).map(f => f.url)]);
    for (const address of pages) {
      check(!failures.has(address), site_id + ': cannot count failed page as read: ' + address);
      check(texts.has(address), site_id + ': page not cached: ' + address);
    }
    const answers = index(result.answers, 'question_id', site_id);
    const byQuestion = Object.create(null);
    for (const [question_id, q] of questions) {
      const pair = site_id + '/' + question_id;
      const item = answers.get(question_id);
      check(item && text(q.text), pair + ': missing question or answer');
      const { answer, reason, comment, evidence } = item;
      check(text(comment) && Array.isArray(evidence), pair + ': expected comment and evidence array');
      const sources = evidence.map(source => {
        check(pages.includes(source?.url) && text(source.quote), pair + ': invalid quote or unread URL');
        const quote = clean(source.quote);
        check(texts.get(source.url).includes(quote), pair + ': quote not found on ' + source.url);
        return { url: source.url, quote };
      });
      if (answer === 'unknown') {
        check((reason === 'not_found' && pages.length) ||
          (reason === 'inaccessible' && failed.length) ||
          (reason === 'conflicting' && new Set(sources.map(s => s.quote.trim())).size >= 2),
          pair + ': invalid unknown reason or missing supporting pages');
      } else {
        check(['yes', 'no'].includes(answer) && reason === 'supported' && sources.length,
          pair + ': expected yes/no with evidence or unknown');
      }
      byQuestion[question_id] = { answer, reason, comment, evidence: sources };
    }
    companies[site_id] = { website, checked_at, pages, failed, answers: byQuestion };
    check(answers.size === questions.size, site_id + ': unexpected question');
  }
  check(results.size === sites.size, 'Unexpected site');
  return {
    questions: Object.fromEntries([...questions].map(([id, q]) => [id, q.text])),
    companies
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [request, findings, output, cacheDir] = process.argv.slice(2);
  check(output, 'Usage: node export.mjs request.json findings.json output.json cache-dir');
  const read = path => JSON.parse(readFileSync(path, 'utf8'));
  const data = normalize(read(request), read(findings), (id, position) => {
    check(cacheDir, id + ': reported reads require a cache directory');
    return read(join(cacheDir, position + '.json'));
  });
  const counts = { yes: 0, no: 0, unknown: 0 };
  for (const site of Object.values(data.companies)) {
    for (const item of Object.values(site.answers)) counts[item.answer]++;
  }
  writeFileSync(output, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ companies: Object.keys(data.companies).length,
    answers: counts.yes + counts.no + counts.unknown, ...counts }));
}

import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}
const text = s => typeof s === 'string' && s.trim().length > 0;
const domain = website => {
  const url = new URL(website);
  requireValue(/^https?:$/.test(url.protocol) && !url.username && !url.password, 'Invalid website');
  return url.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
};

export function start({ target = null, questions, expected = {} }, known = []) {
  requireValue(target === null || (Number.isSafeInteger(target) && target > 0), 'Invalid target');
  requireValue(questions && !Array.isArray(questions) && typeof questions === 'object' &&
    Object.keys(questions).length && Object.entries(questions).every(([id,q]) => text(id) && text(q)),
    'Supply a nonempty question map');
  for (const [id,value] of Object.entries(expected)) {
    requireValue(Object.hasOwn(questions,id) && ['yes','no'].includes(value), 'Invalid expected answer');
  }
  // `known` are companies already in a result file: they are not new, so not checked or counted again.
  return { target, batch:target, known, already_saved:0, questions, expected, rounds:[], allowed:3, pending:[], companies:{}, matches:[], stopped:false };
}

export function status(state) {
  const { target, matches, rounds, pending, companies, stopped, allowed } = state;
  const remaining = target === null ? null : target - matches.length;
  const expansions = Math.max(0, rounds.length - 1);
  let action;
  if (remaining === 0) action = 'complete';
  else if (stopped) action = 'stopped';
  else if (pending.length) action = 'check';
  else if (!rounds.length) action = 'search';
  else if (target === null && !state.wanted) action = 'complete';
  else if (expansions >= allowed) action = 'confirm';
  else action = 'expand';
  const last = rounds.at(-1);
  const continuation = ['expand','confirm'].includes(action) && last?.has_more === true
    ? { search_id:last.search_id, more:true } : null;
  const more = pending.length > 0 || last?.has_more === true;
  return { action, continuation, more, already_saved:state.already_saved ?? 0, target, matched:matches.length, remaining, checked:Object.keys(companies).length,
    expansions, next:action === 'check' ? pending.slice(0, remaining ?? pending.length) : [] };
}

function qualifies(state, company) {
  const ids = Object.keys(state.questions);
  requireValue(Object.keys(company.answers).length === ids.length, 'Unexpected answer count');
  let fit = true;
  for (const id of ids) {
    const item = company.answers[id];
    requireValue(item && ['yes','no','unknown'].includes(item.answer) && text(item.comment),
      'Missing or invalid answer for ' + id);
    if (item.answer !== 'unknown') {
      requireValue(item.reason === 'supported' && Array.isArray(item.evidence) && item.evidence.length &&
        item.evidence.every(e => text(e.quote) && company.pages.includes(e.url) && !company.failed.includes(e.url)),
        'Missing evidence for ' + id);
    }
    if (item.answer !== (Object.hasOwn(state.expected,id) ? state.expected[id] : 'yes')) fit = false;
  }
  return fit;
}

export function advance(state, command, input) {
  const { action, next } = status(state);
  if (command === 'stop') {
    state.stopped = true;
  } else if (command === 'more') {
    requireValue(action === 'complete', 'Nothing to reopen: ' + action);
    // One yes, one more batch: as many again as were asked for, or one page when no number was
    // given. What is left of the last page comes first; a new page only when nothing is left.
    requireValue(state.pending.length || state.rounds.at(-1)?.has_more === true, 'No more results');
    if (state.batch) state.target = state.matches.length + state.batch;
    else state.wanted = !state.pending.length;
  } else if (command === 'continue') {
    requireValue(action === 'confirm', 'No confirmation pending');
    state.allowed += 3;
  } else if (command === 'page') {
    requireValue(['search','expand'].includes(action), 'Cannot fetch now: ' + action);
    const { search_id, companies } = input;
    requireValue(text(search_id) && Array.isArray(companies), 'Expected a completed search page');
    const seen = new Set(state.rounds.flatMap(r => r.domains));
    const known = new Set(state.known);
    const domains = [];
    for (const { website, name } of companies) {
      if (!text(website)) continue;
      const id = domain(website);
      if (text(name)) {
        state.names ??= {};
        if (!Object.hasOwn(state.names,id)) state.names[id] = clean(name);
      }
      domains.push(id);
      if (!seen.has(id)) {
        if (known.has(id)) state.already_saved++;
        else state.pending.push({ id, url:website });
      }
      seen.add(id);
    }
    state.rounds.push({ search_id, domains, has_more:input.has_more });
    state.wanted = false;
  } else if (command === 'skip') {
    requireValue(action === 'check' && text(input.reason), 'Explain the duplicate or scope mismatch');
    const index = state.pending.findIndex(site => site.id === input.id);
    requireValue(index >= 0, 'Unknown pending domain');
    state.pending.splice(index,1);
    (state.skipped ??= []).push({id:input.id, reason:input.reason});
  } else if (command === 'answers') {
    requireValue(action === 'check', 'No sites pending');
    const keys = Object.keys(state.questions);
    requireValue(Object.keys(input.questions).length === keys.length &&
      keys.every(k => input.questions[k] === state.questions[k]), 'Question set changed');
    const ids = Object.keys(input.companies);
    requireValue(ids.length && ids.length <= next.length, 'Invalid batch size');
    for (const {id} of next.slice(0,ids.length)) {
      const company = input.companies[id];
      requireValue(company && domain(company.website) === id, 'Expected next website: ' + id);
      if (qualifies(state,company)) state.matches.push(id);
      state.companies[id] = company;
    }
    state.pending.splice(0,ids.length);
  } else throw new Error('Unknown command');
}

export function selected(state) {
  return { questions:state.questions, companies:Object.fromEntries(state.matches.map(id=>[id,state.companies[id]])) };
}

const clean = value => value.replace(/\s+/gu,' ').trim();
const columns = ['company','website','why_fit','domain','checked_at','questions','evidence'];
const legacy = ['domain','website','checked_at','questions','evidence'];
// A cell that starts like a formula would run when the file is opened in a spreadsheet.
const cell = value => '"' + String(value ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"','""') + '"';

function parseCsv(source) {
  const rows = [];
  let row = [], value = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (source[i+1] === '"') { value += c; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(value); value = ''; }
    else if (c === '\n') { row.push(value); rows.push(row); row = []; value = ''; }
    else if (c !== '\r') value += c;
  }
  if (value || row.length) rows.push([...row, value]);
  return rows.filter(r => r.some(Boolean));
}

// The rows of the result file, or nothing when it does not exist yet.
function savedRows(source) {
  const [header, ...rows] = parseCsv(source);
  if (header?.join() === legacy.join()) {
    return rows.map(([id,website,...details]) => [id,website,'',id,...details]);
  }
  requireValue(!header || header.join() === columns.join(), 'The file has other columns; use another file');
  return rows;
}
export const savedDomains = source => savedRows(source).map(r => r[3]);

// One result file per run, named by the local date and time it started.
export function fileName(date) {
  const two = n => String(n).padStart(2,'0');
  return 'qualified_by_icp_' + date.getFullYear() + '-' + two(date.getMonth()+1) + '-' + two(date.getDate()) +
    '_' + two(date.getHours()) + '-' + two(date.getMinutes()) + '.csv';
}
// Every company saved in the folder, across all runs, once.
const allSaved = folder => [...new Set(readdirSync(folder).filter(n => /^qualified_by_icp.*\.csv$/.test(n))
  .flatMap(n => savedDomains(readFileSync(join(folder,n),'utf8'))))];

// Adds the qualified companies to the rows already in the file, one row per domain.
export function qualifiedCsv(state, existing = '') {
  const byDomain = new Map(savedRows(existing).map(r => [r[3], r]));
  const table = [];
  for (const [index,id] of state.matches.entries()) {
    const company = state.companies[id];
    const answers = Object.keys(state.questions).map(q => ({ question:state.questions[q], ...company.answers[q] }));
    const name = state.names?.[id] || id;
    const why = [...new Set(answers.map(a => clean(a.comment)))].join(' ');
    if (index >= (state.savedCount ?? 0) && !byDomain.has(id)) table.push({company:name, website:company.website, why_fit:why});
    byDomain.set(id, [name, company.website, why, id, company.checked_at,
      answers.map(a => a.question + ' ' + a.answer).join(' | '),
      answers.map(a => (a.evidence ?? []).map(e => e.quote + ' (' + e.url + ')').join('; ')).join(' | ')
    ]);
  }
  const lines = [columns, ...byDomain.values()].map(r => r.map(cell).join(','));
  return { text:lines.join('\n') + '\n', rows:byDomain.size, added:table.length, table };
}

function useTemporaryFolder(state, error) {
  if (state.temporary || !['EACCES','EPERM','EROFS','ENOENT','ENOTDIR','ENOSPC','EDQUOT'].includes(error.code)) throw error;
  state.file = join(mkdtempSync(join(tmpdir(),'qualify-')),fileName(new Date()));
  state.temporary = true;
}

function replaceFile(path, contents) {
  const temp = path + '.' + process.pid + '.tmp';
  try {
    writeFileSync(temp,contents,{flag:'wx',mode:0o600});
    renameSync(temp,path);
  } catch (error) {
    if (error.code !== 'EEXIST' && existsSync(temp)) rmSync(temp,{force:true});
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [file, command, arg] = process.argv.slice(2);
  const read = path => JSON.parse(readFileSync(path,'utf8'));
  const save = (path,value) => writeFileSync(path,JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});
  if (command === 'init') requireValue(process.argv[5], 'Usage: run.mjs state.json init plan.json <person folder>');
  let state;
  if (command === 'init') {
    const folder = resolve(process.argv[5]);
    state = { ...start(read(arg)), file:join(folder, fileName(new Date())) };
    try {
      state.known = allSaved(folder);
      const base = state.file.slice(0,-4);
      for (let n=2; existsSync(state.file); n++) state.file = base + '_' + n + '.csv';
    } catch (error) {
      useTemporaryFolder(state,error);
    }
  } else state = read(file);
  if (command === 'csv') {
    let result;
    try {
      result = qualifiedCsv(state, existsSync(state.file) ? readFileSync(state.file,'utf8') : '');
      if (result.rows) replaceFile(state.file,result.text);
    } catch (error) {
      useTemporaryFolder(state,error);
      result ??= qualifiedCsv(state);
      if (result.rows) replaceFile(state.file,result.text);
    }
    state.savedCount = state.matches.length;
    replaceFile(file,JSON.stringify(state,null,2)+'\n');
    const { rows, added, table } = result;
    const total = new Set([...(state.temporary ? state.known : []), ...allSaved(dirname(state.file))]).size;
    console.log(JSON.stringify({ file:rows ? state.file : null, rows, added, table, total,
      temporary:!!state.temporary, ...status(state) }));
    process.exit(0);
  }
  if (command === 'init') save(file,state);
  else if (command === 'export') save(arg,selected(state));
  else if (command !== 'status') {
    advance(state,command,arg ? read(arg) : undefined);
    replaceFile(file,JSON.stringify(state,null,2)+'\n');
  }
  console.log(JSON.stringify(status(state)));
}

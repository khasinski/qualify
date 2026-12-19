import { savedChoice } from './preference.mjs';
import { lookup } from 'node:dns';
import { realpathSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { get } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { pathToFileURL } from 'node:url';

// Only public HTTPS pages. Resolve once per connection and connect to that address.
const blocked = new BlockList();
for (const range of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8',
  '169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.168.0.0/16',
  '198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']) {
  const [ip, bits] = range.split('/');
  blocked.addSubnet(ip, Number(bits));
}
function publicLookup(host, options, done) {
  lookup(host, { family: 4 }, (err, ip) => {
    if (err) return done(err);
    if (blocked.check(ip)) return done(new Error('Non-public address'));
    done(null, ip, 4);
  });
}

function resolveLink(raw, base) {
  try {
    const u = new URL(raw, base);
    const host = name => name.replace(/^www\./, '');
    if (u.protocol !== 'https:' || u.port || u.username || u.password ||
        !u.hostname.includes('.') || isIP(u.hostname) ||
        host(u.hostname) !== host(new URL(base).hostname)) return;
    if (/\.(png|jpe?g|gif|webp|svg|zip|mp4|mp3|exe|pdf|css|js)$/i.test(u.pathname) ||
        /(?:^|\/)(?:logout|signout|checkout|cart|unsubscribe)(?:\/|$)/i.test(u.pathname) ||
        /[?&](add-to-cart|action|delete|unsubscribe)=/i.test(u.search)) return;
    u.hash = '';
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$)/i.test(key)) u.searchParams.delete(key);
    }
    return u.href;
  } catch { return; }
}

export function cacheRoot(url) {
  return resolveLink(url, url);
}

async function download(url) {
  const res = await new Promise((resolve, reject) => {
    get(url, { agent: false, family: 4, lookup: publicLookup, signal: AbortSignal.timeout(12000),
      headers: { Accept: 'text/html', 'User-Agent': 'GTMB-Site-Answers/1.0' } },
    resolve).on('error', reject);
  });
  const status = res.statusCode;
  if (status >= 300 || !/text\/html|application\/xhtml/i.test(res.headers['content-type'] || '')) {
    res.destroy();
    if ([301,302,303,307,308].includes(status) && res.headers.location)
      return { redirect: res.headers.location };
    throw new Error('HTTP ' + status + ' or non-HTML response');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of res) {
    size += chunk.length;
    if (size > 4_000_000) throw new Error('HTML exceeds 4 MB');
    chunks.push(chunk);
  }
  const charset = res.headers['content-type'].match(/charset=["']?([\w-]+)/i)?.[1];
  return { html: new TextDecoder(charset || 'utf-8').decode(Buffer.concat(chunks)) };
}

const entities = { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', rsquo:'’', lsquo:'‘', ndash:'–' };
function decode(s) {
  return s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, key) => {
    if (!key.startsWith('#')) return Object.hasOwn(entities, key) ? entities[key] : whole;
    const n = Number(key.slice(1).replace(/^x/i, '0x'));
    return n <= 0x10ffff ? String.fromCodePoint(n) : whole;
  });
}
const plain = html => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g,' ').trim();
function extract(html, url) {
  const body = html.replace(/<!--[\s\S]*?-->/g,' ')
    .replace(/<(script|style|svg|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
  const links = new Map();
  for (const [, attrs, label] of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const attr = attrs.match(/\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!attr) continue;
    const href = resolveLink(decode(attr[1] ?? attr[2] ?? attr[3]), url);
    if (href && href !== url && !links.get(href)) links.set(href, plain(label).slice(0,160));
  }
  return { url, text: plain(body), links: [...links].map(([url,label]) => ({url,label})) };
}

// MCP can return the document directly. The REST API wraps it in data.
export function firecrawlPage(payload, url) {
  const doc = payload?.data ?? payload;
  if (payload?.success === false || !doc) throw new Error('Firecrawl scrape failed');
  const meta = doc.metadata ?? {};
  if (meta.statusCode >= 400) throw new Error('Page HTTP ' + meta.statusCode);
  const finalUrl = resolveLink(meta.url || meta.sourceURL || url, url);
  if (!finalUrl) throw new Error('Firecrawl redirect outside allowed scope');
  if (typeof doc.html !== 'string' || !plain(doc.html)) throw new Error('Missing Firecrawl HTML');
  return { html: doc.html, finalUrl, provider: 'firecrawl' };
}

const local = 'http://127.0.0.1:3002';
export async function localAvailable(send = fetch) {
  try {
    const response = await send(local + '/', { redirect:'error', signal:AbortSignal.timeout(1500) });
    return response.ok && (await response.json()).message === 'Firecrawl API';
  } catch {
    return false;
  }
}

async function requestPage(url, endpoint, headers, send) {
  const response = await send(endpoint + '/v2/scrape', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(45000),
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, formats: ['html'], onlyMainContent: false })
  });
  if (!response.ok) throw new Error('Firecrawl API HTTP ' + response.status);
  return firecrawlPage(await response.json(), url);
}

export async function scrape(url, token, send = fetch) {
  if (!token) throw new Error('Missing FIRECRAWL_API_KEY');
  return requestPage(url, 'https://api.firecrawl.dev', { Authorization:'Bearer ' + token }, send);
}

export async function localPage(url, send = fetch) {
  if (!await localAvailable(send)) throw new Error('Local Firecrawl unavailable');
  const page = await requestPage(url, local, {}, send);
  return { ...page, provider:'firecrawl-local' };
}

async function autoRead(url) {
  try {
    return await localPage(url);
  } catch (error) {
    if (/^(Page HTTP |Firecrawl redirect)/.test(error.message)) throw error;
    if (error.message !== 'Local Firecrawl unavailable')
      console.error('Local Firecrawl: ' + error.message + '. Reading directly.');
    return download(url);
  }
}

// One explicit navigation per turn. The model decides whether evidence is sufficient.
export async function visit(state, raw, fetchPage = download) {
  let url = resolveLink(raw, state.root);
  if (!url || (url !== state.root && !state.pages.some(p => p.links.some(l => l.url === url))))
    throw new Error('Use the public HTTPS start URL or a discovered same-site link');
  const via = [];
  try {
    while (true) {
      if (state.pages.some(p => p.via.includes(url)) || state.failed.some(f => f.via.includes(url))) return;
      if (via.includes(url) || via.length >= 5) throw new Error('Redirect limit');
      via.push(url);
      const page = await fetchPage(url);
      if (page.redirect) {
        url = resolveLink(page.redirect, url);
        if (!url) throw new Error('Redirect outside allowed scope');
        continue;
      }
      if (page.finalUrl && page.finalUrl !== url) {
        url = page.finalUrl;
        if (state.pages.some(p => p.via.includes(url))) return;
        via.push(url);
      }
      const result = extract(page.html, url);
      if (!result.text) throw new Error('Empty page');
      state.pages.push({ ...result, via, provider:page.provider ?? 'node' });
      return;
    }
  } catch (error) {
    state.failed.push({ url: via.at(-1), via, error: error.message });
  }
}

export function focus(state, terms) {
  const fold = s => s.toLowerCase().replace(/[-_/]/g,' ');
  const needles = [...new Set(terms.map(fold).filter(Boolean))];
  const seen = new Set([...state.pages,...state.failed].flatMap(p => p.via));
  const links = new Map();
  const matches = [];
  for (const page of state.pages) {
    const text = fold(page.text);
    const snippets = [];
    for (const needle of needles) {
      let start = 0;
      for (let count = 0; count < 5; count++) {
        const i = text.indexOf(needle, start);
        if (i < 0) break;
        snippets.push(page.text.slice(Math.max(0,i-120),i+needle.length+220));
        start = i + needle.length;
      }
    }
    if (snippets.length || !needles.length) matches.push({url:page.url,
      snippets:needles.length ? [...new Set(snippets)] : [page.text.slice(0,600)]});
    for (const link of page.links) {
      if (seen.has(link.url)) continue;
      const title = fold(link.label + ' ' + new URL(link.url).pathname);
      const score = needles.filter(t => title.includes(t)).length;
      if (!links.has(link.url) || score > links.get(link.url).score)
        links.set(link.url, { ...link, score, from:page.url });
    }
  }
  const candidates = [...links.values()].filter(l => !needles.length || l.score)
    .sort((a,b) => b.score-a.score).slice(0,15);
  return { pages:state.pages.map(p => p.url), providers:state.pages.map(p => p.provider), failed:state.failed, matches, candidates };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args[0] === '--check-local') {
    console.log(await localAvailable() ? 'firecrawl-local' : 'unavailable');
    process.exit(0);
  }
  const [file, target] = args.splice(0,2);
  let reader = savedChoice() === 'node' ? download : autoRead;
  if (args[0] === '--local') {
    args.shift();
    reader = localPage;
  } else if (args[0] === '--node') {
    args.shift();
    reader = download;
  } else if (args[0] === '--firecrawl') {
    args.shift();
    reader = url => scrape(url, process.env.FIRECRAWL_API_KEY);
  } else if (args[0] === '--import') {
    const [, source] = args.splice(0,2);
    reader = url => firecrawlPage(JSON.parse(readFileSync(source, 'utf8')), url);
  }
  const terms = args;
  if (!target) throw new Error('Usage: node crawl.mjs cache.json URL|- [terms...]');
  const fresh = !existsSync(file);
  const state = fresh ? { root:cacheRoot(target), pages:[], failed:[] }
    : JSON.parse(readFileSync(file,'utf8'));
  if (!state.root) throw new Error('Start with a public HTTPS page');
  if (target !== '-') {
    const failures = state.failed.length;
    await visit(state, target, reader);
    // Service failures must not mark the company site as unreachable or poison retries.
    if (reader !== download && reader !== autoRead && state.failed.length > failures) {
      const error = state.failed.at(-1).error;
      if (!error.startsWith('Page HTTP ')) throw new Error(error);
    }
    writeFileSync(file, JSON.stringify(state), { flag:fresh ? 'wx' : 'w', mode:0o600 });
  }
  console.log(JSON.stringify(focus(state, terms),null,2));
}

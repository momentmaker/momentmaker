import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const BLOCK_URL = 'https://orchurate.com/profile/block.md';
export const START = '<!-- orchard:start -->';
export const END = '<!-- orchard:end -->';
export const MAX_BYTES = 32 * 1024;
const ALLOWED = 'https://orchurate.com/';
const WEEKLY_LINE = '**This week in the orchard:**';
const TAGS = new Set(['table', 'tr', 'td', 'a', 'picture', 'source', 'img']);
const TIMEOUT_MS = 20_000;

export function validateBlock(block) {
  const bytes = Buffer.byteLength(block, 'utf8');
  if (block.trim() === '') throw new Error('block is empty');
  if (bytes > MAX_BYTES) throw new Error(`block is ${bytes} bytes, over the ${MAX_BYTES} byte limit`);
  if (/<script|<iframe|<!--/i.test(block)) throw new Error('block contains a script, iframe or comment');
  if (/\son[a-z]+\s*=/i.test(block)) throw new Error('block contains an event handler attribute');
  if (/\b(?:href|src|srcset)\s*=\s*(?!")/i.test(block)) throw new Error('block has an href, src or srcset that is not double-quoted');
  for (const m of block.matchAll(/\b(href|src|srcset)\s*=\s*"([^"]*)"/gi)) {
    if (!m[2].startsWith(ALLOWED)) throw new Error(`${m[1]} points outside orchurate.com: ${m[2]}`);
  }
  for (const m of block.matchAll(/\]\(([^)]*)\)/g)) {
    if (!m[1].startsWith(ALLOWED)) throw new Error(`markdown link points outside orchurate.com: ${m[1]}`);
  }
  if (!block.startsWith(WEEKLY_LINE)) throw new Error('block does not start with the weekly line');
  if (block.split('<table>').length !== 2 || block.split('</table>').length !== 2) throw new Error('block must hold exactly one table');
  for (const m of block.matchAll(/<\/?([a-z][a-z0-9-]*)/gi)) {
    if (!TAGS.has(m[1].toLowerCase())) throw new Error(`block contains a <${m[1]}> tag`);
  }
  if (/^\s*\[[^\]]+\]:/m.test(block)) throw new Error('block contains a reference link definition');
  if (/https?:\/\/|www\./i.test(block.replace(/\b(?:href|src|srcset)\s*=\s*"[^"]*"/gi, ''))) throw new Error('block contains a bare URL');
  return block;
}

export function replaceBlock(readme, block) {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start < 0 || end < 0) throw new Error('README is missing the orchard markers');
  if (readme.indexOf(START, start + 1) >= 0 || readme.indexOf(END, end + 1) >= 0) throw new Error('README has more than one pair of orchard markers');
  if (end < start) throw new Error('orchard markers are out of order');
  return `${readme.slice(0, start + START.length)}\n\n${block.trim()}\n\n${readme.slice(end)}`;
}

export async function fetchBlock(fetchFn = fetch, url = BLOCK_URL) {
  const res = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status !== 200) throw new Error(`fetching ${url} returned ${res.status}`);
  return res.text();
}

export async function updateReadme(path, fetchFn = fetch) {
  const block = validateBlock(await fetchBlock(fetchFn));
  const readme = await readFile(path, 'utf8');
  const next = replaceBlock(readme, block);
  if (next === readme) return false;
  await writeFile(path, next);
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log((await updateReadme('README.md')) ? 'README updated' : 'README unchanged');
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

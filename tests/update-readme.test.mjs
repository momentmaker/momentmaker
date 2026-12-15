import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { END, MAX_BYTES, replaceBlock, START, updateReadme, validateBlock } from '../scripts/update-readme.mjs';

const BLOCK = '**This week in the orchard:** kept grew 12 lines\n\n<table><tr><td><a href="https://orchurate.com/p/kept/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://orchurate.com/profile/tree-kept-night.svg"><img alt="kept" src="https://orchurate.com/profile/tree-kept-day.svg"></picture></a></td></tr></table>\n';
const README = `# top\n\n${START}\nold\n${END}\n\nbottom\n`;
const fakeFetch = (status, body) => async () => ({ status, text: async () => body });

describe('replaceBlock', () => {
  it('replaces only what lies between the markers', () => {
    // #when
    const next = replaceBlock(README, BLOCK);

    // #then
    assert.ok(next.startsWith(`# top\n\n${START}\n\n**This week`));
    assert.ok(next.endsWith(`</table>\n\n${END}\n\nbottom\n`));
    assert.ok(!next.includes('old'));
  });

  it('is stable when run twice', () => {
    // #then
    assert.equal(replaceBlock(replaceBlock(README, BLOCK), BLOCK), replaceBlock(README, BLOCK));
  });

  it('refuses a README with missing, reversed or repeated markers', () => {
    // #then
    assert.throws(() => replaceBlock('# no markers\n', BLOCK), /missing the orchard markers/);
    assert.throws(() => replaceBlock(`${END}\n${START}\n`, BLOCK), /out of order/);
    assert.throws(() => replaceBlock(`${README}${START}\n${END}\n`, BLOCK), /more than one pair/);
  });
});

describe('validateBlock', () => {
  it('accepts a block that only points at orchurate.com', () => {
    // #then
    assert.equal(validateBlock(BLOCK), BLOCK);
  });

  it('rejects an empty or oversized block', () => {
    // #then
    assert.throws(() => validateBlock('  \n'), /empty/);
    assert.throws(() => validateBlock('x'.repeat(MAX_BYTES + 1)), /over/);
  });

  it('rejects scripts, iframes, comments and event handlers', () => {
    // #then
    assert.throws(() => validateBlock('<script>x</script>'), /script, iframe or comment/);
    assert.throws(() => validateBlock('<iframe src="https://orchurate.com/"></iframe>'), /script, iframe or comment/);
    assert.throws(() => validateBlock('<!-- orchard:end -->'), /script, iframe or comment/);
    assert.throws(() => validateBlock('<img src="https://orchurate.com/a.svg" onerror="x">'), /event handler/);
  });

  it('rejects links and images that leave orchurate.com, however they are written', () => {
    // #then
    assert.throws(() => validateBlock('<a href="https://evil.example/">x</a>'), /outside orchurate\.com/);
    assert.throws(() => validateBlock("<img src='https://evil.example/a.svg'>"), /double-quoted/);
    assert.throws(() => validateBlock('[x](https://evil.example/)'), /outside orchurate\.com/);
  });
});

describe('validateBlock: shape', () => {
  it('rejects a reference-style link to another site', () => {
    // #then
    assert.throws(() => validateBlock(`${BLOCK}\n[x][r]\n\n[r]: https://evil.example/\n`), /reference link|bare URL/);
  });

  it('rejects a bare URL and an autolink', () => {
    // #then
    assert.throws(() => validateBlock(`${BLOCK}\nsee https://evil.example/x\n`), /bare URL/);
    assert.throws(() => validateBlock(`${BLOCK}\n<https://evil.example/>\n`), /tag|bare URL/);
  });

  it('rejects a plain HTML page served in place of the block', () => {
    // #then
    assert.throws(() => validateBlock('<!DOCTYPE html><html><body><h1>Site not found</h1></body></html>'), /weekly line/);
  });

  it('rejects tags outside the tile grid and a block without exactly one table', () => {
    // #then
    assert.throws(() => validateBlock(`${BLOCK}<h1>hi</h1>`), /<h1> tag/);
    assert.throws(() => validateBlock('**This week in the orchard:** a quiet week.\n'), /exactly one table/);
  });

  it('accepts a large orchard of sixty tiles', () => {
    // #given
    const cell = '<td><a href="https://orchurate.com/p/some-project-name/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://orchurate.com/profile/tree-some-project-name-night.svg"><img alt="some-project-name: a fairly long tagline about what it does" src="https://orchurate.com/profile/tree-some-project-name-day.svg" width="400"></picture></a></td>';
    const rows = Array.from({ length: 30 }, () => `<tr>${cell}${cell}</tr>`).join('\n');

    // #then
    assert.doesNotThrow(() => validateBlock(`**This week in the orchard:** a quiet week.\n\n<table>\n${rows}\n</table>\n`));
  });
});

describe('updateReadme', () => {
  it('writes the README when the block changed and leaves it alone when not', async () => {
    // #given
    const dir = await mkdtemp(join(tmpdir(), 'profile-'));
    const path = join(dir, 'README.md');
    await writeFile(path, README);

    // #when
    const first = await updateReadme(path, fakeFetch(200, BLOCK));
    const second = await updateReadme(path, fakeFetch(200, BLOCK));

    // #then
    assert.equal(first, true);
    assert.equal(second, false);
    assert.ok((await readFile(path, 'utf8')).includes('kept grew 12 lines'));
  });

  it('fails on a bad response and leaves the README untouched', async () => {
    // #given
    const dir = await mkdtemp(join(tmpdir(), 'profile-'));
    const path = join(dir, 'README.md');
    await writeFile(path, README);

    // #when
    await assert.rejects(updateReadme(path, fakeFetch(404, 'Not Found')), /returned 404/);

    // #then
    assert.equal(await readFile(path, 'utf8'), README);
  });
});

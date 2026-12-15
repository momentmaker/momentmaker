import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { END, START } from '../scripts/update-readme.mjs';

const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');

describe('README', () => {
  it('opens every picture outside the orchard block inside a paragraph, so GitHub keeps its dark-mode source', () => {
    // #given
    const outside = readme.slice(0, readme.indexOf(START)) + readme.slice(readme.indexOf(END));
    const lines = outside.split('\n').filter((line) => line.includes('<picture>'));

    // #then
    assert.ok(lines.length > 0);
    for (const line of lines) assert.match(line, /^<p\b/, line);
  });

  it('has exactly one pair of orchard markers, in order', () => {
    // #then
    assert.equal(readme.split(START).length, 2);
    assert.equal(readme.split(END).length, 2);
    assert.ok(readme.indexOf(START) < readme.indexOf(END));
  });
});

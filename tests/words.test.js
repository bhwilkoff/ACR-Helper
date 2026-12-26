// The committee does not compare applicants (Ben, 2026-12-25): what ships
// says "context". IF RED: reword it.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

function files(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : /\.(js|html|css)$/.test(e.name) ? [p] : [];
  });
}

test('nothing people see says compare or comparison', () => {
  const shipped = ['index.html', 'tools/meet-addon/LISTING.md', ...['addon', 'assets', 'support', 'privacy'].flatMap(files)];
  const found = shipped.filter(f => /compar/i.test(fs.readFileSync(path.join(root, f), 'utf8').replace(/localeCompare/g, '')));
  assert.deepStrictEqual(found, []);
});

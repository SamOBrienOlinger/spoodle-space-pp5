const fs = require('fs');
const path = require('path');
const assert = require('assert');
const base = (process.env.PUBLIC_URL || '/').replace(/\/+$/, '') + '/';
const html = fs.readFileSync('build/index.html', 'utf8');
for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  const ref = match[1];
  if (!ref.startsWith(base) || ref.startsWith('//')) continue;
  const relative = ref.slice(base.length).split(/[?#]/)[0];
  if (!relative) continue;
  assert.ok(fs.existsSync(path.join('build', relative)), 'Missing built asset: ' + ref);
}
assert.ok(html.includes(base + 'static/js/'), 'Expected JavaScript assets at the deployment base');
for (const route of ['search', 'posts/create', 'my-dog', 'profile', 'signin', 'signup']) {
  assert.strictEqual(fs.readFileSync(path.join('build', route, 'index.html'), 'utf8'), html, route);
}
const manifest = JSON.parse(fs.readFileSync('build/manifest.json', 'utf8'));
for (const icon of manifest.icons) {
  assert.ok(!icon.src.startsWith('/'), 'Manifest icons must be relative');
  assert.ok(fs.existsSync(path.join('build', icon.src)), 'Missing manifest icon: ' + icon.src);
}
assert.strictEqual(manifest.start_url, './');
console.log('Verified preview build, asset base, deep links and manifest for ' + base);

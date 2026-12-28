// Validates the portfolio before deploy: every project has a known category/status
// and every referenced screenshot exists, so a broken upload never reaches freeline.se.
const fs = require('fs');
const path = require('path');
const site = path.join(__dirname, '..', 'site');
global.window = {};
require(path.join(site, 'assets', 'projects.js'));
const { FREELINE_PROJECTS: projects, FREELINE_CATEGORIES: cats, FREELINE_STATUS: status } = window;
const errors = [];
const ids = new Set();
// Screenshots verified on the live server but not yet committed (see server-shots.txt).
const serverShots = new Set(
  fs.readFileSync(path.join(__dirname, 'server-shots.txt'), 'utf8')
    .split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))
);
for (const p of projects) {
  if (ids.has(p.id)) errors.push(`duplicate id: ${p.id}`);
  ids.add(p.id);
  for (const field of ['id', 'name', 'tagline', 'description']) if (!p[field]) errors.push(`${p.id}: missing ${field}`);
  if (!cats[p.category]) errors.push(`${p.id}: unknown category ${p.category}`);
  if (!status[p.status]) errors.push(`${p.id}: unknown status ${p.status}`);
  if (p.livePayments && !/^https:\/\//.test(p.live || '')) errors.push(`${p.id}: livePayments requires an https live URL`);
  if (!p.noShot) for (const s of ['d', 'm']) {
    const shot = `${p.id}-${s}.webp`;
    // A shot committed as <shot>.b64 is served decoded by shots/img.php via
    // .htaccess rewrite (snapshot pushes carry UTF-8 only).
    if (!fs.existsSync(path.join(site, 'assets', 'shots', shot)) && !fs.existsSync(path.join(site, 'assets', 'shots', shot + '.b64')) && !serverShots.has(shot)) {
      errors.push(`${p.id}: missing shots/${shot}`);
    }
  }
}
for (const f of ['index.html', 'assets/app.js', 'assets/style.css']) if (!fs.existsSync(path.join(site, f))) errors.push(`missing ${f}`);
// index.html must reference each asset with ?v=<first 8 of sha1>, so browsers never serve a stale copy.
const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
for (const f of ['style.css', 'projects.js', 'app.js']) {
  const v = require('crypto').createHash('sha1').update(fs.readFileSync(path.join(site, 'assets', f))).digest('hex').slice(0, 8);
  if (!html.includes(`assets/${f}?v=${v}`)) errors.push(`index.html: assets/${f} needs ?v=${v} (run: python3 scripts/bust.py)`);
}

// Hybridpaket 2026-12-28 guards: consent on imported/pause pages, /private/
// noindex, no wrong product-price "exkl. moms" in v2/Förpackningskollen
// (spot-price mentions elsewhere are legitimate and untouched).
for (const f of ['bostadsradar/index.html','esim-roest/index.html','verifieringsfliken/index.html','leadradar/index.html','revenue-intelligence/index.html']) {
  const c = fs.readFileSync(path.join(site, f), 'utf8');
  if (!c.includes('/assets/cookie-consent.js')) errors.push(`${f}: missing cookie-consent`);
  if (!c.includes('data-cc-settings')) errors.push(`${f}: missing cookie settings footer`);
}
for (const f of ['leadradar/index.html','revenue-intelligence/index.html']) {
  const c = fs.readFileSync(path.join(site, f), 'utf8');
  if (!c.includes('noindex,nofollow')) errors.push(`${f}: pause page missing noindex`);
}
const priv = fs.readFileSync(path.join(site, 'private/index.html'), 'utf8');
if (!priv.includes('<meta name="robots" content="noindex,nofollow">')) errors.push('private: missing noindex meta');
if (!fs.existsSync(path.join(site, 'private/.htaccess'))) errors.push('private: missing .htaccess');
for (const f of ['forpackningskollen/index.html','energybridge/v2/index.html']) {
  const c = fs.readFileSync(path.join(site, f), 'utf8');
  if (/exkl\.? moms|exklusive moms/.test(c)) errors.push(`${f}: wrong product-price exkl. moms remains`);
}

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`OK: ${projects.length} projects, all screenshots present.`);

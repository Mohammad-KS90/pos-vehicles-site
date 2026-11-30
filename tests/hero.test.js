// Tests for the dark-tech hero (parallax showcase above the tabs).
// Run with: npm test

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const LANGS = ['ar', 'tr', 'en', 'fr', 'zh', 'ja', 'ko', 'id', 'th', 'vi', 'hi'];
const KEYS = ['hero_title', 'hero_subtitle', 'hero_cta'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.woff2': 'font/woff2' };

let server, browser, origin;

before(async () => {
  server = http.createServer((req, res) => {
    let file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(r => server.listen(0, r));
  origin = `http://localhost:${server.address().port}`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.close();
});

// EmailJS's <script> has an SRI hash, so stub the globals and block the CDNs.
async function openPage({ width = 1280, height = 900, lang, theme, reducedMotion } = {}) {
  const context = await browser.newContext({ viewport: { width, height },
    reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
  await context.addInitScript(([l, t]) => {
    if (l) localStorage.setItem('app_lang', l);
    if (t) localStorage.setItem('theme', t);
    window.emailjs = { init() {}, sendForm() { return Promise.resolve(); } };
    window.grecaptcha = { execute() { return Promise.resolve('token'); } };
  }, [lang, theme]);
  await context.route(/^https:\/\/(cdn\.jsdelivr\.net|www\.google\.com)\//, r => r.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${origin}/index.html`);
  await page.waitForLoadState('networkidle');
  return { page, errors, close: () => context.close() };
}

const layerOffsets = page => page.$$eval('.hero [data-parallax]',
  els => els.map(e => e.style.getPropertyValue('--py')));

test('hero sits between the header and the tabs, with its text translated', async () => {
  for (const lang of ['en', 'ar']) {
    const t = JSON.parse(fs.readFileSync(path.join(ROOT, 'languages', `${lang}.json`), 'utf8'));
    const { page, errors, close } = await openPage({ lang });
    try {
      const order = await page.evaluate(() => {
        const hero = document.querySelector('.hero');
        return {
          afterHeader: document.querySelector('header').compareDocumentPosition(hero) & Node.DOCUMENT_POSITION_FOLLOWING,
          beforeTabs: hero.compareDocumentPosition(document.querySelector('.tabs-container')) & Node.DOCUMENT_POSITION_FOLLOWING,
        };
      });
      assert.ok(order.afterHeader && order.beforeTabs, 'hero is not between the header and the tabs');
      await page.waitForFunction(v => document.querySelector('#hero-title').textContent === v, t.hero_title);
      assert.equal(await page.textContent('.hero-subtitle'), t.hero_subtitle);
      assert.equal(await page.textContent('.hero-cta'), t.hero_cta);
      assert.deepEqual(errors, []);
    } finally { await close(); }
  }
});

test('hero text keys exist and are filled in every language file', () => {
  for (const lang of LANGS) {
    const json = JSON.parse(fs.readFileSync(path.join(ROOT, 'languages', `${lang}.json`), 'utf8'));
    for (const key of KEYS) assert.ok(typeof json[key] === 'string' && json[key].trim(), `${lang}.json is missing ${key}`);
  }
});

test('every hero image is a local WebP that loads, with width/height and empty alt', async () => {
  const { page, close } = await openPage();
  try {
    await page.$$eval('.hero img', imgs => imgs.forEach(i => { i.loading = 'eager'; }));
    await page.waitForFunction(() => [...document.querySelectorAll('.hero img')].every(i => i.complete));
    const imgs = await page.$$eval('.hero img', is => is.map(i => ({
      src: i.getAttribute('src'), srcset: i.getAttribute('srcset') || '', alt: i.getAttribute('alt'),
      w: i.getAttribute('width'), h: i.getAttribute('height'), loaded: i.naturalWidth > 0 })));
    assert.equal(imgs.length, 7);
    for (const img of imgs) {
      const files = [img.src, ...img.srcset.split(',').map(c => c.trim().split(/\s+/)[0]).filter(Boolean)];
      for (const f of files) {
        assert.match(f, /^assets\/hero\/[a-z0-9-]+-b-\d+\.webp$/, `${f} is not a hero WebP`);
        assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} is missing`);
      }
      assert.ok(img.loaded, `${img.src} did not load`);
      assert.ok(img.w && img.h, `${img.src} has no width/height`);
      assert.equal(img.alt, '', `${img.src} should be decorative`);
    }
  } finally { await close(); }
});

test('hero images carry the brand grade (cool Electric Blue cast, no warm tint)', async () => {
  const { page, close } = await openPage();
  try {
    await page.$$eval('.hero img', imgs => imgs.forEach(i => { i.loading = 'eager'; }));
    await page.waitForFunction(() => [...document.querySelectorAll('.hero img')].every(i => i.complete && i.naturalWidth));
    const casts = await page.$$eval('.hero img', imgs => imgs.map(img => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 64, 64);
      const d = ctx.getImageData(0, 0, 64, 64).data;
      let r = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; b += d[i + 2]; }
      return { src: img.getAttribute('src'), r: r / (d.length / 4), b: b / (d.length / 4) };
    }));
    for (const c of casts) assert.ok(c.b >= c.r, `${c.src} looks warm (mean R ${c.r.toFixed(0)} > B ${c.b.toFixed(0)}): not brand-graded`);
  } finally { await close(); }
});

test('scrolling moves the parallax layers at different speeds', async () => {
  const { page, close } = await openPage();
  try {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(100);
    const start = await layerOffsets(page);
    await page.evaluate(() => window.scrollTo(0, 400));
    await page.waitForFunction(s => {
      const now = [...document.querySelectorAll('.hero [data-parallax]')].map(e => e.style.getPropertyValue('--py'));
      return now.some((v, i) => v !== s[i]);
    }, start);
    const moved = (await layerOffsets(page)).map(v => parseFloat(v));
    assert.ok(new Set(moved).size > 2, `layers should move by different amounts: ${moved}`);
    assert.ok(moved.every(v => Math.abs(v) <= 120), `a layer moved more than 120px: ${moved}`);
  } finally { await close(); }
});

test('with reduced motion the hero does not move', async () => {
  const { page, close } = await openPage({ reducedMotion: true });
  try {
    await page.evaluate(() => window.scrollTo(0, 400));
    await page.waitForTimeout(300);
    assert.ok((await layerOffsets(page)).every(v => v === ''), 'parallax ran with reduced motion');
  } finally { await close(); }
});

test('hero fits a phone screen in Arabic without horizontal scrolling', async () => {
  for (const width of [320, 375]) {
    const { page, close } = await openPage({ width, lang: 'ar' });
    try {
      await page.waitForFunction(() => document.documentElement.dir === 'rtl');
      await page.evaluate(() => window.scrollTo(0, 300));
      await page.waitForTimeout(200);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(sw <= width, `page is ${sw}px wide at ${width}px`);
    } finally { await close(); }
  }
});

test('"See plans" opens the Pricing tab', async () => {
  const { page, close } = await openPage();
  try {
    await page.click('.hero-cta');
    await page.waitForFunction(() => document.querySelector('#pricing').classList.contains('active'));
  } finally { await close(); }
});

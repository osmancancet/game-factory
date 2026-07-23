const PW = '/Users/osmancancetlenbik/.npm/_npx/e41f203b7505f1fb/node_modules/playwright';
const { chromium } = require(PW);
const dir = process.argv[2];
const html = process.argv[3];
(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox','--use-gl=swiftshader','--enable-webgl','--force-color-profile=srgb'] });
  const ctx = await browser.newContext({
    viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1,
    recordVideo: { dir, size: { width: 1080, height: 1920 } },
  });
  const page = await ctx.newPage();
  await page.goto('file://' + html, { waitUntil: 'load' });
  await page.waitForTimeout(8500);
  const vp = await page.video().path();
  await ctx.close();
  await browser.close();
  console.log('WEBM=' + vp);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });

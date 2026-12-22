// The whole game in five looks: title, low, mid, high, open sky. usage: OUT=<dir> look.mjs <device> <engine>
import { open, plan, mixed, tables } from './browser.mjs';
const [,, dev = 'pro', engine = 'chromium'] = process.argv, out = `${process.env.OUT}/${dev}-${engine}`;
const { browser, page, errors } = await open({ device: dev, engine });
const shot = async (n) => { await page.waitForTimeout(n[1] ?? 900); await page.screenshot({ path: `${out}-${n[0]}.png` }); };
await shot(['1title', 1500]);
await plan(page, mixed(3)); await shot(['2low', 1500]);
await plan(page, mixed(6)); await shot(['3mid']);
await page.evaluate(() => window.__stacked.begin()); await plan(page, tables(12)); await shot(['4high', 2500]);      // from scratch: columns set down blind on what is there would fall, and should
await plan(page, tables(20)); await shot(['5top', 2500]);
console.log(dev, engine, errors.slice(0, 4)); await browser.close();

// usage: shot.mjs <out.png> [title|mixed12|tables20|boot|...] [device] [engine]
import { open, plan, tables, mixed } from './browser.mjs';
const [out, scene = 'title', device = 'pro', engine = 'chromium'] = process.argv.slice(2);
const { browser, page, errors } = await open({ device, engine, wait: scene !== 'boot' && scene !== 'gate' });
const m = scene.match(/^([a-z]+)(\d+)$/);
if (m) console.log(JSON.stringify(await plan(page, (m[1] === 'tables' ? tables : mixed)(Number(m[2])))));
await page.waitForTimeout(scene === 'boot' ? 150 : 1700);
await page.screenshot({ path: out });
if (errors.length) console.log('CONSOLE', errors.slice(0, 6));
await browser.close();

/** Left side bearing of each capital, in em, from the font itself. Round letters go .012 further out, so they look level with the straight ones. */
const BEARING: Record<string, number> = { A: 0.014, B: 0.074, C: 0.056, D: 0.081, E: 0.086, F: 0.086, G: 0.06, H: 0.077, I: 0.091, J: 0.017, K: 0.076, L: 0.076, M: 0.073, N: 0.076, O: 0.051, P: 0.086, Q: 0.051, R: 0.088, S: 0.061, T: 0.014, U: 0.079, V: 0.02, W: 0.016, X: 0.019, Y: 0.014, Z: 0.023 };

/** Sets a headline: one row per line of copy, each pulled out so its ink, not its box, stands on the margin. */
export const hang = (text: string): string =>
  text.split('\n').map((row) => `<span class="hang" style="margin-left:-${BEARING[row[0]!.toUpperCase()] ?? 0}em">${row}</span>`).join(' ');

/**
 * Chrome on a Mac pads the ascent of anything called Helvetica, phones do not. Ask the browser what it really uses and
 * publish the surplus, so numerals and pills sit in the same place everywhere.
 */
let checked = false;
export function level(): void {
  if (checked) return;
  checked = true;
  const g = document.createElement('canvas').getContext('2d')!;
  g.font = "400 1000px 'Helvetica Roman'";
  document.documentElement.style.setProperty('--over', `${(g.measureText('0').fontBoundingBoxAscent / 1000 - 0.718).toFixed(4)}em`);
}

const still = matchMedia('(prefers-reduced-motion:reduce)');
export const reduced = (): boolean => still.matches;

/** Transform and opacity only. For anyone who asked for less motion it does nothing, and the end state is already in the CSS. */
export function play(el: Element, frames: Keyframe[], duration: number, easing = 'cubic-bezier(.2,.9,.3,1)', delay = 0): Animation | null {
  return still.matches ? null : el.animate(frames, { duration, easing, delay, fill: 'backwards' });
}

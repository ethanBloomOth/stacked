// Every word in the game. Pip is talking. Short, confident, never explaining herself.
export const LOADING_LINES = [
  'Hold on, diva.',
  'Fluffing the pads.',
  'Checking under the door.',
  'Nobody touch the tampons.',
  'Doing my lashes.',
  'Someone’s in here.',
  'Lining up the liners.',
  'Two seconds. Rude.',
];
export const GATE = { head: 'Get your phone out, diva.', line: 'Cute desk.\nWrong screen.' };
export const START = { head: 'How high can you get?', go: 'Stack it' };
export const HOW: ReadonlyArray<readonly [string, string]> = [['Drag', 'to line it up.'], ['Double tap', 'to turn it.'], ['Let go', 'to drop it.']];
export const PERCH = ['Machine’s free. You’re not busy.', 'I’ll move. Eventually.', 'You going to press it or what?', 'It’s on the house. I’m on the machine.'];

export const OPEN = ['Pads first, panic later.', 'Go on then.', 'Take what you need. Stack the rest.', 'Let’s make a mess.', 'Big day for the cotton industry.'];
export const STREAK = [
  'Five clean. Show off.',
  'Neat freak.',
  'Look at you go, diva.',
  'Did you measure that?',
  'Not one wobble. Rude.',
  'Tidy. Suspiciously tidy.',
  'Stop it. No, keep going.',
  'You’ve done this before.',
  'Clean hands, clean stack.',
  'Smooth. Who taught you that?',
];
export const HERO = [
  'Standing ovation.',
  'Bold. Upright. Correct.',
  'Load-bearing tampon. Iconic.',
  'The girls that get it, get it.',
  'Posture, darling.',
  'An architect. In this economy.',
  'One tampon. Holding up everyone.',
  'Two extra. On the house.',
];
export const RECORD = ['New best. Obviously.', 'Highest you’ve ever been.', 'Old you is furious.', 'Personal best. Take it personally.'];
export const NERVOUS = [
  'Bit of a lean.',
  'It’s fine. It’s fine.',
  'Is it meant to do that?',
  'I’m not touching it.',
  'She’s had a few.',
  'Someone hold its hand.',
  'That’s a lot of attitude.',
  'I felt that.',
];
export const CRITICAL = [
  'Nobody flush.',
  'Diva. Diva. Diva.',
  'I can’t look. I’m looking.',
  'Don’t sneeze.',
  'It’s going.',
  'Nobody breathe.',
  'Hold me.',
  'Everyone back away slowly.',
];
export const STRIKE = [
  ['That’s one.', 'One down. Literally.', 'Five second rule.', 'The floor has one now.'],
  ['That’s two. One more and we’re done.', 'Two. I’m taking my earrings off.', 'Two gone. Last chance, diva.'],
  ['That’s three.', 'Three. Somebody get a mop.', 'Three. Lights on, everyone out.'],
];
export const MILESTONE = ['You’ve left the bathroom.', 'We’re above the tiles now.', 'No walls. No rules.'];

export const STAT = { count: '3 in 5', rest: 'Australian women use makeshift solutions.' };
export const END = {
  low: [
    'It was tall in your heart.',
    'Gravity one. Diva nil.',
    'I’ve worn taller heels.',
    'That’s a pile, darling.',
    'We don’t talk about that one.',
    'The house always wins.',
  ],
  mid: [
    'Respectable. Messy, but respectable.',
    'It’s on the house. And the floor.',
    'Good height. Terrible ending.',
    'I’ve seen worse. Today, even.',
    'You took plenty. Then dropped it.',
    'Nearly furniture.',
  ],
  high: [
    'You’re a menace, diva.',
    'Somebody call the ceiling.',
    'Unhinged. Do it again.',
    'That’s not a stack. That’s real estate.',
    'Planes were diverted.',
    'Council’s been in touch.',
  ],
  record: ['Old you could never.', 'New best. Tell the group chat.', 'Look who’s insufferable now.', 'Frame it. Then beat it.'],
  go: 'Go again',
  share: 'Share it',
};
export const SHARE = { line: 'Your turn, diva.', unit: 'cm of free stuff, stacked', text: (cm: number) => `${cm} cm. Your turn, diva.` };
export const SOUND = { on: 'Sound on', off: 'Sound off' };

const bags = new Map<readonly string[], string[]>();
/** Deals a pool out like a shuffled deck, so nothing comes round twice until everything has been said once. */
export function deal(pool: readonly string[]): string {
  let bag = bags.get(pool);
  if (!bag?.length) {
    const last = bag && pool[pool.length - 1];
    bag = [...pool];
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j]!, bag[i]!]; }
    if (last && bag.at(-1) === last) bag.reverse();
    bags.set(pool, bag);
  }
  return bag.pop()!;
}

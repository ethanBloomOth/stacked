// Every word in the game. Pip is talking. Short, confident, never explaining herself.
// A line too long for one row is broken here, by hand, where she would take a breath. Nothing downstream rebalances it.
export const LOADING_LINES = [
  'Hold on,\ndiva.',
  'Fluffing\nthe pads.',
  'Checking\nunder\nthe door.',
  'Nobody touch\nthe tampons.',
  'Doing\nmy lashes.',
  'Someone’s\nin here.',
  'Lining up\nthe liners.',
  'Two seconds.\nRude.',
];
export const FAILED = 'That did\nnot load.\nTap to\ngo again.';
export const GATE = { head: 'Get your\nphone out,\ndiva.', line: 'Cute desk.\nWrong screen.' };
export const START = { head: 'How high\ncan you\nget?', go: 'Stack it' };
export const HOW: ReadonlyArray<readonly [string, string]> = [['Drag', 'to line it up.'], ['Double tap', 'to turn it.'], ['Let go', 'to drop it.']];
export const PERCH = ['Machine’s free.\nYou’re not busy.', 'I’ll move. Eventually.', 'You going to\npress it or what?', 'It’s on the house.\nI’m on the machine.'];

export const OPEN = ['Pads first, panic later.', 'Go on then.', 'Take what you need.\nStack the rest.', 'Let’s make a mess.', 'Big day for the\ncotton industry.'];
export const STREAK = [
  'Five clean. Show off.',
  'Neat freak.',
  'Look at you go, diva.',
  'Did you measure that?',
  'Not one wobble. Rude.',
  'Tidy. Suspiciously tidy.',
  'Stop it. No, keep going.',
  'You’ve done this before.',
  'Clean hands,\nclean stack.',
  'Smooth.\nWho taught you that?',
];
export const HERO = [
  'Standing ovation.',
  'Bold. Upright. Correct.',
  'Load-bearing tampon.\nIconic.',
  'The girls that get it, get it.',
  'Posture, darling.',
  'An architect.\nIn this economy.',
  'One tampon.\nHolding up everyone.',
  'Two extra. On the house.',
];
/** The lime pill says "New best" at the same moment, here and on the end screen. She never repeats it. */
export const RECORD = ['A record. Obviously.', 'Highest you’ve\never been.', 'Old you is furious.', 'Personal best.\nTake it personally.'];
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
  'Everyone\nback away slowly.',
];
export const STRIKE = [
  ['That’s one.', 'One down. Literally.', 'Five second rule.', 'The floor has one now.'],
  ['That’s two.\nOne more and we’re done.', 'Two.\nI’m taking my earrings off.', 'Two gone.\nLast chance, diva.'],
  ['That’s three.', 'Three.\nSomebody get a mop.', 'Three.\nLights on, everyone out.'],
];
export const MILESTONE = ['You’ve left the bathroom.', 'We’re above\nthe tiles now.', 'No walls. No rules.'];

export const STAT = { count: '3 in 5', rest: 'Australian women use\nmakeshift solutions.' };
export const END = {
  low: [
    'It was tall\nin your heart.',
    'Gravity one.\nDiva nil.',
    'I’ve worn taller heels.',
    'That’s a pile, darling.',
    'We don’t talk\nabout that one.',
    'The house\nalways wins.',
  ],
  mid: [
    'Respectable.\nMessy, but respectable.',
    'It’s on the house.\nAnd the floor.',
    'Good height.\nTerrible ending.',
    'I’ve seen worse.\nToday, even.',
    'You took plenty.\nThen dropped it.',
    'Nearly furniture.',
  ],
  high: [
    'You’re a menace, diva.',
    'Somebody\ncall the ceiling.',
    'Unhinged.\nDo it again.',
    'That’s not a stack.\nThat’s real estate.',
    'Planes were diverted.',
    'Council’s been\nin touch.',
  ],
  record: ['Old you could never.', 'The group chat\nneeds to know.', 'Look who’s\ninsufferable now.', 'Frame it.\nThen beat it.'],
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

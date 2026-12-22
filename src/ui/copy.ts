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

// During a run she talks in the gap between the stack and the edge of the phone: three rows at most, and none wider than 4.8em.
export const OPEN = ['Pads first,\npanic later.', 'Go on\nthen.', 'Take what\nyou need.\nStack it.', 'Let’s make\na mess.', 'Big day\nfor cotton.', 'Wash your\nhands.'];
export const STREAK = [
  'Five clean.\nShow off.',
  'Neat\nfreak.',
  'Look at\nyou go,\ndiva.',
  'Did you\nmeasure\nthat?',
  'Not one\nwobble.\nRude.',
  'Tidy.\nToo tidy.',
  'Stop it.\nNo, don’t.',
  'You’ve\ndone this\nbefore.',
  'Who\ntaught you\nthat?',
  'Smug\nsuits you.',
];
export const HERO = [
  'Standing\novation.',
  'Bold.\nUpright.\nCorrect.',
  'Structural.\nIconic.',
  'The girls\nthat get it,\nget it.',
  'Posture,\ndarling.',
  'Upright.\nIn this\neconomy.',
  'She’s\nholding up\neveryone.',
  'Two extra.\nOn the\nhouse.',
];
/** The lime pill says "New best" at the same moment, here and on the end screen. She never repeats it. */
export const RECORD = ['A record.\nObviously.', 'Higher\nthan ever,\ndiva.', 'Old you\nis furious.', 'Best yet.\nTake it\npersonally.'];
export const NERVOUS = [
  'Bit of\na lean.',
  'It’s fine.\nIt’s fine.',
  'Is it meant\nto do that?',
  'I’m not\ntouching it.',
  'She’s had\na few.',
  'Someone\nhold its\nhand.',
  'That’s a lot\nof attitude.',
  'I felt\nthat.',
];
export const CRITICAL = [
  'Nobody\nflush.',
  'Diva.\nDiva.\nDiva.',
  'Can’t look.\nLooking.',
  'Don’t\nsneeze.',
  'It’s\ngoing.',
  'Nobody\nbreathe.',
  'Hold me.',
  'Everyone\nback away\nslowly.',
];
export const STRIKE = [
  ['That’s\none.', 'One down.\nLiterally.', 'Five\nsecond\nrule.', 'The floor\nhas one\nnow.'],
  ['Two.\nOne more\nand bye.', 'Two.\nEarrings\nare off.', 'Two gone.\nLast one,\ndiva.'],
  ['That’s\nthree.', 'Three.\nFetch\na mop.', 'Three.\nEveryone\nout.'],
];
export const MILESTONE = ['Bye,\nbathroom.', 'No more\ntiles.', 'No walls.\nNo rules.'];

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

/** Praise wears out. Every third upright tampon and every second streak gets a remark. The rest get the jump and nothing else. */
const EVERY = new Map<readonly string[], number>([[HERO, 3], [STREAK, 2]]);
const decks = new Map<readonly string[], string[]>(), asked = new Map<readonly string[], number>(), OPENER = 'stacked.opener';
/**
 * Something to say from a pool, or nothing at all. What was just said goes to the bottom of the deck and the next comes out of the
 * top half, so at least half of them are always heard before one comes round again. The opener is remembered between visits as well.
 */
export function deal(pool: readonly string[]): string {
  const n = asked.get(pool) ?? 0;
  asked.set(pool, n + 1);
  if (n % (EVERY.get(pool) ?? 1)) return '';
  let deck = decks.get(pool);
  if (!deck) {
    decks.set(pool, deck = [...pool]);
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j]!, deck[i]!]; }
    let last = -1;
    if (pool === OPEN) try { last = deck.indexOf(localStorage.getItem(OPENER) ?? ''); } catch { /* private mode */ }
    if (last >= 0) deck.push(...deck.splice(last, 1));
  }
  const line = deck.splice(Math.floor(Math.random() * Math.ceil(deck.length / 2)), 1)[0]!;
  deck.push(line);
  if (pool === OPEN) try { localStorage.setItem(OPENER, line); } catch { /* private mode */ }
  return line;
}

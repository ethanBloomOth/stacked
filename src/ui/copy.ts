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
/** While the bar stands still because nothing is arriving. */
export const NO_SIGNAL = ['Signal’s\ngone.\nTypical.', 'Waving\nthe phone\nabout.', 'One bar.\nOne.'];
export const GATE = { head: 'Get your\nphone out,\ndiva.', line: 'Cute screen.\nWrong one.' };
/** The same, held by somebody with a folding phone wide open. */
export const FOLD = { head: 'Shut it,\ndiva.', line: 'Not you.\nThe phone.' };
export const START = { head: 'How high\ncan you\nget?', go: 'Stack it' };
export const HOW: ReadonlyArray<readonly [string, string]> = [['Drag', 'to line it up.'], ['Double tap', 'to turn it.'], ['Let go', 'to drop it.']];
export const PERCH = ['Machine’s free.\nYou’re not busy.', 'I’ll move. Eventually.', 'You going to\npress it or what?', 'It’s on the house.\nI’m on the machine.'];

// During a run she talks in the gap between the strikes and her ledge: two rows at most, and none wider than 6.3em.
export const OPEN = ['Pads first,\npanic later.', 'Go on then.', 'Take a pad.\nStack a pad.', 'Let’s make\na mess.', 'Big day\nfor cotton.', 'Wash your\nhands.'];
export const STREAK = [
  'Spotless.\nShow off.',
  'Neat freak.',
  'Look at you\ngo, diva.',
  'Did you\nmeasure that?',
  'Not one\nwobble. Rude.',
  'Tidy.\nToo tidy.',
  'Stop it.\nNo, don’t.',
  'You’ve done\nthis before.',
  'Who taught\nyou that?',
  'Smug\nsuits you.',
];
export const HERO = [
  'Standing\novation.',
  'Bold. Upright.\nCorrect.',
  'Structural.\nIconic.',
  'The girls that\nget it, get it.',
  'Posture,\ndarling.',
  'Upright. In\nthis economy.',
  'She’s holding\nup everyone.',
  'Two extra.\nOn the house.',
];
/** The lime pill says "New best" at the same moment, here and on the end screen. She never repeats it. */
export const RECORD = ['A record.\nObviously.', 'Higher than\never, diva.', 'Old you\nis furious.', 'Best yet. Take\nit personally.'];
export const NERVOUS = [
  'Bit of a lean.',
  'It’s fine.\nIt’s fine.',
  'Is it meant\nto do that?',
  'I’m not\ntouching it.',
  'She’s had\na few.',
  'Someone hold\nits hand.',
  'That’s a lot\nof attitude.',
  'I felt that.',
];
export const CRITICAL = [
  'Nobody flush.',
  'Diva. Diva.\nDiva.',
  'Can’t look.\nLooking.',
  'Don’t sneeze.',
  'It’s going.',
  'Nobody\nbreathe.',
  'Hold me.',
  'Everyone back\naway slowly.',
];
/** From behind her ledge, when it has been going to fall for a while and has not. */
export const HIDING = [
  'Is it over?',
  'I live\nhere now.',
  'Still up.\nDon’t ask how.',
  'Tell me\nwhen.',
  'Who keeps\nadding to it?',
  'Bold of you\nto carry on.',
  'Physics is\non a break.',
  'Nobody tell\nthe floor.',
];
export const STRIKE = [
  ['That’s one.', 'One down.\nLiterally.', 'Five second\nrule.', 'The floor\nhas one now.'],
  ['That’s two.\nBe so careful.', 'Two.\nEarrings off.', 'Two gone.\nLast one, diva.'],
  ['That’s three.', 'Three.\nFetch a mop.', 'Three.\nEveryone out.'],
];
/** The heap is down and one last tampon is still on its way. */
export const AFTER = ['Nobody saw\nthat.', 'Well.\nIt was tall.', 'Not it.', 'I’m telling\nthe cleaner.', 'Clean-up,\ncubicle two.', 'Every\nlast one.'];
/** Half the tower went, she built it up again, and the number is moving once more. */
export const BACK = ['And we’re\nback.', 'Where\nwere we?', 'That never\nhappened.', 'Rebuilt.\nLike a diva.'];
export const MILESTONE = ['Bye,\nbathroom.', 'No more tiles.', 'No walls.\nNo rules.'];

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
export const SHARE = { line: 'Your turn, diva.', unit: 'cm of free stuff, stacked', text: (cm: number) => `${cm} cm. Your turn, diva.`, saved: 'Saved it' };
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

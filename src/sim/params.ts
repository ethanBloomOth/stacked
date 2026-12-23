// Every tunable in the simulation. 1 world unit = 10 real centimetres, so a 240 mm pad is 2.4 units long.
export const CM = 0.1;               // world units per real centimetre
export const PHYS = {
  gravity: -18,
  hz: 120,
  solverIterations: 4,
  pgsIterations: 16,                 // many cheap passes, so an impact is shared evenly down a tall column
  contactHz: 200,                    // how stiff a touch is. At 60 a mixed hundred buckles and a liner under fifty sinks 3 mm into its neighbours
  // The size of thing the engine scales its own tolerances to. What matters most is contact reuse: a touching pair is not looked at
  // again until it has moved 0.05 of this. Left at 1 that is 5 mm, so a pad that landed on one edge kept only that edge's
  // contacts, sank into the pad below and rocked whatever stood on it. 0.2 makes it 1 mm. Much higher and a column's foot
  // rocks as it lands. Much lower and heavy stacks press into each other, because overlap is pushed out at 3 times this a second.
  lengthUnit: 0.2,
  allowedError: 0.0005,              // this and prediction are in world units, whatever lengthUnit is
  // How near counts as touching, for a stack at rest. Never less than the 0.05 of lengthUnit above. The engine goes by the gap it last measured, so at half
  // that, an end of a pad measured 0.65 mm up came down to rest with nothing holding it, looked level, and threw the next column set down there.
  prediction: 0.01,
  // While a pad or liner turns so fast that a corner goes further than lookFrom a tick, look as far as it can get in lookAhead ticks, up to lookMost. A thin part is lost once it is past
  // the middle of what it met, about 1.3 mm in, so with a reach of 1 mm anything slower than 2 mm a tick is caught anyway. Without this a pad dropped wings-out on
  // a roller stuck a wing in the pad below 1 time in 18 and was often thrown off. A lookMost of 0.045 still let a pad through that fell and spun at once.
  lookAhead: 1, lookFrom: 0.02, lookMost: 0.2,
  lookAgain: 0.1,                    // seconds after the last quick moment, or a landing, that contacts seen from afar and never used are dropped
  lookTurn: 0.002,                   // radians, a ninth of a degree. A piece that has turned this far since the engine looked at its contacts has them looked at again, see watchTurn in world.ts
  ccdSubsteps: 2,
  // The engine's own look-ahead, at most this far a tick, and only the way the middle of a piece is going. A pair with one of these in it is examined only when the
  // boxes round its parts overlap or are about to, whatever the prediction. A tampon has none: a touch seen coming is solved as perfectly rigid, 16 passes cannot
  // share such a blow evenly over a foot 12 mm wide, and every column spun as it landed and fell. Met by touch, the same foot lands springy and level.
  // `prediction` alone would still let it see a pad it stopped just short of, so inStep() in world.ts brings the touch to the middle of a tick.
  softCcd: 0.12,
  // Unless it falls faster than this, when it would go clean through a liner: from about 11.5 it did. Never lower. The second column of a pair is let go
  // over the first and lands at about 8, and with this at 7 every pair of columns fell.
  longFall: 9.5,
  skin: 0,
  linearDamping: 0.06,
  // Slows a topple by about half again, so there is time to see it coming. It holds nothing up: fifties and columns stand just as well at 0.
  angularDamping: 3,
  sleepAfter: 0.5,                   // seconds. The whole stack may rest only if, over that long,
  sleepMove: 0.0015,                 // nothing in it travelled 0.15 mm
  sleepTurn: 0.002,                  // or turned a ninth of a degree. A tower that is slowly going over never qualifies.
};
export const FRICTION = { pad: 0.8, wing: 1.15, tampon: 0.35, liner: 0.75, machine: 0.85 };
export const BASE = { halfWidth: 1.5, halfDepth: 0.95, height: 5.0 };
export const RULES = {
  hover: 0.85,                       // clear air between stack top and the held piece
  reach: 1.95, edge: 2.25,           // how far the middle of a piece may be steered to either side, and how far any part of it may. The second is where the narrowest screen ends
  again: 0.08,                       // seconds after a contact before the next piece may be let go. The last one is still judged in its own time
  strikes: 3,
  streakLength: 5,
  streakBonusCm: 1,
  heroBonusCm: 2,
  heroPieces: 3,
  slumpCm: 7, slumpFraction: 0.12,   // the top falls this far below its best and stays there: a storey lay down. What is left is measured afresh
  collapseCm: 16, collapseFraction: 0.38, // this far is a collapse, and ends the run
  ruinCm: 30, ruinFraction: 0.5,     // and this far in one fall ends it even if that fall has already cost a warning
  openCm: 40,                        // a tower this tall can still end the run in the fall that has just cost a warning, if she had been told twice before it, so that warning waits to see. That is 1 in 90. Any other is shown at once
  noticeSec: 1.2,                    // to count, a warning must be at least this old when the fall starts
  quiet: 0.3, fallMost: 6, wreckMost: 2.5, // a fall is over once the pile has been still this long, seconds, or this long after its warning at the very most, and the next piece never waits longer than wreckMost. A piece that begins to go within fallMost of a cross, before its trouble is over, costs no other
  thetaRef: 9,                       // degrees of spare tilt that count as completely safe
  foldRef: 2.3,                      // the same for a storey on upright tampons. Standing straight it has 3.3, so it has to lean a degree before it counts at all
  still: 0.56,                       // the most a pile that stands still can read. It is under the line where the first alarm, the meter and Pip let go, so everything above that means something is happening
  brink: 0.93, brinkOff: 0.88,       // but one: a pile that comes to rest this near its edge, about 0.6 degrees, swells the meter once. It is the last moment there is time to do something about it. That is a word to the wise and never one of her warnings
  brinkRest: 1,                      // and not again until it has stood better than the second for this many seconds without a break: at rest the reading jumps by a degree or two with nothing moving, and one careful now became four in eight seconds
  brinkAfter: 0.3, brinkFor: 1, brinkTo: 0.67,   // once it has stood there this long, for this many seconds, up to here, which is over alarmOn and well under criticalOn
  sways: 0.12, shock: 0.25, sure: 0.45,            // the speed, 12 mm a second, at which she can see it move. Seconds past its edge that are only the shake of a landing, and how many more until it is as good as gone
  news: 0.3,                         // and the speed something has to have, 3 cm a second, for a lean that has got worse to be news. Of 133 swells of the meter with less than that going on, one came to anything
  turns: 0.35,                       // seconds the lean has to be to the other side before anything says so
  topple: 0.24, tipping: 0.8,        // a piece that has turned this far in one go, 14 degrees, and is still turning at least this fast, radians a second, is going over
  slide: 0.2,                        // and one that has gone this far in one go, 2 cm, and is still going fast enough to see, is on its way off
  alarmOn: 0.62, alarmOff: 0.57,     // first warning: this lean is worse than it was
  lying: 0.55, rolling: 1.5,         // the most a tampon lying still on top can read, and the spin, in radians a second (a centimetre a second), at which it is no longer still
  criticalOn: 0.84, criticalOff: 0.7,// second warning: it is going now
  alarmHold: 0.7,                    // seconds the stack must be calm before an alarm clears
  alarmGap: 5,                       // and the least time before the same alarm may ring again
  scare: 2.5,                        // seconds. Alarms and crosses closer together than this are one scare, and one scare is being told once, as long as it is over before the fall it is counted for begins
  plain: 0.8,                        // and nobody could miss it: it cost a cross, or the meter went red, or it stayed swollen for this many seconds because of something the pile did. The swell at the brink is none of these
  warnMemory: 12,                    // seconds a scare that cost nothing counts towards "told twice". One that cost a cross counts for the whole run
  wallTopCm: 42,                     // where the bathroom wall ends
};

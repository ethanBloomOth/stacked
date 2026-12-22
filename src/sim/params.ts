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
  // How near counts as touching. Never less than the 0.05 of lengthUnit above. The engine goes by the gap it last measured, so at half that, an end
  // of a pad measured 0.65 mm up came down to rest with nothing holding it, looked level, and threw the next column set down there.
  prediction: 0.01,
  ccdSubsteps: 2,
  softCcd: 0.12,                     // pads and liners look ahead one tick of fall, so thin wings are met before they are inside anything
  skin: 0,
  linearDamping: 0.06,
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
  slumpCm: 7, slumpFraction: 0.12,   // the top falls this far below its best and stays there: a storey went, that is a warning
  collapseCm: 16, collapseFraction: 0.38, // this far is a collapse, and ends the run
  noticeSec: 1.2,                    // the first of the two warnings must be at least this old when the fall starts
  thetaRef: 9,                       // degrees of spare tilt that count as completely safe
  alarmOn: 0.62, alarmOff: 0.48,     // first warning
  lying: 0.55, rolling: 1.5,         // the most a tampon lying still on top can read, and the spin, in radians a second (a centimetre a second), at which it is no longer still
  criticalOn: 0.84, criticalOff: 0.7,// second warning
  alarmHold: 0.7,                    // seconds the stack must be calm before an alarm clears
  alarmGap: 5,                       // and the least time before the same alarm may ring again
  warnMemory: 12,                    // seconds a lean warning counts towards "told twice"
  wallTopCm: 42,                     // where the bathroom wall ends
};

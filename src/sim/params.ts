// Every tunable in the simulation. 1 world unit = 10 real centimetres, so a 240 mm pad is 2.4 units long.
export const CM = 0.1;               // world units per real centimetre
export const PHYS = {
  gravity: -18,
  hz: 120,
  solverIterations: 4,
  pgsIterations: 16,                 // many cheap passes, so an impact is shared evenly down a tall column
  contactHz: 60,                     // how stiff a touch is. Softer and tall stacks buckle, stiffer and a tampon's foot chatters as it lands
  allowedError: 0.0005,
  prediction: 0.005,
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
  reach: 1.95,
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
  criticalOn: 0.84, criticalOff: 0.7,// second warning
  alarmHold: 0.7,                    // seconds the stack must be calm before an alarm clears
  alarmGap: 5,                       // and the least time before the same alarm may ring again
  warnMemory: 12,                    // seconds a lean warning counts towards "told twice"
  wallTopCm: 42,                     // where the bathroom wall ends
};

// Every tunable in the simulation. 1 world unit = 10 real centimetres, so a 240 mm pad is 2.4 units long.
export const CM = 0.1;               // world units per real centimetre
export const PHYS = {
  gravity: -18,
  hz: 120,
  solverIterations: 6,
  pgsIterations: 6,                 // the lever that matters: a column on a 1 cm foot needs many passes to share an impact evenly
  contactHz: 60,                     // how soft cotton and plastic are where they touch. Lower sways sooner; this is what limits tower height
  allowedError: 0.0005,
  prediction: 0.01,
  ccdSubsteps: 2,
  softCcd: 0.12,                     // look ahead one tick of fall, so thin wings are met before they are inside anything
  skin: 0.004,
  linearDamping: 0.06,
  angularDamping: 3,
  sleepLinear: 0.012,                // units/s. Far below anything the eye can see, so sleep never hides a slow topple.
  sleepAngular: 0.02,
  sleepAfter: 0.45,                  // seconds the WHOLE stack must be that quiet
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

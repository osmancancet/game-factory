/**
 * Heart regeneration, computed from a timestamp rather than a ticking counter.
 *
 * The whole system is derived from `(lives, nextLifeAt)` and the wall clock, so
 * it survives the app being killed, the device sleeping, and a cold boot days
 * later — no background timer, nothing to drift.
 */
import { LIVES } from '../constants/config';

export interface LivesState {
  lives: number;
  /** epoch ms when the next heart lands; 0 when lives are full */
  nextLifeAt: number;
}

const REGEN_MS = LIVES.regenMinutes * 60_000;

/** Brings a stored lives state up to date with the current time. */
export function settleLives(state: LivesState, now: number = Date.now()): LivesState {
  if (state.lives >= LIVES.max) return { lives: LIVES.max, nextLifeAt: 0 };
  if (state.nextLifeAt <= 0) return { lives: state.lives, nextLifeAt: now + REGEN_MS };
  if (now < state.nextLifeAt) return state;

  // Award every heart whose timer elapsed while the app was away.
  const elapsed = now - state.nextLifeAt;
  const earned = 1 + Math.floor(elapsed / REGEN_MS);
  const lives = Math.min(LIVES.max, state.lives + earned);

  if (lives >= LIVES.max) return { lives: LIVES.max, nextLifeAt: 0 };
  return { lives, nextLifeAt: state.nextLifeAt + earned * REGEN_MS };
}

export function spendLife(state: LivesState, now: number = Date.now()): LivesState {
  const settled = settleLives(state, now);
  if (settled.lives <= 0) return settled;
  const lives = settled.lives - 1;
  // The refill clock starts the moment the player drops below full.
  const nextLifeAt = settled.nextLifeAt > 0 ? settled.nextLifeAt : now + REGEN_MS;
  return { lives, nextLifeAt };
}

export function addLife(state: LivesState, amount: number, now: number = Date.now()): LivesState {
  const settled = settleLives(state, now);
  const lives = Math.min(LIVES.max, settled.lives + amount);
  return lives >= LIVES.max ? { lives: LIVES.max, nextLifeAt: 0 } : { lives, nextLifeAt: settled.nextLifeAt };
}

/** ms until the next heart, or 0 when full. */
export const msUntilNextLife = (state: LivesState, now: number = Date.now()): number =>
  state.lives >= LIVES.max || state.nextLifeAt <= 0 ? 0 : Math.max(0, state.nextLifeAt - now);

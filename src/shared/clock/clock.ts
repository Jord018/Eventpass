/** Injected wherever business time is read, so tests can control it (APPROVED test rule). */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

'use strict';
const crypto = require('crypto');

/**
 * The draw, as a pure function so it can be tested on its own.
 *
 * Like pulling a chit from a hat:
 *  - you never get yourself
 *  - anyone already picked is out of the hat, so nobody is picked twice
 *  - picks don't have to be pairs: A→B does not force B→A
 *
 * One guard keeps the hat from jamming: when only two people are left to spin
 * and the other one is still in the hat, they must be picked now, otherwise the
 * last person would be left holding only their own name.
 *
 * `randomInt(n)` must return a uniform integer in [0, n). By default it is
 * crypto.randomInt, a cryptographically secure random number generator.
 *
 * @param {{id: string, giftee: string|null}[]} people
 */
function pickGiftee(people, drawerId, randomInt = crypto.randomInt) {
  const taken = new Set(people.filter(p => p.giftee).map(p => p.giftee));
  let pool = people.filter(p => p.id !== drawerId && !taken.has(p.id));
  const otherDrawers = people.filter(p => !p.giftee && p.id !== drawerId);
  if (otherDrawers.length === 1) {
    const last = otherDrawers[0];
    if (pool.some(p => p.id === last.id)) pool = [last];
  }
  if (!pool.length) return null;
  return pool[randomInt(pool.length)];
}

module.exports = { pickGiftee };

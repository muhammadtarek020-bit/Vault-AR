// Bare hands instead of the controllers: the rules, without any drawing (app.js uses them, tests/hands.test.mjs checks them).
// A Quest 2 sees a fingertip about 11 mm wrong on average (Abdlkarim et al. 2024, doi 10.3758/s13428-022-02051-8), so a finger touch is a quick look, not a measurement.
export const FINGER_MM = 11;

// is the left palm held up to the face? back: out of the back of the hand, fingers: along the fingers, toHead: from the palm to the eyes (unit vectors).
// The fingers must point up, so a hand carrying a tile from below does not open the menu. Once open it may tilt further.
export const palmShown = (open, back, fingers, toHead) => -back.dot(toHead) > (open ? 0.4 : 0.7) && fingers.y > (open ? 0.1 : 0.35);

// a touch without a trigger: the fingertip stays on one spot. step() goes from 0 to 1; after a touch the finger must leave before the next one counts
export function createDwell({ ms = 1000, still = 0.008, away = 0.04 } = {}) {
  let at = null, done = null;
  return {
    step(who, p, now) {
      if (!who) { at = null; return 0; }
      if (done?.who === who) { if (p.distanceTo(done.p) < away) return 0; done = null; }
      if (at?.who !== who || p.distanceTo(at.p) > still) at = { who, p: p.clone(), now };
      return Math.min(1, (now - at.now) / ms);
    },
    took(who, p) { at = null; done = { who, p: p.clone() }; },
    reset() { at = done = null; },
  };
}

// pressing the menu: once when the finger comes through from the front. z: metres in front of the menu, over: on a button
export function createPress({ out = 0.02, inside = 0.004 } = {}) {
  let armed = false;
  return (z, over) => { if (z > out) armed = true; if (!armed || z > inside) return false; armed = false; return over; };
}

// A sudden change in phone acceleration is only a jolt. It cannot establish
// what caused the motion, whether a user fell, or whether contact was made.
export function makeImpactCheck() {
  let previous: { at: number; acceleration: number } | undefined;
  let next = 0;
  return (x: number, y: number, z: number, at: number) => {
    if (![x, y, z, at].every(Number.isFinite)) return false;
    const acceleration = Math.hypot(x, y, z);
    const prior = previous;
    previous = { at, acceleration };
    if (!prior || at <= prior.at || at - prior.at > 350 || at < next) return false;
    if (acceleration < 2.5 || acceleration - prior.acceleration < 1.65) return false;
    next = at + 5000;
    return true;
  };
}

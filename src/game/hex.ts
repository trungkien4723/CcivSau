// Hex grid math — axial coordinates, pointy-top hexes, odd-r offset storage.

export interface Axial {
  q: number;
  r: number;
}

export const HEX_DIRS: Axial[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

// Neighbor directions and rendered corners wind in opposite directions.
export function hexCornerIndexForEdge(direction: number): number {
  return (6 - direction) % 6;
}

export function axialToOffset(q: number, r: number): { row: number; col: number } {
  return { row: r, col: q + Math.floor(r / 2) };
}

export function offsetToAxial(row: number, col: number): Axial {
  return { q: col - Math.floor(row / 2), r: row };
}

export function hexDistance(aq: number, ar: number, bq: number, br: number): number {
  const dq = aq - bq;
  const dr = ar - br;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export function hexNeighbors(q: number, r: number): Axial[] {
  return HEX_DIRS.map((d) => ({ q: q + d.q, r: r + d.r }));
}

export function hexRing(q: number, r: number, radius: number): Axial[] {
  if (radius <= 0) return [{ q, r }];
  const results: Axial[] = [];
  let cq = q + HEX_DIRS[4].q * radius;
  let cr = r + HEX_DIRS[4].r * radius;
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < radius; j++) {
      results.push({ q: cq, r: cr });
      cq += HEX_DIRS[i].q;
      cr += HEX_DIRS[i].r;
    }
  }
  return results;
}

export function hexSpiral(q: number, r: number, radius: number): Axial[] {
  const results: Axial[] = [{ q, r }];
  for (let rad = 1; rad <= radius; rad++) results.push(...hexRing(q, r, rad));
  return results;
}

export function hexLine(aq: number, ar: number, bq: number, br: number): Axial[] {
  const n = hexDistance(aq, ar, bq, br);
  if (n === 0) return [{ q: aq, r: ar }];
  const out: Axial[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const q = aq + (bq - aq) * t;
    const r = ar + (br - ar) * t;
    out.push(hexRound(q, r));
  }
  return out;
}

/** Both ray paths for hex LOS when a line touches a vertex and is half-hidden. */
export function hexLines(aq: number, ar: number, bq: number, br: number): Axial[][] {
  const n = hexDistance(aq, ar, bq, br);
  if (n === 0) return [[{ q: aq, r: ar }]];
  const start = [aq, ar, -aq - ar];
  const end = [bq, br, -bq - br];
  const delta = end.map((value, index) => value - start[index]);
  const side = [delta[1] - delta[2], delta[2] - delta[0], delta[0] - delta[1]];
  const magnitude = Math.max(...side.map(Math.abs), 1);
  return [1, -1].map((sign) => Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const point = start.map((value, index) => value + delta[index] * t + sign * side[index] / magnitude * 1e-6);
    return hexRound(point[0], point[1]);
  }));
}

export function hexRound(q: number, r: number): Axial {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  let rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { q: rq, r: rr };
}

// Pointy-top layout. Size is the circumradius (center to vertex).
export function hexToPixel(q: number, r: number, size: number): { x: number; y: number } {
  return {
    x: size * Math.sqrt(3) * (q + r / 2),
    y: size * 1.5 * r,
  };
}

export function pixelToHex(x: number, y: number, size: number): Axial {
  const q = ((Math.sqrt(3) / 3) * x - (1 / 3) * y) / size;
  const r = ((2 / 3) * y) / size;
  return hexRound(q, r);
}

export function hexCorners(cx: number, cy: number, size: number): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push({ x: cx + size * Math.cos(angle), y: cy + size * Math.sin(angle) });
  }
  return pts;
}

export function directionIndex(dq: number, dr: number): number {
  for (let i = 0; i < HEX_DIRS.length; i++) {
    if (HEX_DIRS[i].q === dq && HEX_DIRS[i].r === dr) return i;
  }
  return -1;
}

export function neighborInDirection(q: number, r: number, dir: number): Axial {
  const d = HEX_DIRS[((dir % 6) + 6) % 6];
  return { q: q + d.q, r: r + d.r };
}

export function hexRangeCenter(positions: { q: number; r: number }[]): Axial {
  if (positions.length === 0) return { q: 0, r: 0 };
  let x = 0;
  let y = 0;
  for (const p of positions) {
    x += p.q;
    y += p.r;
  }
  return hexRound(x / positions.length, y / positions.length);
}

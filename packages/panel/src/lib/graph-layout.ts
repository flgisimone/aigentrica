// Geometry of the orchestration graph (F86-01): where nodes, arrows and «×N» labels go, as pure numbers, so a test can
// check that no arrow crosses a node, nothing leaves the drawing and no label covers another. The grid leaves a gutter
// between columns and a lane between rows that no node occupies: arrows between adjacent columns curve in the gutter,
// arrows within a column loop in the gutter on the right, arrows that skip columns run along a lane (UI-01..UI-06).
import type { GraphEdge, GraphNode } from "./model.ts";

export const NODE_W = 192;
export const NODE_H = 60;
export const GAP_X = 88;
export const GAP_Y = 36;
export const PAD = 16;
export const COL_W = NODE_W + GAP_X;
export const ROW_H = NODE_H + GAP_Y;
const LABEL_H = 16;
const CORNER = 8;

type Point = [number, number];
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface EdgeLayout {
  edge: GraphEdge;
  d: string;
  /** Points along the drawn path, for the label and for the tests. */
  points: Point[];
  label: (Box & { text: string }) | null;
}

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inflate = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + 2 * by, h: b.h + 2 * by });

/** A path made of lines and cubic curves that keeps sample points of what it draws. */
class Path {
  d: string;
  points: Point[];
  private at: Point;
  constructor(start: Point) {
    this.d = `M${start[0]} ${start[1]}`;
    this.points = [start];
    this.at = start;
  }
  line(to: Point) {
    const [x0, y0] = this.at;
    const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - x0, to[1] - y0) / 4));
    for (let i = 1; i <= steps; i++) this.points.push([x0 + ((to[0] - x0) * i) / steps, y0 + ((to[1] - y0) * i) / steps]);
    this.d += `L${to[0]} ${to[1]}`;
    this.at = to;
  }
  curve(c1: Point, c2: Point, to: Point) {
    const p0 = this.at;
    for (let i = 1; i <= 24; i++) {
      const t = i / 24;
      const u = 1 - t;
      const at = (k: 0 | 1) => u * u * u * p0[k] + 3 * u * u * t * c1[k] + 3 * u * t * t * c2[k] + t * t * t * to[k];
      this.points.push([at(0), at(1)]);
    }
    this.d += `C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${to[0]} ${to[1]}`;
    this.at = to;
  }
  /** Through orthogonal corners, each rounded by CORNER px. */
  through(corners: Point[], end: Point) {
    const all = [...corners, end];
    for (let i = 0; i < corners.length; i++) {
      const [cx, cy] = corners[i]!;
      const [px, py] = this.at;
      const [nx, ny] = all[i + 1]!;
      const inDir: Point = [Math.sign(cx - px), Math.sign(cy - py)];
      const outDir: Point = [Math.sign(nx - cx), Math.sign(ny - cy)];
      const before: Point = [cx - inDir[0] * CORNER, cy - inDir[1] * CORNER];
      const after: Point = [cx + outDir[0] * CORNER, cy + outDir[1] * CORNER];
      this.line(before);
      this.curve([cx, cy], [cx, cy], after);
    }
    this.line(end);
  }
}

/** Nth spread around a centre: 0, +5, −5, +10, −10…, within ±limit. */
const fan = (n: number, limit: number) => Math.min(Math.ceil(n / 2) * 5, limit) * (n % 2 ? 1 : -1);

export function layoutGraph(columns: number, nodes: readonly GraphNode[], edges: readonly GraphEdge[]) {
  const rows = Math.max(1, ...nodes.map((n) => n.row + 1));
  const width = PAD * 2 + columns * COL_W;
  const height = PAD * 2 + rows * ROW_H;
  const boxes = new Map<string, Box>(nodes.map((n) => [n.id, { x: PAD + n.col * COL_W, y: PAD + n.row * ROW_H, w: NODE_W, h: NODE_H }]));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const lanes = new Map<number, number>();

  // Ports: the arrows that touch one side of a node are spread along it, ordered by the height of their other end, so
  // they do not meet in one point and A→B and B→A never share one (UI-05).
  const side = (e: GraphEdge, end: "from" | "to") => {
    const dc = byId.get(e.to)!.col - byId.get(e.from)!.col;
    return dc === 0 || (dc > 0) === (end === "from") ? "right" : "left";
  };
  const ends = new Map<string, { i: number; end: "from" | "to"; other: number }[]>();
  edges.forEach((e, i) => {
    for (const end of ["from", "to"] as const) {
      const key = `${e[end]} ${side(e, end)}`;
      const other = boxes.get(end === "from" ? e.to : e.from)!.y;
      ends.set(key, [...(ends.get(key) ?? []), { i, end, other }]);
    }
  });
  const port = new Map<string, number>();
  for (const [key, list] of ends) {
    const box = boxes.get(key.split(" ")[0]!)!;
    list.sort((p, q) => p.other - q.other || (p.end === q.end ? p.i - q.i : p.end === "from" ? -1 : 1));
    list.forEach((p, k) => port.set(`${p.i} ${p.end}`, box.y + ((k + 1) * NODE_H) / (list.length + 1)));
  }

  const laid: EdgeLayout[] = edges.map((edge, i) => {
    const a = byId.get(edge.from)!;
    const b = byId.get(edge.to)!;
    const ab = boxes.get(edge.from)!;
    const bb = boxes.get(edge.to)!;
    const dc = b.col - a.col;
    const y1 = port.get(`${i} from`)!;
    const y2 = port.get(`${i} to`)!;
    if (dc === 0) {
      // Within a column: a loop in the gutter on the right, wider for distant rows and for the way up.
      const x = ab.x + NODE_W;
      const bulge = 20 + Math.min(32, 8 * Math.abs(b.row - a.row)) + (b.row < a.row ? 10 : 0);
      const p = new Path([x, y1]);
      p.curve([x + bulge, y1], [x + bulge, y2], [x + 2, y2]);
      return { edge, d: p.d, points: p.points, label: null };
    }
    const dir = Math.sign(dc);
    const x1 = dir > 0 ? ab.x + NODE_W : ab.x;
    const x2 = dir > 0 ? bb.x - 2 : bb.x + NODE_W + 2;
    const p = new Path([x1, y1]);
    if (Math.abs(dc) === 1) {
      const cx = (x1 + x2) / 2;
      p.curve([cx, y1], [cx, y2], [x2, y2]);
    } else {
      // Skipping columns: down the source's gutter, along the lane under the upper row, up the target's gutter.
      const lane = Math.min(a.row, b.row);
      const k = lanes.get(lane) ?? 0;
      lanes.set(lane, k + 1);
      const laneY = PAD + lane * ROW_H + NODE_H + GAP_Y / 2 + fan(k, GAP_Y / 2 - LABEL_H / 2 - 2);
      const g1 = x1 + dir * (GAP_X / 2 + fan(k, 20));
      const g2 = (dir > 0 ? bb.x : bb.x + NODE_W) - dir * (GAP_X / 2 + fan(k, 20));
      p.through(
        [
          [g1, y1],
          [g1, laneY],
          [g2, laneY],
          [g2, y2],
        ],
        [x2, y2],
      );
    }
    return { edge, d: p.d, points: p.points, label: null };
  });

  // «×N» labels: on their arrow, as near its middle as possible, clear of nodes, of other labels and of the edges.
  const placed: Box[] = [];
  const nodeBoxes = [...boxes.values()].map((b) => inflate(b, 2));
  for (const e of laid) {
    if (e.edge.count < 2) continue;
    const text = `×${e.edge.count}`;
    const w = 8 + 7 * text.length;
    const mid = (e.points.length - 1) / 2;
    const order = e.points.map((_, i) => i).sort((i, j) => Math.abs(i - mid) - Math.abs(j - mid));
    const fits = (box: Box) =>
      box.x >= 0 && box.y >= 0 && box.x + box.w <= width && box.y + box.h <= height && !nodeBoxes.some((n) => overlap(n, box)) && !placed.some((l) => overlap(l, box));
    const at = (i: number): Box => ({ x: e.points[i]![0] - w / 2, y: e.points[i]![1] - LABEL_H / 2, w, h: LABEL_H });
    const box = order.map(at).find(fits) ?? at(order[0]!);
    placed.push(box);
    e.label = { ...box, text };
  }
  return { width, height, boxes, edges: laid };
}

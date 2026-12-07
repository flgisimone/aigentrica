// Geometry of the orchestration graph (F86-01): where the turns and the arrows go, as pure numbers, so a test can check
// that no arrow crosses a turn and nothing leaves the drawing. One row per department, one column per turn: every arrow
// joins a turn to the next column, as an elbow drawn halfway between the two (straight on the same row).
import type { GraphEdge, GraphNode } from "./model.ts";

export const NODE_W = 152;
export const NODE_H = 60;
export const GAP_X = 48;
export const GAP_Y = 36;
export const PAD = 16;
export const COL_W = NODE_W + GAP_X;
export const ROW_H = NODE_H + GAP_Y;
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
  /** Points along the drawn path, for the tests. */
  points: Point[];
}

/** Points every 4 px along a straight segment, without its start. */
function along([x0, y0]: Point, [x1, y1]: Point): Point[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4));
  return Array.from({ length: steps }, (_, i): Point => [x0 + ((x1 - x0) * (i + 1)) / steps, y0 + ((y1 - y0) * (i + 1)) / steps]);
}

/** The elbow from the right side of `a` to the left side of `b`, corners rounded by CORNER px. */
function elbow(a: Box, b: Box): { d: string; points: Point[] } {
  const x1 = a.x + a.w;
  const x2 = b.x - 2;
  const y1 = a.y + a.h / 2;
  const y2 = b.y + b.h / 2;
  if (Math.abs(y2 - y1) < 2 * CORNER) return { d: `M${x1} ${y1}L${x2} ${y2}`, points: [[x1, y1], ...along([x1, y1], [x2, y2])] };
  const mx = (x1 + x2) / 2;
  const dir = Math.sign(y2 - y1);
  const p1: Point = [mx - CORNER, y1];
  const p2: Point = [mx, y1 + dir * CORNER];
  const p3: Point = [mx, y2 - dir * CORNER];
  const p4: Point = [mx + CORNER, y2];
  return {
    d: `M${x1} ${y1}L${p1[0]} ${p1[1]}Q${mx} ${y1} ${p2[0]} ${p2[1]}L${p3[0]} ${p3[1]}Q${mx} ${y2} ${p4[0]} ${p4[1]}L${x2} ${y2}`,
    points: [[x1, y1], ...along([x1, y1], p1), p2, ...along(p2, p3), p4, ...along(p4, [x2, y2])],
  };
}

/** `minRows`: rows drawn even when empty (the five department rows). */
export function layoutGraph(columns: number, nodes: readonly GraphNode[], edges: readonly GraphEdge[], minRows = 1) {
  const rows = Math.max(minRows, ...nodes.map((n) => n.row + 1));
  const width = PAD * 2 + columns * COL_W - GAP_X;
  const height = PAD * 2 + rows * ROW_H - GAP_Y;
  const boxes = new Map<string, Box>(nodes.map((n) => [n.id, { x: PAD + n.col * COL_W, y: PAD + n.row * ROW_H, w: NODE_W, h: NODE_H }]));
  const laid: EdgeLayout[] = edges.map((edge) => ({ edge, ...elbow(boxes.get(edge.from)!, boxes.get(edge.to)!) }));
  return { width, height, boxes, edges: laid };
}

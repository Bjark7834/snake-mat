/**
 * Sprite drawing shared by the board and the how-to-play pictures, so the snake
 * looks exactly the same in both places.
 */

export interface Dir {
  x: number;
  y: number;
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/** One body cell. x and y are the cell's top-left corner in pixels. */
export function drawSnakeBody(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cell: number,
  color: string,
): void {
  ctx.fillStyle = color;
  roundRectPath(ctx, x + cell * 0.08, y + cell * 0.08, cell * 0.84, cell * 0.84, cell * 0.26);
  ctx.fill();
}

/** A body cell plus the eyes and the flicking forked tongue of the head. */
export function drawSnakeHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cell: number,
  color: string,
  dir: Dir,
  timeMs: number,
  reduceMotion: boolean,
): void {
  drawSnakeBody(ctx, x, y, cell, color);

  const cx = x + cell / 2;
  const cy = y + cell / 2;

  const r = Math.max(1, cell * 0.09);
  const fx = cx + dir.x * cell * 0.19;
  const fy = cy + dir.y * cell * 0.19;
  const ox = dir.x !== 0 ? 0 : cell * 0.2;
  const oy = dir.y !== 0 ? 0 : cell * 0.2;
  ctx.fillStyle = "#0d2013";
  for (const sign of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(fx + ox * sign, fy + oy * sign, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const flick = reduceMotion ? 1 : 0.55 + 0.45 * Math.abs(Math.sin(timeMs / 320));
  const mouthX = cx + dir.x * cell * 0.18;
  const mouthY = cy + dir.y * cell * 0.18;
  const tipX = mouthX + dir.x * cell * 0.44 * flick;
  const tipY = mouthY + dir.y * cell * 0.44 * flick;
  const px = -dir.y;
  const py = dir.x;
  const fork = cell * 0.15;
  const reach = cell * 0.1 * flick;

  ctx.strokeStyle = "#F2705C";
  ctx.lineWidth = Math.max(2, cell * 0.095);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(mouthX, mouthY);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX + px * fork + dir.x * reach, tipY + py * fork + dir.y * reach);
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - px * fork + dir.x * reach, tipY - py * fork + dir.y * reach);
  ctx.stroke();
}

/**
 * Every sprite of the game in one place: the snake (body, head with eyes and
 * tongue), the pineapple, ginger and scissors.
 *
 * The board, the tutorial pictures, the Tilpas carousels and the inline sprites
 * in the how-to-play text all call these functions, so anything that uses a
 * sprite here automatically looks the same everywhere it appears. Add a new
 * drawing to this file and reuse it instead of drawing it a second time.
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

/** A pineapple with its leaves and the number that is its answer. */
export function drawPineapple(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cell: number,
  label: string,
): void {
  const pad = cell * 0.06;
  const body = { x: x + pad, y: y + cell * 0.16, w: cell - pad * 2, h: cell * 0.78 };

  ctx.fillStyle = "#7FA83A";
  for (const offset of [-0.22, 0, 0.22]) {
    ctx.save();
    ctx.translate(x + cell / 2 + offset * cell, y + cell * 0.13);
    ctx.rotate(offset * 0.9);
    ctx.fillRect(-cell * 0.045, -cell * 0.14, cell * 0.09, cell * 0.16);
    ctx.restore();
  }

  ctx.fillStyle = "#F5C542";
  roundRectPath(ctx, body.x, body.y, body.w, body.h, cell * 0.22);
  ctx.fill();
  ctx.strokeStyle = "rgba(90, 60, 0, 0.45)";
  ctx.lineWidth = Math.max(1, cell * 0.035);
  ctx.stroke();

  ctx.save();
  roundRectPath(ctx, body.x, body.y, body.w, body.h, cell * 0.22);
  ctx.clip();
  ctx.strokeStyle = "rgba(150, 105, 10, 0.35)";
  ctx.lineWidth = Math.max(1, cell * 0.03);
  for (let i = -2; i < 4; i++) {
    const sx = body.x + (i * body.w) / 2;
    ctx.beginPath();
    ctx.moveTo(sx, body.y);
    ctx.lineTo(sx + body.h, body.y + body.h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx + body.h, body.y);
    ctx.lineTo(sx, body.y + body.h);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = "#2A2000";
  ctx.font = `700 ${Math.max(8, cell * 0.46)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + cell / 2, body.y + body.h / 2);
}

/** Ginger: a pale root with an orange knob. */
export function drawGinger(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cell: number,
): void {
  const pad = cell * 0.2;
  ctx.fillStyle = "#E9E4CE";
  roundRectPath(ctx, x + pad, y + cell * 0.26, cell - pad * 2, cell * 0.62, cell * 0.16);
  ctx.fill();
  ctx.strokeStyle = "#b9b39c";
  ctx.lineWidth = Math.max(1, cell * 0.03);
  ctx.stroke();
  ctx.fillStyle = "#E9963F";
  ctx.beginPath();
  ctx.arc(x + cell / 2, y + cell * 0.58, cell * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#F7EFD8";
  ctx.fillRect(x + pad + cell * 0.06, y + cell * 0.3, cell * 0.1, cell * 0.1);
}

/** Scissors: two crossed blades with orange handles. */
export function drawScissors(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cell: number,
): void {
  ctx.strokeStyle = "#D7DEE6";
  ctx.lineWidth = Math.max(1.5, cell * 0.1);
  ctx.lineCap = "round";
  const inset = cell * 0.22;
  ctx.beginPath();
  ctx.moveTo(x + inset, y + inset);
  ctx.lineTo(x + cell - inset, y + cell - inset);
  ctx.moveTo(x + cell - inset, y + inset);
  ctx.lineTo(x + inset, y + cell - inset);
  ctx.stroke();
  ctx.fillStyle = "#F2705C";
  for (const [cx, cy] of [
    [x + inset, y + cell - inset],
    [x + cell - inset, y + cell - inset],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }
}

import type { GameplayConfig } from "./config";
import { gingerFactorFor } from "./config";
import { generateProblem } from "./math";
import type { SfxName } from "./audio";
import type { Palette } from "./state";
import {
  drawGinger,
  drawPineapple,
  drawScissors,
  drawSnakeBody,
  drawSnakeHead,
} from "./sprites";

export interface HudState {
  points: number;
  correct: number;
  length: number;
  /** Longest the snake got during the round; the end screen shows this. */
  maxLength: number;
  level: number;
  streak: number;
  streakGoal: number;
  gingerMs: number;
  gingerDurationMs: number;
  movesPerSecond: number;
}

export interface GameHooks {
  onHud(hud: HudState): void;
  onProblem(text: string): void;
  onSfx(name: SfxName): void;
  onEnd(hud: HudState): void;
}

export interface GameOptions {
  canvas: HTMLCanvasElement;
  cfg: GameplayConfig;
  palette: Palette;
  reduceMotion: boolean;
  hooks: GameHooks;
}

interface Cell {
  x: number;
  y: number;
}

interface Pineapple extends Cell {
  value: number;
}

type Status = "idle" | "running" | "paused" | "over";

const MIN_LENGTH = 3;
/** Cells straight ahead of the head where nothing is allowed to spawn. */
const SPAWN_SAFE_STEPS = 3;

export class SnakeGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly cfg: GameplayConfig;
  private readonly palette: Palette;
  private readonly reduceMotion: boolean;
  private readonly hooks: GameHooks;

  private cells = 20;
  private snake: Cell[] = [];
  private dir: Cell = { x: 1, y: 0 };
  private queue: Cell[] = [];
  private pineapples: Pineapple[] = [];
  private ginger: Cell | null = null;
  private scissors: Cell | null = null;
  private answer = 0;
  private points = 0;
  private correct = 0;
  private streak = 0;
  private pendingGrowth = 0;
  private maxLength = 0;
  private status: Status = "idle";
  private accumulator = 0;
  private lastFrame = 0;
  private raf = 0;
  private gingerUntil = 0;
  private gingerReadyAt = 0;
  private scissorsReadyAt = 0;
  /** Movement starts here, so every round opens with a short countdown. */
  private moveFrom = 0;
  /** Cut shown after the scissors: the lost cells and the cut line on the board. */
  private cutAnim: {
    start: number;
    cells: Cell[];
    cutX: number;
    cutY: number;
    angle: number;
  } | null = null;
  private shakeUntil = 0;
  /** When the debug freeze started; 0 while the round is not frozen. */
  private frozenAt = 0;
  private hudAt = 0;
  private readonly observer?: ResizeObserver;

  constructor(options: GameOptions) {
    this.canvas = options.canvas;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D is not available in this browser.");
    this.ctx = ctx;
    this.cfg = { ...options.cfg };
    this.palette = options.palette;
    this.reduceMotion = options.reduceMotion;
    this.hooks = options.hooks;

    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => {
        this.resize();
        this.render();
      });
      this.observer.observe(this.canvas);
    }
  }

  get config(): GameplayConfig {
    return this.cfg;
  }

  startRound(): void {
    this.cells = this.cfg.boardSize;
    const mid = Math.floor(this.cells / 2);
    const startLen = Math.min(this.cfg.startLength, this.cells - 2);
    this.snake = [];
    for (let i = 0; i < startLen; i++) {
      this.snake.push({ x: mid - i, y: mid });
    }
    this.dir = { x: 1, y: 0 };
    this.queue = [];
    this.pineapples = [];
    this.ginger = null;
    this.scissors = null;
    this.points = 0;
    this.correct = 0;
    this.streak = 0;
    this.pendingGrowth = 0;
    this.maxLength = this.snake.length;
    this.shakeUntil = 0;
    this.accumulator = 0;
    this.gingerUntil = 0;

    const now = performance.now();
    this.moveFrom = now + this.cfg.startDelayMs;
    this.cutAnim = null;
    this.gingerReadyAt = now + this.cfg.gingerIntervalMs;
    this.scissorsReadyAt = now + this.cfg.scissorsIntervalMs;

    this.status = "running";
    this.newProblem();
    this.resize();
    this.pushHud(now, true);
    this.lastFrame = now;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.frame);
  }

  pause(): void {
    if (this.status !== "running") return;
    this.status = "paused";
    cancelAnimationFrame(this.raf);
    this.render();
  }

  resume(): void {
    if (this.status !== "paused") return;
    this.status = "running";
    this.lastFrame = performance.now();
    this.accumulator = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  /**
   * Debug freeze: stops the clock exactly where it is, without the pause
   * overlay. Everything that waits on a timer keeps waiting.
   */
  freeze(): void {
    if (this.status !== "running") return;
    this.frozenAt = performance.now();
    this.status = "paused";
    cancelAnimationFrame(this.raf);
    this.render();
  }

  get frozen(): boolean {
    return this.frozenAt !== 0;
  }

  /** Continues after a freeze and shifts every timer by the frozen time. */
  unfreeze(): void {
    if (this.status !== "paused" || this.frozenAt === 0) return;
    const shift = performance.now() - this.frozenAt;
    this.frozenAt = 0;
    this.moveFrom += shift;
    this.gingerReadyAt += shift;
    this.scissorsReadyAt += shift;
    if (this.gingerUntil > 0) this.gingerUntil += shift;
    if (this.shakeUntil > 0) this.shakeUntil += shift;
    if (this.cutAnim) this.cutAnim.start += shift;
    this.status = "running";
    this.lastFrame = performance.now();
    this.accumulator = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.observer?.disconnect();
    this.status = "idle";
  }

  turn(dx: number, dy: number): void {
    if (this.status !== "running") return;
    const last = this.queue.length > 0 ? this.queue[this.queue.length - 1] : this.dir;
    if (last.x + dx === 0 && last.y + dy === 0) return;
    if (last.x === dx && last.y === dy) return;
    if (this.queue.length >= 2) return;
    this.queue.push({ x: dx, y: dy });
  }

  private frame = (time: number): void => {
    if (this.status !== "running") return;
    if (time < this.moveFrom) {
      this.lastFrame = time;
      this.accumulator = 0;
      this.render();
      this.pushHud(time);
      this.raf = requestAnimationFrame(this.frame);
      return;
    }
    const delta = this.lastFrame ? Math.min(250, time - this.lastFrame) : 16;
    this.lastFrame = time;
    this.accumulator += delta;

    const interval = this.stepInterval(time);
    let guard = 0;
    while (this.accumulator >= interval && this.status === "running" && guard < 5) {
      this.accumulator -= interval;
      this.step();
      guard++;
    }
    if (this.status !== "running") {
      this.render();
      return;
    }
    this.updateSpawns(time);
    this.render();
    this.pushHud(time);
    this.raf = requestAnimationFrame(this.frame);
  };

  private stepInterval(time: number): number {
    return 1000 / this.cfg.movesPerSecond / this.gingerFactor(time);
  }

  /**
   * Ginger used to snap to half speed and snap back. It now eases in and out
   * over a short ramp, so the change of pace is smooth instead of jarring.
   */
  private gingerFactor(time: number): number {
    const factor = gingerFactorFor(this.cfg);
    const duration = this.cfg.gingerDurationMs;
    const startedAt = this.gingerUntil - duration;
    if (time >= this.gingerUntil || time < startedAt) return 1;
    const ramp = Math.min(1400, duration * 0.4);
    if (ramp <= 0) return factor;
    const rampIn = Math.min(1, (time - startedAt) / ramp);
    const rampOut = Math.min(1, (this.gingerUntil - time) / ramp);
    const k = Math.min(rampIn, rampOut);
    const smooth = k * k * (3 - 2 * k);
    return 1 + (factor - 1) * smooth;
  }

  private step(): void {
    const next = this.queue.shift();
    if (next) this.dir = next;
    const head: Cell = {
      x: this.snake[0].x + this.dir.x,
      y: this.snake[0].y + this.dir.y,
    };

    if (head.x < 0 || head.x >= this.cells || head.y < 0 || head.y >= this.cells) {
      this.finish();
      return;
    }

    const growing = this.pendingGrowth > 0;
    const body = growing ? this.snake : this.snake.slice(0, this.snake.length - 1);
    if (body.some((c) => c.x === head.x && c.y === head.y)) {
      this.finish();
      return;
    }

    this.snake.unshift(head);
    if (growing) this.pendingGrowth -= 1;
    else this.snake.pop();
    if (this.snake.length > this.maxLength) this.maxLength = this.snake.length;

    this.collectAt(head);
  }

  private collectAt(head: Cell): void {
    const now = performance.now();
    const pineapple = this.pineapples.find((p) => p.x === head.x && p.y === head.y);
    if (pineapple) {
      this.handlePineapple(pineapple);
      return;
    }
    if (this.ginger && this.ginger.x === head.x && this.ginger.y === head.y) {
      this.ginger = null;
      this.gingerUntil = now + this.cfg.gingerDurationMs;
      this.gingerReadyAt = this.gingerUntil + this.cfg.gingerCooldownMs + this.cfg.gingerIntervalMs;
      this.hooks.onSfx("ginger");
      this.pushHud(now, true);
      return;
    }
    if (this.scissors && this.scissors.x === head.x && this.scissors.y === head.y) {
      this.scissors = null;
      const removed: Cell[] = [];
      while (removed.length < this.cfg.scissorsSegments && this.snake.length > MIN_LENGTH) {
        const part = this.snake.pop();
        if (part) removed.push(part);
      }
      if (!this.reduceMotion && removed.length > 0) {
        // The cut line sits between the new tail and the segment that comes
        // loose next, so the scissors snap where the segments detach.
        const last = removed[removed.length - 1];
        const base = this.snake[this.snake.length - 1];
        let dx = -1;
        let dy = 0;
        if (base) {
          dx = last.x - base.x;
          dy = last.y - base.y;
          const len = Math.hypot(dx, dy);
          if (len > 0) {
            dx /= len;
            dy /= len;
          } else {
            dx = -1;
            dy = 0;
          }
        }
        this.cutAnim = {
          start: now,
          cells: removed,
          cutX: last.x + 0.5 - dx * 0.5,
          cutY: last.y + 0.5 - dy * 0.5,
          angle: Math.atan2(dy, dx),
        };
      }
      this.hooks.onSfx("scissors");
      this.pushHud(now, true);
    }
  }

  private handlePineapple(pineapple: Pineapple): void {
    this.pineapples = this.pineapples.filter((p) => p !== pineapple);
    const now = performance.now();

    if (pineapple.value === this.answer) {
      this.points += 1;
      this.correct += 1;
      this.streak += 1;
      this.hooks.onSfx("correct");
      if (this.streak >= this.cfg.answersPerGrowth) {
        this.streak = 0;
        this.pendingGrowth += this.cfg.segmentsPerGrowth;
        this.hooks.onSfx("grow");
      }
    } else {
      this.hooks.onSfx("wrong");
      if (this.cfg.hardMode) {
        // Hard mode: one wrong pineapple is the end of the round.
        this.pushHud(now, true);
        this.finish();
        return;
      }
      this.pendingGrowth += this.cfg.wrongAnswerSegments;
      if (!this.reduceMotion) this.shakeUntil = now + 260;
    }

    this.newProblem();
    this.pushHud(now, true);
  }

  private newProblem(): void {
    const problem = generateProblem(this.cfg.level, this.cfg.pineapples);
    this.answer = problem.answer;
    this.pineapples = [];
    const free = this.freeCells();
    for (const value of problem.options) {
      const cell = free.pop();
      if (!cell) break;
      this.pineapples.push({ ...cell, value });
    }
    this.hooks.onProblem(problem.text);
  }

  private occupied(): Set<string> {
    const set = new Set<string>();
    for (const c of this.snake) set.add(`${c.x},${c.y}`);
    for (const p of this.pineapples) set.add(`${p.x},${p.y}`);
    if (this.ginger) set.add(`${this.ginger.x},${this.ginger.y}`);
    if (this.scissors) set.add(`${this.scissors.x},${this.scissors.y}`);
    return set;
  }

  /**
   * The cells straight ahead of the head. Nothing spawns there, so a pineapple
   * can never appear under the snake and be eaten before the player sees it.
   */
  private dangerCells(): Set<string> {
    const danger = new Set<string>();
    const head = this.snake[0];
    if (!head) return danger;
    const directions: Cell[] = [this.dir];
    const queued = this.queue[0];
    if (queued) directions.push(queued);
    for (const dir of directions) {
      let x = head.x;
      let y = head.y;
      for (let step = 1; step <= SPAWN_SAFE_STEPS; step++) {
        x += dir.x;
        y += dir.y;
        if (x < 0 || x >= this.cells || y < 0 || y >= this.cells) break;
        danger.add(`${x},${y}`);
      }
    }
    return danger;
  }

  private freeCells(): Cell[] {
    const taken = this.occupied();
    const danger = this.dangerCells();
    const free: Cell[] = [];
    const safe: Cell[] = [];
    for (let y = 0; y < this.cells; y++) {
      for (let x = 0; x < this.cells; x++) {
        const key = `${x},${y}`;
        if (taken.has(key)) continue;
        free.push({ x, y });
        if (!danger.has(key)) safe.push({ x, y });
      }
    }
    // If the board is nearly full, use any free cell rather than spawning nothing.
    const pool = safe.length > 0 ? safe : free;
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool;
  }

  private updateSpawns(time: number): void {
    if (!this.ginger && time >= this.gingerReadyAt) {
      const cell = this.freeCells().pop();
      if (cell) {
        this.ginger = cell;
        this.gingerReadyAt = time + this.cfg.gingerIntervalMs;
      }
    }
    if (!this.scissors && time >= this.scissorsReadyAt) {
      const cell = this.freeCells().pop();
      if (cell) {
        this.scissors = cell;
        this.scissorsReadyAt = time + this.cfg.scissorsIntervalMs;
      }
    }
  }

  private hudState(now: number): HudState {
    return {
      points: this.points,
      correct: this.correct,
      length: this.snake.length,
      maxLength: this.maxLength,
      level: this.cfg.level,
      streak: this.streak,
      streakGoal: this.cfg.answersPerGrowth,
      gingerMs: Math.max(0, this.gingerUntil - now),
      gingerDurationMs: this.cfg.gingerDurationMs,
      movesPerSecond: this.cfg.movesPerSecond,
    };
  }

  private pushHud(now: number, force = false): void {
    if (!force && now - this.hudAt < 80) return;
    this.hudAt = now;
    this.hooks.onHud(this.hudState(now));
  }

  private finish(): void {
    if (this.status === "over") return;
    this.status = "over";
    cancelAnimationFrame(this.raf);
    const hud = this.hudState(performance.now());
    this.hooks.onHud(hud);
    this.render();
    this.hooks.onEnd(hud);
  }

  private resize(): void {
    const size = this.canvas.clientWidth || 320;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixels = Math.round(size * dpr);
    if (this.canvas.width !== pixels || this.canvas.height !== pixels) {
      this.canvas.width = pixels;
      this.canvas.height = pixels;
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const size = this.canvas.width;
    if (!size) return;
    const cell = size / this.cells;
    const shake = !this.reduceMotion && performance.now() < this.shakeUntil ? cell * 0.18 : 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
    }

    ctx.fillStyle = this.palette.boardBg;
    ctx.fillRect(-shake, -shake, size + shake * 2, size + shake * 2);

    ctx.strokeStyle = this.palette.grid;
    ctx.lineWidth = Math.max(1, cell * 0.04);
    for (let i = 1; i < this.cells; i++) {
      const p = i * cell;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    for (const pineapple of this.pineapples) {
      drawPineapple(ctx, pineapple.x * cell, pineapple.y * cell, cell, String(pineapple.value));
    }
    if (this.ginger) drawGinger(ctx, this.ginger.x * cell, this.ginger.y * cell, cell);
    if (this.scissors) drawScissors(ctx, this.scissors.x * cell, this.scissors.y * cell, cell);

    for (let i = this.snake.length - 1; i >= 0; i--) {
      const part = this.snake[i];
      if (i === 0) {
        drawSnakeHead(
          ctx,
          part.x * cell,
          part.y * cell,
          cell,
          this.palette.snakeHead,
          this.dir,
          performance.now(),
          this.reduceMotion,
        );
      } else {
        drawSnakeBody(ctx, part.x * cell, part.y * cell, cell, this.palette.snake);
      }
    }

    this.drawCut(cell, performance.now());
    if (performance.now() < this.moveFrom) {
      this.drawCountdown(cell, this.moveFrom - performance.now());
    }

    ctx.restore();
  }

  /** The few seconds before the snake moves: a big number and a "Klar" hint. */
  private drawCountdown(cell: number, msLeft: number): void {
    const ctx = this.ctx;
    const size = this.canvas.width;
    ctx.fillStyle = "rgba(6, 15, 24, 0.55)";
    ctx.fillRect(0, 0, size, size);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round(cell * 2.2)}px system-ui, sans-serif`;
    ctx.fillText(String(Math.max(1, Math.ceil(msLeft / 1000))), size / 2, size / 2 - cell * 0.35);
    ctx.fillStyle = "rgba(242, 246, 250, 0.85)";
    ctx.font = `600 ${Math.round(cell * 0.5)}px system-ui, sans-serif`;
    ctx.fillText("Klar", size / 2, size / 2 + cell * 1.2);
  }

  /**
   * Scissors are eaten at the tail: the removed segments fade out where they
   * were and a pair of scissors snaps shut on the line where they detach.
   */
  private drawCut(cell: number, now: number): void {
    const anim = this.cutAnim;
    if (!anim) return;
    const life = 640;
    const elapsed = now - anim.start;
    if (elapsed >= life) {
      this.cutAnim = null;
      return;
    }
    const ctx = this.ctx;
    const p = elapsed / life;
    const cx = anim.cutX * cell;
    const cy = anim.cutY * cell;

    ctx.globalAlpha = Math.max(0, 1 - p * 1.2);
    for (const part of anim.cells) {
      drawSnakeBody(ctx, part.x * cell, part.y * cell, cell, this.palette.snake);
    }

    const snap = Math.min(1, p / 0.5);
    const open = (1 - snap) * 0.6 + 0.06;
    const tip = cell * 0.62;
    ctx.globalAlpha = p < 0.75 ? 1 : Math.max(0, (1 - p) / 0.25);
    ctx.strokeStyle = "#E4EAF1";
    ctx.lineWidth = Math.max(2, cell * 0.12);
    ctx.lineCap = "round";
    for (const sign of [-1, 1]) {
      const a = anim.angle + sign * open;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * tip, cy + Math.sin(a) * tip);
      ctx.stroke();
    }
    ctx.fillStyle = "#F2705C";
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

}

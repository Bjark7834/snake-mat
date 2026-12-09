export type BoardSize = 11 | 14 | 17;
export type PineappleCount = 3 | 5;
export type SpeedName = "slow" | "medium" | "fast";

/** Every gameplay value in the game lives here. Nothing is hardcoded elsewhere. */
export interface GameplayConfig {
  boardSize: BoardSize;
  movesPerSecond: number;
  pineapples: PineappleCount;
  level: number;
  answersPerGrowth: number;
  segmentsPerGrowth: number;
  startLength: number;
  wrongAnswerSegments: number;
  gingerIntervalMs: number;
  gingerDurationMs: number;
  gingerSpeedFactor: number;
  gingerCooldownMs: number;
  scissorsIntervalMs: number;
  scissorsSegments: number;
  /** Quiet moment before the snake starts moving, so a round never begins mid-freeze. */
  startDelayMs: number;
  /** Hard mode: a wrong pineapple ends the round instead of growing the snake. */
  hardMode: boolean;
}

export const SPEEDS: Record<SpeedName, number> = {
  slow: 5,
  medium: 8,
  fast: 11,
};

export const SPEED_NAMES: SpeedName[] = ["slow", "medium", "fast"];

export const BOARD_SIZES: BoardSize[] = [11, 14, 17];

export const DEFAULT_CONFIG: GameplayConfig = {
  boardSize: 17,
  movesPerSecond: SPEEDS.medium,
  pineapples: 3,
  level: 0,
  answersPerGrowth: 5,
  segmentsPerGrowth: 1,
  startLength: 3,
  wrongAnswerSegments: 2,
  gingerIntervalMs: 8000,
  gingerDurationMs: 6000,
  /** Half speed on Mellem and Hurtig; Langsom keeps 0.75, see gingerFactorFor. */
  gingerSpeedFactor: 0.5,
  gingerCooldownMs: 10000,
  scissorsIntervalMs: 20000,
  scissorsSegments: 3,
  startDelayMs: 1600,
  hardMode: false,
};

function clamp(value: number, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function intClamp(value: unknown, min: number, max: number, fallback: number): number {
  return Math.round(clamp(Number(value), min, max, fallback));
}

/** Accepts anything (including old saved data) and always returns a usable config. */
export function sanitizeConfig(raw: Partial<GameplayConfig> | null | undefined): GameplayConfig {
  const d = DEFAULT_CONFIG;
  if (!raw) return { ...d };
  const board = Number(raw.boardSize);
  const pines = Number(raw.pineapples);
  return {
    boardSize: (BOARD_SIZES as number[]).includes(board) ? (board as BoardSize) : d.boardSize,
    movesPerSecond: clamp(Number(raw.movesPerSecond), 1, 20, d.movesPerSecond),
    pineapples: pines === 5 ? 5 : 3,
    level: intClamp(raw.level, 0, 9, d.level),
    answersPerGrowth: intClamp(raw.answersPerGrowth, 1, 10, d.answersPerGrowth),
    segmentsPerGrowth: intClamp(raw.segmentsPerGrowth, 0, 5, d.segmentsPerGrowth),
    startLength: intClamp(raw.startLength, 2, 10, d.startLength),
    wrongAnswerSegments: intClamp(raw.wrongAnswerSegments, 0, 10, d.wrongAnswerSegments),
    gingerIntervalMs: intClamp(raw.gingerIntervalMs, 1000, 120000, d.gingerIntervalMs),
    gingerDurationMs: intClamp(raw.gingerDurationMs, 500, 30000, d.gingerDurationMs),
    gingerSpeedFactor: clamp(Number(raw.gingerSpeedFactor), 0.1, 1, d.gingerSpeedFactor),
    gingerCooldownMs: intClamp(raw.gingerCooldownMs, 0, 60000, d.gingerCooldownMs),
    scissorsIntervalMs: intClamp(raw.scissorsIntervalMs, 1000, 120000, d.scissorsIntervalMs),
    scissorsSegments: intClamp(raw.scissorsSegments, 0, 10, d.scissorsSegments),
    startDelayMs: intClamp(raw.startDelayMs, 0, 5000, d.startDelayMs),
    hardMode: raw.hardMode === true,
  };
}

/** On Langsom the ginger may never take the snake below three quarters speed. */
export const GINGER_FACTOR_SLOW = 0.75;

/** The ginger speed factor that actually applies to this config. */
export function gingerFactorFor(cfg: GameplayConfig): number {
  if (speedNameOf(cfg.movesPerSecond) !== "slow") return cfg.gingerSpeedFactor;
  return Math.max(GINGER_FACTOR_SLOW, cfg.gingerSpeedFactor);
}

export function speedNameOf(movesPerSecond: number): SpeedName | null {
  for (const name of SPEED_NAMES) {
    if (Math.abs(SPEEDS[name] - movesPerSecond) < 0.001) return name;
  }
  return null;
}

export interface DebugNumberField {
  key: keyof GameplayConfig;
  label: string;
  min: number;
  max: number;
  step: number;
}

/** Numeric fields shown in the debug menu. */
export const DEBUG_NUMBER_FIELDS: DebugNumberField[] = [
  { key: "movesPerSecond", label: "Hastighed (træk/sek.)", min: 1, max: 20, step: 0.5 },
  { key: "answersPerGrowth", label: "Rigtige svar pr. vækst", min: 1, max: 10, step: 1 },
  { key: "segmentsPerGrowth", label: "Led pr. vækst", min: 0, max: 5, step: 1 },
  { key: "startLength", label: "Startlængde", min: 2, max: 10, step: 1 },
  { key: "wrongAnswerSegments", label: "Led ved forkert svar", min: 0, max: 10, step: 1 },
  { key: "gingerIntervalMs", label: "Ingefær-interval (ms)", min: 1000, max: 120000, step: 500 },
  { key: "gingerDurationMs", label: "Ingefær-varighed (ms)", min: 500, max: 30000, step: 500 },
  { key: "gingerSpeedFactor", label: "Ingefær hastighedsfaktor", min: 0.1, max: 1, step: 0.05 },
  { key: "gingerCooldownMs", label: "Ingefær-cooldown (ms)", min: 0, max: 60000, step: 500 },
  { key: "scissorsIntervalMs", label: "Saks-interval (ms)", min: 1000, max: 120000, step: 500 },
  { key: "scissorsSegments", label: "Saks fjerner led", min: 0, max: 10, step: 1 },
  { key: "startDelayMs", label: "Startforsinkelse (ms)", min: 0, max: 5000, step: 100 },
];

import { DEFAULT_CONFIG, GameplayConfig, sanitizeConfig } from "./config";

/** The four changeable movement keys. Arrow keys always work on top of these. */
export interface MoveKeys {
  up: string;
  down: string;
  left: string;
  right: string;
}

export const DEFAULT_KEYS: MoveKeys = { up: "w", down: "s", left: "a", right: "d" };

export interface Settings {
  master: number;
  music: number;
  effects: number;
  reduceMotion: boolean;
  largerText: boolean;
  theme: string;
  skin: string;
  dpad: boolean;
  keys: MoveKeys;
  /** Debug: P freezes the round and P again continues it. */
  debugFreeze: boolean;
}

export interface Palette {
  boardBg: string;
  grid: string;
  snake: string;
  snakeHead: string;
}

export interface Skin {
  id: string;
  name: string;
  snake: string;
  head: string;
  need: number;
}

export interface Theme {
  id: string;
  name: string;
  boardBg: string;
  grid: string;
  need: number;
}

export const SKINS: Skin[] = [
  { id: "klassisk", name: "Klassisk", snake: "#8BD450", head: "#A7E86E", need: 0 },
  { id: "solnedgang", name: "Solnedgang", snake: "#F58A42", head: "#FFB07A", need: 25 },
  { id: "baer", name: "Bær", snake: "#D862A8", head: "#F08BC9", need: 60 },
  { id: "is", name: "Is", snake: "#63C7E8", head: "#8FE0F7", need: 120 },
  { id: "guld", name: "Guld", snake: "#E8C93B", head: "#FFE773", need: 200 },
];

export const THEMES: Theme[] = [
  { id: "lagune", name: "Lagune", boardBg: "#1E4B54", grid: "rgba(255,255,255,0.07)", need: 0 },
  { id: "skov", name: "Skov", boardBg: "#22402A", grid: "rgba(255,255,255,0.07)", need: 40 },
  { id: "tusmoerke", name: "Tusmørke", boardBg: "#3A2450", grid: "rgba(255,255,255,0.08)", need: 80 },
  { id: "orken", name: "Ørken", boardBg: "#4A3B23", grid: "rgba(255,255,255,0.08)", need: 140 },
];

const STORAGE_KEY = "snake-mat:v1";

function isTouchDevice(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export const DEFAULT_SETTINGS: Settings = {
  master: 0.8,
  music: 0.35,
  effects: 0.8,
  reduceMotion: prefersReducedMotion(),
  largerText: false,
  theme: "lagune",
  skin: "klassisk",
  dpad: isTouchDevice(),
  keys: { ...DEFAULT_KEYS },
  debugFreeze: false,
};

export interface SaveData {
  name: string;
  totalPoints: number;
  unlocked: string[];
  highScores: Record<string, number>;
  settings: Settings;
  config: GameplayConfig;
}

function defaultConfig(): GameplayConfig {
  const mobile = typeof window !== "undefined" && window.innerWidth < 700;
  return sanitizeConfig({
    ...DEFAULT_CONFIG,
    boardSize: mobile ? 11 : 17,
  });
}

const defaults: SaveData = {
  name: "",
  totalPoints: 0,
  unlocked: [],
  highScores: {},
  settings: { ...DEFAULT_SETTINGS },
  config: defaultConfig(),
};

/** Restores saved movement keys and keeps them one-letter and unique. */
function sanitizeKeys(raw: unknown): MoveKeys {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pick = (value: unknown, fallback: string): string =>
    typeof value === "string" && /^[a-z0-9]$/i.test(value) ? value.toLowerCase() : fallback;
  const result: MoveKeys = {
    up: pick(source.up, DEFAULT_KEYS.up),
    down: pick(source.down, DEFAULT_KEYS.down),
    left: pick(source.left, DEFAULT_KEYS.left),
    right: pick(source.right, DEFAULT_KEYS.right),
  };
  const order: (keyof MoveKeys)[] = ["up", "down", "left", "right"];
  const seen = new Set<string>();
  for (const dir of order) {
    let key = result[dir];
    if (seen.has(key)) {
      key = order.map((d) => DEFAULT_KEYS[d]).find((k) => !seen.has(k)) ?? key;
      result[dir] = key;
    }
    seen.add(key);
  }
  return result;
}

function load(): SaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredCloneish(defaults);
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const settings = { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) };
    return {
      name: typeof parsed.name === "string" ? parsed.name : "",
      totalPoints: Number.isFinite(parsed.totalPoints) ? Number(parsed.totalPoints) : 0,
      unlocked: Array.isArray(parsed.unlocked) ? parsed.unlocked.filter((x) => typeof x === "string") : [],
      highScores: typeof parsed.highScores === "object" && parsed.highScores ? parsed.highScores : {},
      settings: {
        master: clamp01(settings.master, DEFAULT_SETTINGS.master),
        music: clamp01(settings.music, DEFAULT_SETTINGS.music),
        effects: clamp01(settings.effects, DEFAULT_SETTINGS.effects),
        reduceMotion: !!settings.reduceMotion,
        largerText: !!settings.largerText,
        theme: THEMES.some((t) => t.id === settings.theme) ? settings.theme : DEFAULT_SETTINGS.theme,
        skin: SKINS.some((s) => s.id === settings.skin) ? settings.skin : DEFAULT_SETTINGS.skin,
        dpad: !!settings.dpad,
        keys: sanitizeKeys(settings.keys),
        debugFreeze: !!settings.debugFreeze,
      },
      config: sanitizeConfig(parsed.config),
    };
  } catch {
    return structuredCloneish(defaults);
  }
}

function clamp01(value: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n));
}

function structuredCloneish(data: SaveData): SaveData {
  return JSON.parse(JSON.stringify(data)) as SaveData;
}

export const state: SaveData = load();

// A fresh save starts with an empty list. Fill in the free items right away,
// so "Klassisk" and "Lagune" never show a lock on the first visit.
refreshUnlocks();

export function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage may be unavailable (private mode); the game still works in memory */
  }
}

export function isUnlocked(id: string): boolean {
  // Items that ask for no points are always free.
  const item = [...SKINS, ...THEMES].find((x) => x.id === id);
  if (item && item.need <= 0) return true;
  return state.unlocked.includes(id);
}

/** Cosmetic items unlock at a total-point threshold. */
export function refreshUnlocks(): void {
  const set = new Set(state.unlocked);
  for (const item of [...SKINS, ...THEMES]) {
    if (state.totalPoints >= item.need) set.add(item.id);
  }
  state.unlocked = [...set];
}

export function paletteOf(themeId: string, skinId: string): Palette {
  const theme = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  const skin = SKINS.find((s) => s.id === skinId) ?? SKINS[0];
  return { boardBg: theme.boardBg, grid: theme.grid, snake: skin.snake, snakeHead: skin.head };
}

export function highScoreKey(cfg: GameplayConfig): string {
  return `${cfg.level}|${cfg.boardSize}|${cfg.movesPerSecond}|${cfg.pineapples}`;
}

export function highScoreFor(cfg: GameplayConfig): number {
  return state.highScores[highScoreKey(cfg)] ?? 0;
}

export function recordHighScore(cfg: GameplayConfig, points: number): number {
  const key = highScoreKey(cfg);
  const best = state.highScores[key] ?? 0;
  if (points > best) state.highScores[key] = points;
  return Math.max(best, points);
}

export interface Problem {
  text: string;
  answer: number;
  options: number[];
}

function rnd(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function shuffle<T>(items: T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function fmt(value: number): string {
  return Number.isInteger(value) ? String(value) : String(round2(value)).replace(".", ",");
}

const SUP = ["⁰", "¹", "²", "³", "⁴", "⁵", "⁶"];

interface Core {
  text: string;
  answer: number;
}

/** Every problem is meant to be answerable in the head in a second or two. */
function coreProblem(level: number): Core {
  switch (level) {
    case 0: {
      if (Math.random() < 0.5) {
        const a = rnd(0, 6);
        const b = rnd(0, 10 - a);
        return { text: `${a} + ${b}`, answer: a + b };
      }
      const a = rnd(2, 10);
      const b = rnd(0, a);
      return { text: `${a} − ${b}`, answer: a - b };
    }
    case 1: {
      if (Math.random() < 0.55) {
        const a = rnd(4, 13);
        const b = rnd(2, 20 - a);
        return { text: `${a} + ${b}`, answer: a + b };
      }
      const a = rnd(11, 20);
      const b = rnd(2, a - 1);
      return { text: `${a} − ${b}`, answer: a - b };
    }
    case 2: {
      const kind = rnd(1, 3);
      if (kind === 1) {
        const a = rnd(2, 8) * 10;
        const b = rnd(1, 9) * 10;
        if (a + b <= 100) return { text: `${a} + ${b}`, answer: a + b };
        const big = Math.max(a, b);
        const small = Math.min(a, b);
        return { text: `${big} − ${small}`, answer: big - small };
      }
      if (kind === 2) {
        const a = rnd(11, 89);
        const b = rnd(2, 9);
        return { text: `${a} + ${b}`, answer: a + b };
      }
      const a = pick([2, 5, 10]);
      const b = rnd(2, 9);
      return { text: `${a} · ${b}`, answer: a * b };
    }
    case 3: {
      if (Math.random() < 0.5) {
        const a = rnd(2, 10);
        const b = rnd(2, 10);
        return { text: `${a} · ${b}`, answer: a * b };
      }
      const b = rnd(2, 10);
      const q = rnd(2, 10);
      return { text: `${b * q} ÷ ${b}`, answer: q };
    }
    case 4: {
      const kind = rnd(1, 3);
      if (kind === 1) {
        const b = rnd(2, 9);
        const q = rnd(2, 9);
        const r = rnd(1, b - 1);
        const n = b * q + r;
        return { text: `Hvor mange hele gange går ${b} op i ${n}?`, answer: q };
      }
      if (kind === 2) {
        const a = rnd(11, 12);
        const b = rnd(2, 9);
        return { text: `${a} · ${b}`, answer: a * b };
      }
      const n = rnd(2, 12);
      return Math.random() < 0.5
        ? { text: `Hvad er halvdelen af ${n * 2}?`, answer: n }
        : { text: `Hvad er en fjerdedel af ${n * 4}?`, answer: n };
    }
    case 5: {
      const kind = rnd(1, 3);
      if (kind === 1) {
        const frac = pick([
          { t: "1/2", v: 0.5 },
          { t: "1/4", v: 0.25 },
          { t: "3/4", v: 0.75 },
          { t: "1/10", v: 0.1 },
        ]);
        return { text: `Hvad er ${frac.t} som decimaltal?`, answer: frac.v };
      }
      if (kind === 2) {
        const pair = pick([
          [0.5, 0.5],
          [0.25, 0.25],
          [0.5, 0.25],
          [0.75, 0.25],
        ]);
        return { text: `${fmt(pair[0])} + ${fmt(pair[1])}`, answer: round2(pair[0] + pair[1]) };
      }
      const n = rnd(2, 10);
      return Math.random() < 0.5
        ? { text: `Hvad er 1/2 af ${n * 2}?`, answer: n }
        : { text: `Hvad er 1/4 af ${n * 4}?`, answer: n };
    }
    case 6: {
      const kind = rnd(1, 3);
      if (kind === 1) {
        const a = rnd(1, 9);
        const b = rnd(1, 9);
        return { text: `−${a} + ${b}`, answer: b - a };
      }
      if (kind === 2) {
        const a = rnd(2, 5);
        const b = rnd(2, 6);
        const c = rnd(2, 6);
        return { text: `${a} · (${b} + ${c})`, answer: a * (b + c) };
      }
      const hundreds = Math.random() < 0.4;
      if (hundreds) {
        let n = rnd(11, 99) * 10;
        if (n % 100 === 50) n += 10;
        return { text: `Afrund ${n} til nærmeste hundrede`, answer: Math.round(n / 100) * 100 };
      }
      let n = rnd(11, 99);
      if (n % 10 === 5) n += 1;
      return { text: `Afrund ${n} til nærmeste ti`, answer: Math.round(n / 10) * 10 };
    }
    case 7: {
      const kind = rnd(1, 3);
      if (kind === 1) {
        const pct = pick([10, 25, 50]);
        const base = pick([20, 40, 60, 80, 100]);
        return { text: `${pct} % af ${base}`, answer: (base * pct) / 100 };
      }
      if (kind === 2) {
        const n = rnd(2, 9);
        return { text: `Forholdet 1:2. Hvis den første er ${n}, hvad er den anden?`, answer: n * 2 };
      }
      const n = rnd(2, 5);
      const unit = pick(["timer", "m"]);
      return unit === "timer"
        ? { text: `Hvor mange minutter er ${n} timer?`, answer: n * 60 }
        : { text: `Hvor mange cm er ${n} m?`, answer: n * 100 };
    }
    case 8: {
      const kind = rnd(1, 3);
      if (kind === 1) {
        const a = rnd(2, 9);
        const b = rnd(2, 9);
        return { text: `x + ${a} = ${a + b}. Hvad er x?`, answer: b };
      }
      if (kind === 2) {
        const a = rnd(2, 9);
        const b = rnd(2, 9);
        return { text: `${a}x = ${a * b}. Hvad er x?`, answer: b };
      }
      const a = rnd(2, 5);
      const b = rnd(2, 5);
      return { text: `Hvad er ${a}x + ${b}x? (antal x)`, answer: a + b };
    }
    default: {
      const kind = rnd(1, 4);
      if (kind === 1) {
        const base = pick([2, 3, 5]);
        const exp = base === 2 ? rnd(2, 5) : 2;
        return { text: `${base}${SUP[exp]}`, answer: Math.pow(base, exp) };
      }
      if (kind === 2) {
        const n = rnd(3, 9);
        return { text: `√${n * n}`, answer: n };
      }
      if (kind === 3) {
        const a = rnd(2, 4);
        const k = rnd(1, 5);
        const b = rnd(1, 9);
        return { text: `${a}x + ${b} = ${a - 1}x + ${b + k}. Hvad er x?`, answer: k };
      }
      const a = rnd(2, 9);
      const b = rnd(2, 5);
      const c = rnd(2, 5);
      return { text: `${a} + ${b} · ${c}`, answer: a + b * c };
    }
  }
}

/** Plausible mistakes rather than random numbers. */
function makeDistractors(answer: number, level: number, count: number): number[] {
  const decimal = !Number.isInteger(answer);
  const out: number[] = [];
  const add = (value: number) => {
    if (!Number.isFinite(value)) return;
    const v = decimal ? round2(value) : Math.round(value);
    if (v === answer) return;
    if (!decimal && level <= 5 && v < 0) return;
    if (out.includes(v)) return;
    out.push(v);
  };

  const offsets = decimal
    ? [0.1, -0.1, 0.25, -0.25, 0.5, -0.5, 1]
    : [1, -1, 2, -2, 3, -3, 10, -10, 9, -9, 5, -5];
  for (const off of offsets) add(answer + off);

  add(answer * 2);
  if (!decimal) add(Math.round(answer / 2));
  add(answer + 11);
  add(answer - 11);

  let guard = 0;
  while (out.length < count && guard < 60) {
    add(answer + (guard + 1) * 7);
    add(answer - (guard + 1) * 4);
    guard++;
  }

  return shuffle(out).slice(0, count);
}

/** Pure generator: same inputs, valid problem out. */
export function generateProblem(level: number, optionCount = 3): Problem {
  const lv = Math.max(0, Math.min(9, Math.round(level)));
  const { text, answer } = coreProblem(lv);
  const distractors = makeDistractors(answer, lv, Math.max(0, optionCount - 1));
  return { text, answer, options: shuffle([answer, ...distractors]) };
}

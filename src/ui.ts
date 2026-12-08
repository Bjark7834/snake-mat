import {
  BOARD_SIZES,
  DEBUG_NUMBER_FIELDS,
  DEFAULT_CONFIG,
  SPEEDS,
  SPEED_NAMES,
  SpeedName,
  sanitizeConfig,
  speedNameOf,
} from "./config";
import { AudioEngine } from "./audio";
import { VERSION_LABEL } from "./version";
import { HudState, SnakeGame } from "./game";
import {
  DEFAULT_KEYS,
  SKINS,
  THEMES,
  highScoreFor,
  isUnlocked,
  paletteOf,
  recordHighScore,
  refreshUnlocks,
  save,
  state,
} from "./state";
import type { MoveKeys } from "./state";

const el = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

const SPEED_LABELS: Record<SpeedName, string> = {
  slow: "Langsom",
  medium: "Mellem",
  fast: "Hurtig",
};

const SCREENS = ["start", "tutorial", "customize", "settings", "debug", "game"] as const;
type ScreenName = (typeof SCREENS)[number];

const TUTORIAL_PAGES: string[] = [
  "Styr slangen med piletasterne, WASD eller ved at swipe på banen.",
  "Regnestykket står øverst. Find den ananas, hvor tallet er svaret.",
  "Fem rigtige svar gør slangen en længere.",
  "Pas på væggene og din egen hale. Ingefær gør dig langsommere, saks gør dig kortere.",
];

function speedLabel(movesPerSecond: number): string {
  const name = speedNameOf(movesPerSecond);
  return name ? SPEED_LABELS[name] : `${movesPerSecond} træk/s`;
}

export class UI {
  private audio = new AudioEngine();
  private game: SnakeGame | null = null;
  private screen: ScreenName = "start";
  private tutorialIndex = 0;
  private tutorialRaf = 0;
  private tutorialStart = 0;
  private logoPresses = 0;
  private logoLastPress = 0;
  /** Five presses on the logo's "a" turn the Indstillinger button into Debug until you leave it. */
  private debugArmed = false;
  private capturing: keyof MoveKeys | null = null;
  private swipeStart: { x: number; y: number } | null = null;
  private lastQuestion = "";

  mount(): void {
    this.audio.setVolumes({
      master: state.settings.master,
      music: state.settings.music,
      effects: state.settings.effects,
    });
    this.applySettings();
    this.bind();
    this.renderLevelPicker();
    this.renderStart();
    el("app-version").textContent = VERSION_LABEL;
    el<HTMLInputElement>("player-name").value = state.name;
    this.show("start");
  }

  // ---------- screens ----------

  private show(name: ScreenName): void {
    for (const id of SCREENS) {
      el(`screen-${id}`).hidden = id !== name;
    }
    this.screen = name;
    if (name !== "tutorial") this.stopTutorialLoop();
    if (name === "start") this.renderStart();
    if (name === "game") {
      const dpad = el("dpad");
      dpad.hidden = !state.settings.dpad;
    }
  }

  private applySettings(): void {
    document.body.classList.toggle("larger-text", state.settings.largerText);
    document.body.classList.toggle("reduce-motion", state.settings.reduceMotion);
  }

  private renderStart(): void {
    const cfg = state.config;
    el("start-summary").textContent = `Niveau ${cfg.level} · ${cfg.boardSize} × ${cfg.boardSize} · ${speedLabel(
      cfg.movesPerSecond,
    )} · ${cfg.pineapples} ananas`;
    const best = highScoreFor(cfg);
    el("start-best").textContent =
      best > 0 ? `Rekord på dette niveau: ${best} point${state.name ? ` (${state.name})` : ""}` : "";

    const hard = el<HTMLButtonElement>("btn-hard");
    hard.setAttribute("aria-pressed", String(cfg.hardMode));
    hard.textContent = cfg.hardMode ? "Hård tilstand: Til" : "Hård tilstand: Fra";

    const settings = el("btn-settings");
    settings.textContent = this.debugArmed ? "Debug" : "Indstillinger";
    settings.classList.toggle("btn-debug", this.debugArmed);
    for (const button of Array.from(el("level-picker").querySelectorAll<HTMLButtonElement>(".chip"))) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.level) === cfg.level));
    }
  }

  /**
   * The question card keeps a fixed height, so a long sum can never push the
   * board around; the text shrinks to fit inside the card instead.
   */
  private setQuestion(text: string): void {
    this.lastQuestion = text;
    const card = el("question");
    card.textContent = text;
    const host = card.parentElement;
    if (!host) return;
    let size = 40;
    host.style.setProperty("--question-size", `${size}px`);
    let guard = 0;
    while (
      guard++ < 40 &&
      size > 15 &&
      (card.scrollHeight > host.clientHeight || card.scrollWidth > card.clientWidth + 1)
    ) {
      size -= 1;
      host.style.setProperty("--question-size", `${size}px`);
    }
  }

  private renderLevelPicker(): void {
    const host = el("level-picker");
    host.innerHTML = "";
    for (let level = 0; level <= 9; level++) {
      const button = document.createElement("button");
      button.className = "chip";
      button.textContent = String(level);
      button.dataset.level = String(level);
      button.setAttribute("aria-pressed", String(state.config.level === level));
      button.addEventListener("click", () => {
        this.audio.play("click");
        state.config = sanitizeConfig({ ...state.config, level });
        save();
        this.renderStart();
      });
      host.append(button);
    }
  }

  // ---------- round flow ----------

  /** Tilpas opens before every round so skin and board can be picked each time. */
  private openSetup(): void {
    el("overlay-pause").hidden = true;
    el("overlay-end").hidden = true;
    this.audio.stopMusic();
    this.game?.destroy();
    this.game = null;
    this.renderCustomize();
    this.show("customize");
  }

  private startRound(): void {
    el("overlay-pause").hidden = true;
    el("overlay-end").hidden = true;
    this.show("game");

    this.game?.destroy();
    const cfg = sanitizeConfig(state.config);
    const hud = (h: HudState): void => this.updateHud(h);
    this.game = new SnakeGame({
      canvas: el<HTMLCanvasElement>("board"),
      cfg,
      palette: paletteOf(state.settings.theme, state.settings.skin),
      reduceMotion: state.settings.reduceMotion,
      hooks: {
        onHud: hud,
        onProblem: (text) => this.setQuestion(text),
        onSfx: (name) => this.audio.play(name),
        onEnd: (finalHud) => this.onRoundEnd(finalHud),
      },
    });
    this.game.startRound();

    el("hud-level").textContent = String(cfg.level);
    el("streak-count").textContent = `0/${cfg.answersPerGrowth}`;
    el("streak-fill").style.width = "0%";
    el("hud-ginger").hidden = true;
    el("ginger-fill").style.width = "0%";
    this.audio.startMusic();
  }

  private updateHud(h: HudState): void {
    el("hud-points").textContent = String(h.points);
    el("hud-length").textContent = String(h.length);
    el("hud-level").textContent = String(h.level);
    el("streak-count").textContent = `${h.streak}/${h.streakGoal}`;
    const pct = h.streakGoal > 0 ? (h.streak / h.streakGoal) * 100 : 0;
    const fill = el("streak-fill");
    fill.style.width = `${Math.min(100, pct)}%`;
    fill.parentElement?.classList.toggle("full", h.streak >= h.streakGoal);

    const ginger = el("hud-ginger");
    if (h.gingerMs > 0) {
      ginger.hidden = false;
      const left = h.gingerDurationMs > 0 ? h.gingerMs / h.gingerDurationMs : 0;
      el("ginger-fill").style.width = `${Math.max(0, Math.min(100, left * 100))}%`;
    } else {
      ginger.hidden = true;
      el("ginger-fill").style.width = "0%";
    }
  }

  private onRoundEnd(hud: HudState): void {
    this.audio.stopMusic();
    this.audio.play("over");

    state.totalPoints += hud.points;
    refreshUnlocks();
    const best = recordHighScore(this.game?.config ?? state.config, hud.points);
    save();

    el("end-title").textContent = "Spillet er slut";
    const cfg = this.game?.config ?? state.config;
    el("end-summary").textContent = `Niveau ${cfg.level} · ${cfg.boardSize} × ${cfg.boardSize} · ${speedLabel(
      cfg.movesPerSecond,
    )} · ${cfg.pineapples} ananas`;
    el("end-stats").innerHTML = `
      <div><strong>${hud.points}</strong>point</div>
      <div><strong>${hud.correct}</strong>rigtige svar</div>
      <div><strong>${hud.length}</strong>længde</div>
      <div><strong>${best}</strong>rekord</div>
    `;
    el("overlay-end").hidden = false;
    this.game?.destroy();
    this.game = null;
  }

  private pauseRound(): void {
    if (!this.game) return;
    this.game.pause();
    this.audio.stopMusic();
    this.renderGeneralSettings(el("pause-settings"));
    el("overlay-pause").hidden = false;
  }

  private resumeRound(): void {
    el("overlay-pause").hidden = true;
    if (!this.game) return;
    this.game.resume();
    this.audio.startMusic();
  }

  private toMenu(): void {
    el("overlay-pause").hidden = true;
    el("overlay-end").hidden = true;
    this.audio.stopMusic();
    this.game?.destroy();
    this.game = null;
    this.show("start");
  }

  // ---------- settings ----------

  private renderSettingsScreen(): void {
    this.renderGameplaySettings(el("settings-gameplay"));
    this.renderKeySettings(el("settings-keys"));
    this.renderGeneralSettings(el("settings-general"));
  }

  private group(title: string, hint?: string): HTMLDivElement {
    const group = document.createElement("div");
    group.className = "settings-group";
    const heading = document.createElement("h3");
    heading.textContent = title;
    group.append(heading);
    if (hint) {
      const p = document.createElement("p");
      p.className = "hint";
      p.textContent = hint;
      group.append(p);
    }
    return group;
  }

  private chipRow(items: { label: string; pressed: boolean; onPick: () => void; disabled?: boolean; color?: string }[]): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "chip-row";
    for (const item of items) {
      const button = document.createElement("button");
      button.className = "chip";
      button.setAttribute("aria-pressed", String(item.pressed));
      if (item.disabled) button.disabled = true;
      if (item.color) {
        const dot = document.createElement("span");
        dot.className = "swatch";
        dot.style.background = item.color;
        button.append(dot);
      }
      button.append(document.createTextNode(item.label));
      button.addEventListener("click", () => {
        if (item.disabled) return;
        this.audio.play("click");
        item.onPick();
      });
      row.append(button);
    }
    return row;
  }

  private renderGameplaySettings(host: HTMLElement): void {
    host.innerHTML = "";
    const group = this.group("Spil", "Bane, hastighed og antal ananas kan kun ændres uden for en runde.");

    const sizeLabel = document.createElement("div");
    sizeLabel.className = "section-label";
    sizeLabel.textContent = "Banestørrelse";
    group.append(
      sizeLabel,
      this.chipRow(
        BOARD_SIZES.map((size) => ({
          label: `${size} × ${size}`,
          pressed: state.config.boardSize === size,
          onPick: () => {
            state.config = sanitizeConfig({ ...state.config, boardSize: size });
            save();
            this.renderSettingsScreen();
            this.renderStart();
          },
        })),
      ),
    );

    const speedHeading = document.createElement("div");
    speedHeading.className = "section-label";
    speedHeading.textContent = "Hastighed";
    group.append(
      speedHeading,
      this.chipRow(
        SPEED_NAMES.map((name) => ({
          label: SPEED_LABELS[name],
          pressed: Math.abs(state.config.movesPerSecond - SPEEDS[name]) < 0.001,
          onPick: () => {
            state.config = sanitizeConfig({ ...state.config, movesPerSecond: SPEEDS[name] });
            save();
            this.renderSettingsScreen();
            this.renderStart();
          },
        })),
      ),
    );

    const pineHeading = document.createElement("div");
    pineHeading.className = "section-label";
    pineHeading.textContent = "Ananas på banen";
    group.append(
      pineHeading,
      this.chipRow(
        ([3, 5] as const).map((count) => ({
          label: `${count} ananas`,
          pressed: state.config.pineapples === count,
          onPick: () => {
            state.config = sanitizeConfig({ ...state.config, pineapples: count });
            save();
            this.renderSettingsScreen();
            this.renderStart();
          },
        })),
      ),
    );

    host.append(group);
  }

  private renderGeneralSettings(host: HTMLElement): void {
    host.innerHTML = "";
    const group = this.group("Lyd og visning", "Kan ændres midt i en runde.");

    const sliders: { key: "master" | "music" | "effects"; label: string }[] = [
      { key: "master", label: "Lydstyrke" },
      { key: "music", label: "Musik" },
      { key: "effects", label: "Effekter" },
    ];
    for (const slider of sliders) {
      const row = document.createElement("label");
      row.className = "range-row";
      const name = document.createElement("span");
      name.textContent = slider.label;
      const value = document.createElement("span");
      value.textContent = `${Math.round(state.settings[slider.key] * 100)} %`;
      const input = document.createElement("input");
      input.type = "range";
      input.min = "0";
      input.max = "100";
      input.step = "5";
      input.value = String(Math.round(state.settings[slider.key] * 100));
      input.addEventListener("input", () => {
        state.settings[slider.key] = Number(input.value) / 100;
        value.textContent = `${input.value} %`;
        this.audio.setVolumes({
          master: state.settings.master,
          music: state.settings.music,
          effects: state.settings.effects,
        });
        save();
      });
      input.addEventListener("change", () => this.audio.play("click"));
      row.append(name, value, input);
      group.append(row);
    }

    const toggles: { key: "reduceMotion" | "largerText" | "dpad"; label: string }[] = [
      { key: "reduceMotion", label: "Reducer bevægelse" },
      { key: "largerText", label: "Større tekst" },
      { key: "dpad", label: "Retningsknapper på skærmen" },
    ];
    for (const toggle of toggles) {
      const row = document.createElement("label");
      row.className = "toggle-row";
      const text = document.createElement("span");
      text.textContent = toggle.label;
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = state.settings[toggle.key];
      input.addEventListener("change", () => {
        state.settings[toggle.key] = input.checked;
        this.applySettings();
        save();
        if (this.screen === "game") el("dpad").hidden = !state.settings.dpad;
      });
      row.append(text, input);
      group.append(row);
    }

    host.append(group);
  }

  /** Four changetable movement keys. The arrow keys always work as well. */
  private renderKeySettings(host: HTMLElement): void {
    host.innerHTML = "";
    const group = this.group(
      "Styring",
      "Piletasterne virker altid. Her kan du vælge de fire ekstra taster.",
    );
    const grid = document.createElement("div");
    grid.className = "key-grid";
    const labels: Record<keyof MoveKeys, string> = {
      up: "Op",
      down: "Ned",
      left: "Venstre",
      right: "Højre",
    };
    const order: (keyof MoveKeys)[] = ["up", "down", "left", "right"];
    for (const dir of order) {
      const button = document.createElement("button");
      button.className = "btn key-btn";
      button.setAttribute("aria-pressed", String(this.capturing === dir));
      button.textContent =
        this.capturing === dir
          ? "Tryk på en tast…"
          : `${labels[dir]}: ${state.settings.keys[dir].toUpperCase()}`;
      button.addEventListener("click", () => {
        this.audio.play("click");
        this.capturing = dir;
        this.renderSettingsScreen();
      });
      grid.append(button);
    }
    const reset = document.createElement("button");
    reset.className = "btn";
    reset.textContent = "Nulstil taster (WASD)";
    reset.addEventListener("click", () => {
      this.audio.play("click");
      state.settings.keys = { ...DEFAULT_KEYS };
      save();
      this.renderSettingsScreen();
    });
    group.append(grid, reset);
    host.append(group);
  }

  // ---------- debug ----------

  private renderDebug(): void {
    const host = el("debug-fields");
    host.innerHTML = "";

    host.append(this.debugSelect("Banestørrelse", "boardSize", BOARD_SIZES.map((s) => ({ value: s, label: `${s} × ${s}` }))));
    host.append(
      this.debugSelect("Ananas på banen", "pineapples", [
        { value: 3, label: "3" },
        { value: 5, label: "5" },
      ]),
    );
    host.append(
      this.debugSelect(
        "Niveau",
        "level",
        Array.from({ length: 10 }, (_, i) => ({ value: i, label: String(i) })),
      ),
    );

    for (const field of DEBUG_NUMBER_FIELDS) {
      const row = document.createElement("label");
      row.className = "debug-field";
      const name = document.createElement("span");
      name.textContent = field.label;
      const input = document.createElement("input");
      input.type = "number";
      input.min = String(field.min);
      input.max = String(field.max);
      input.step = String(field.step);
      input.value = String(state.config[field.key]);
      input.addEventListener("change", () => {
        state.config = sanitizeConfig({
          ...state.config,
          [field.key]: Number(input.value),
        });
        input.value = String(state.config[field.key]);
        save();
        this.renderStart();
      });
      row.append(name, input);
      host.append(row);
    }
  }

  private debugSelect(
    label: string,
    key: "boardSize" | "pineapples" | "level",
    options: { value: number; label: string }[],
  ): HTMLLabelElement {
    const row = document.createElement("label");
    row.className = "debug-field";
    const name = document.createElement("span");
    name.textContent = label;
    const select = document.createElement("select");
    for (const option of options) {
      const node = document.createElement("option");
      node.value = String(option.value);
      node.textContent = option.label;
      select.append(node);
    }
    select.value = String(state.config[key]);
    select.addEventListener("change", () => {
      state.config = sanitizeConfig({ ...state.config, [key]: Number(select.value) });
      save();
      this.renderStart();
    });
    row.append(name, select);
    return row;
  }

  // ---------- tutorial ----------

  private openTutorial(): void {
    this.tutorialIndex = 0;
    this.show("tutorial");
    this.renderTutorial();
    this.tutorialStart = performance.now();
    this.tutorialRaf = requestAnimationFrame(this.tutorialLoop);
  }

  private stopTutorialLoop(): void {
    cancelAnimationFrame(this.tutorialRaf);
  }

  private renderTutorial(): void {
    el("tutorial-text").textContent = TUTORIAL_PAGES[this.tutorialIndex];
    const dots = el("tutorial-dots");
    dots.innerHTML = "";
    TUTORIAL_PAGES.forEach((_, index) => {
      const dot = document.createElement("span");
      if (index === this.tutorialIndex) dot.className = "on";
      dots.append(dot);
    });
    el<HTMLButtonElement>("tutorial-prev").disabled = this.tutorialIndex === 0;
    el("tutorial-next").textContent =
      this.tutorialIndex === TUTORIAL_PAGES.length - 1 ? "Spil nu" : "Næste";
  }

  private tutorialLoop = (time: number): void => {
    if (this.screen !== "tutorial") return;
    this.drawTutorial((time - this.tutorialStart) / 1000);
    this.tutorialRaf = requestAnimationFrame(this.tutorialLoop);
  };

  private drawTutorial(t: number): void {
    const canvas = el<HTMLCanvasElement>("tutorial-canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const palette = paletteOf(state.settings.theme, state.settings.skin);
    const cells = 10;
    const cell = w / cells;

    ctx.fillStyle = palette.boardBg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1;
    for (let i = 1; i < cells; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cell, 0);
      ctx.lineTo(i * cell, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * cell);
      ctx.lineTo(w, i * cell);
      ctx.stroke();
    }

    if (this.tutorialIndex === 0) {
      this.drawTutorialCircuit(cell, t);
      return;
    }

    const bob = Math.sin(t * 2.4) * cell * 0.08;

    if (this.tutorialIndex === 1 || this.tutorialIndex === 2) {
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(cell * 1.4, cell * 0.4, cell * 4.2, cell * 1.6);
      ctx.fillStyle = "#fff";
      ctx.font = `700 ${Math.round(cell * 1.2)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("3 + 4", cell * 3.5, cell * 1.25);
    }

    const pineapples = [
      { x: 6, y: 2, value: "7", right: true },
      { x: 2, y: 4, value: "5", right: false },
      { x: 7, y: 5, value: "8", right: false },
    ];
    for (const pineapple of pineapples) {
      const px = pineapple.x * cell;
      const py = pineapple.y * cell;
      const isTarget = this.tutorialIndex >= 1 && pineapple.right;
      const lift = isTarget && this.tutorialIndex === 2 ? -Math.abs(bob) : 0;
      ctx.fillStyle = isTarget ? "#FFD862" : "#F5C542";
      ctx.beginPath();
      ctx.roundRect?.(px + cell * 0.12, py + cell * 0.2 + lift, cell * 0.76, cell * 0.66, cell * 0.2);
      ctx.fill();
      ctx.fillStyle = "#2A2000";
      ctx.font = `700 ${Math.round(cell * 0.4)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pineapple.value, px + cell * 0.5, py + cell * 0.54 + lift);
      if (isTarget) {
        ctx.strokeStyle = "#8BD450";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(px + cell * 0.5, py + cell * 0.5 + lift, cell * 0.56, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    const snakeY = 3;
    const offset = 3;
    ctx.fillStyle = palette.snake;
    for (let i = 0; i < 4; i++) {
      const x = ((offset - i + cells * 2) % cells) * cell;
      ctx.beginPath();
      ctx.roundRect?.(x + cell * 0.1, snakeY * cell + cell * 0.1, cell * 0.8, cell * 0.8, cell * 0.25);
      ctx.fill();
    }
    ctx.fillStyle = palette.snakeHead;
    ctx.beginPath();
    ctx.arc(((offset + 0.5) % cells) * cell + cell * 0.1, snakeY * cell + cell * 0.5, cell * 0.3, 0, Math.PI * 2);
    ctx.fill();

    if (this.tutorialIndex === 3) {
      const alpha = 0.28 + Math.abs(Math.sin(t * 2)) * 0.4;
      ctx.strokeStyle = `rgba(242, 112, 92, ${alpha})`;
      ctx.lineWidth = 10;
      ctx.strokeRect(0, 0, w, h);
    }
  }

  /**
   * Page one: the snake drives around a ring, and the arrow is rotated to the
   * heading it currently faces, so the picture explains steering by itself.
   */
  private drawTutorialCircuit(cell: number, t: number): void {
    const canvas = el<HTMLCanvasElement>("tutorial-canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const palette = paletteOf(state.settings.theme, state.settings.skin);

    const ring: { x: number; y: number }[] = [];
    for (let x = 2; x <= 7; x++) ring.push({ x, y: 2 });
    for (let y = 3; y <= 7; y++) ring.push({ x: 7, y });
    for (let x = 6; x >= 2; x--) ring.push({ x, y: 7 });
    for (let y = 6; y >= 3; y--) ring.push({ x: 2, y });

    const count = ring.length;
    // The first frame's timestamp can sit a hair before tutorialStart, so the
    // index is normalised instead of trusting a possibly negative modulo.
    const head = ((Math.floor(t * 3) % count) + count) % count;

    for (let i = 4; i >= 0; i--) {
      const part = ring[(head - i + count * 2) % count];
      ctx.fillStyle = i === 0 ? palette.snakeHead : palette.snake;
      ctx.beginPath();
      ctx.roundRect?.(
        part.x * cell + cell * 0.1,
        part.y * cell + cell * 0.1,
        cell * 0.8,
        cell * 0.8,
        cell * 0.25,
      );
      ctx.fill();
    }

    const headCell = ring[head];
    const previous = ring[(head - 1 + count) % count];
    const dx = Math.sign(headCell.x - previous.x);
    const dy = Math.sign(headCell.y - previous.y);
    const cx = headCell.x * cell + cell / 2;
    const cy = headCell.y * cell + cell / 2;

    // Eyes look the way the snake travels.
    ctx.fillStyle = "#0d2013";
    const ox = dy !== 0 ? cell * 0.16 : 0;
    const oy = dx !== 0 ? cell * 0.16 : 0;
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(
        cx + dx * cell * 0.14 + ox * sign,
        cy + dy * cell * 0.14 + oy * sign,
        Math.max(1, cell * 0.075),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    // Arrow in front of the nose, turned to the current heading.
    ctx.save();
    ctx.translate(cx + dx * cell * 0.68, cy + dy * cell * 0.68);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.fillStyle = "rgba(139, 212, 80, 0.95)";
    ctx.beginPath();
    ctx.moveTo(cell * 0.42, 0);
    ctx.lineTo(-cell * 0.12, cell * 0.32);
    ctx.lineTo(-cell * 0.12, -cell * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ---------- customize ----------

  /** Tilpas: a picture of the snake and a picture of the board, stepped with arrows. */
  private renderCustomize(): void {
    const skins = SKINS.filter((skin) => isUnlocked(skin.id));
    const themes = THEMES.filter((theme) => isUnlocked(theme.id));
    const skin = skins.find((item) => item.id === state.settings.skin) ?? skins[0] ?? SKINS[0];
    const theme = themes.find((item) => item.id === state.settings.theme) ?? themes[0] ?? THEMES[0];
    const skinAt = Math.max(0, skins.indexOf(skin));
    const themeAt = Math.max(0, themes.indexOf(theme));

    el("skin-name").textContent =
      skins.length > 1 ? `${skin.name} · ${skinAt + 1} af ${skins.length}` : skin.name;
    el("theme-name").textContent =
      themes.length > 1 ? `${theme.name} · ${themeAt + 1} af ${themes.length}` : theme.name;

    el<HTMLButtonElement>("skin-prev").disabled = skins.length < 2;
    el<HTMLButtonElement>("skin-next").disabled = skins.length < 2;
    el<HTMLButtonElement>("theme-prev").disabled = themes.length < 2;
    el<HTMLButtonElement>("theme-next").disabled = themes.length < 2;

    this.drawSkinPreview("skin-canvas", theme.boardBg, theme.grid, skin.snake, skin.head, 8);
    this.drawSkinPreview("theme-canvas", theme.boardBg, theme.grid, skin.snake, skin.head, 12);
  }

  private stepSkin(step: number): void {
    const skins = SKINS.filter((skin) => isUnlocked(skin.id));
    if (skins.length < 2) return;
    const index = Math.max(0, skins.findIndex((skin) => skin.id === state.settings.skin));
    state.settings.skin = skins[(index + step + skins.length) % skins.length].id;
    save();
    this.renderCustomize();
  }

  private stepTheme(step: number): void {
    const themes = THEMES.filter((theme) => isUnlocked(theme.id));
    if (themes.length < 2) return;
    const index = Math.max(0, themes.findIndex((theme) => theme.id === state.settings.theme));
    state.settings.theme = themes[(index + step + themes.length) % themes.length].id;
    save();
    this.renderCustomize();
  }

  private drawSkinPreview(
    canvasId: string,
    boardBg: string,
    grid: string,
    snake: string,
    head: string,
    columns: number,
  ): void {
    const canvas = el<HTMLCanvasElement>(canvasId);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cell = w / columns;
    const rows = Math.ceil(h / cell);

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = boardBg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = grid;
    ctx.lineWidth = 2;
    for (let i = 1; i < columns; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cell, 0);
      ctx.lineTo(i * cell, h);
      ctx.stroke();
    }
    for (let i = 1; i < rows; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * cell);
      ctx.lineTo(w, i * cell);
      ctx.stroke();
    }

    const snakeY = Math.max(0, Math.floor(rows / 2) - 1);
    const startX = Math.max(1, Math.round(columns * 0.2));
    for (let i = 5; i >= 0; i--) {
      const x = startX + (5 - i);
      if (x >= columns) break;
      ctx.fillStyle = i === 0 ? head : snake;
      ctx.beginPath();
      ctx.roundRect?.(x * cell + cell * 0.1, snakeY * cell + cell * 0.1, cell * 0.8, cell * 0.8, cell * 0.25);
      ctx.fill();
    }

    const px = columns - 2;
    ctx.fillStyle = "#F5C542";
    ctx.beginPath();
    ctx.roundRect?.(px * cell + cell * 0.12, cell * 0.2 + cell * 0.2, cell * 0.76, cell * 0.66, cell * 0.2);
    ctx.fill();
    ctx.fillStyle = "#2A2000";
    ctx.font = `700 ${Math.round(cell * 0.42)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("7", px * cell + cell * 0.5, cell * 0.53);
  }

  // ---------- events ----------

  private bind(): void {
    el("logo-a").addEventListener("click", () => this.onLogoPress());

    el("player-name").addEventListener("input", (event) => {
      state.name = (event.target as HTMLInputElement).value.slice(0, 14);
      save();
    });

    el("btn-play").addEventListener("click", () => {
      this.audio.play("click");
      this.openSetup();
    });
    el("btn-tutorial").addEventListener("click", () => {
      this.audio.play("click");
      this.openTutorial();
    });
    el("customize-play").addEventListener("click", () => {
      this.audio.play("click");
      this.startRound();
    });
    el("btn-settings").addEventListener("click", () => {
      this.audio.play("click");
      if (this.debugArmed) {
        this.renderDebug();
        this.show("debug");
        return;
      }
      this.renderSettingsScreen();
      this.show("settings");
    });
    el("btn-hard").addEventListener("click", () => {
      this.audio.play("click");
      state.config = sanitizeConfig({ ...state.config, hardMode: !state.config.hardMode });
      save();
      this.renderStart();
    });
    el("settings-back").addEventListener("click", () => {
      this.audio.play("click");
      this.show("start");
    });
    el("customize-back").addEventListener("click", () => {
      this.audio.play("click");
      this.show("start");
    });
    el("skin-prev").addEventListener("click", () => {
      this.audio.play("click");
      this.stepSkin(-1);
    });
    el("skin-next").addEventListener("click", () => {
      this.audio.play("click");
      this.stepSkin(1);
    });
    el("theme-prev").addEventListener("click", () => {
      this.audio.play("click");
      this.stepTheme(-1);
    });
    el("theme-next").addEventListener("click", () => {
      this.audio.play("click");
      this.stepTheme(1);
    });

    el("tutorial-prev").addEventListener("click", () => {
      this.audio.play("click");
      this.tutorialIndex = Math.max(0, this.tutorialIndex - 1);
      this.renderTutorial();
    });
    el("tutorial-next").addEventListener("click", () => {
      this.audio.play("click");
      if (this.tutorialIndex >= TUTORIAL_PAGES.length - 1) {
        this.openSetup();
        return;
      }
      this.tutorialIndex += 1;
      this.renderTutorial();
    });
    el("tutorial-skip").addEventListener("click", () => {
      this.audio.play("click");
      this.show("start");
    });

    el("btn-pause").addEventListener("click", () => this.pauseRound());
    el("pause-resume").addEventListener("click", () => {
      this.audio.play("click");
      this.resumeRound();
    });
    el("pause-restart").addEventListener("click", () => {
      this.audio.play("click");
      this.openSetup();
    });
    el("pause-menu").addEventListener("click", () => {
      this.audio.play("click");
      this.toMenu();
    });
    el("end-again").addEventListener("click", () => {
      this.audio.play("click");
      this.openSetup();
    });
    el("end-menu").addEventListener("click", () => {
      this.audio.play("click");
      this.toMenu();
    });

    el("debug-reset").addEventListener("click", () => {
      state.config = sanitizeConfig(DEFAULT_CONFIG);
      save();
      this.renderDebug();
      this.renderStart();
    });
    el("debug-back").addEventListener("click", () => {
      this.audio.play("click");
      // Leaving Debug disarms it: five new presses on the logo are needed.
      this.debugArmed = false;
      this.show("start");
    });

    const dpad = el("dpad");
    for (const button of Array.from(dpad.querySelectorAll<HTMLButtonElement>("button"))) {
      button.addEventListener("click", () => {
        const dir = button.dataset.dir;
        if (dir === "up") this.game?.turn(0, -1);
        else if (dir === "down") this.game?.turn(0, 1);
        else if (dir === "left") this.game?.turn(-1, 0);
        else if (dir === "right") this.game?.turn(1, 0);
      });
    }

    const board = el<HTMLCanvasElement>("board");
    board.addEventListener("pointerdown", (event) => {
      this.swipeStart = { x: event.clientX, y: event.clientY };
    });
    board.addEventListener("pointerup", (event) => {
      if (!this.swipeStart) return;
      const dx = event.clientX - this.swipeStart.x;
      const dy = event.clientY - this.swipeStart.y;
      this.swipeStart = null;
      if (Math.hypot(dx, dy) < 24) return;
      if (Math.abs(dx) > Math.abs(dy)) this.game?.turn(dx > 0 ? 1 : -1, 0);
      else this.game?.turn(0, dy > 0 ? 1 : -1);
    });
    board.addEventListener("pointercancel", () => {
      this.swipeStart = null;
    });

    document.addEventListener("keydown", (event) => this.onKeyDown(event));
    window.addEventListener("resize", () => {
      if (this.screen === "game" && this.lastQuestion) this.setQuestion(this.lastQuestion);
    });
  }

  private onLogoPress(): void {
    if (this.screen !== "start") return;
    const now = Date.now();
    if (now - this.logoLastPress > 3000) this.logoPresses = 0;
    this.logoLastPress = now;
    this.logoPresses += 1;
    if (this.logoPresses >= 5) {
      this.logoPresses = 0;
      this.debugArmed = true;
      this.renderStart();
    }
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (this.capturing) {
      event.preventDefault();
      const dir = this.capturing;
      this.capturing = null;
      if (event.key !== "Escape" && /^[a-z0-9]$/i.test(event.key)) {
        const next = event.key.toLowerCase();
        const keys = state.settings.keys;
        const other = (Object.keys(keys) as (keyof MoveKeys)[]).find(
          (candidate) => keys[candidate] === next && candidate !== dir,
        );
        if (other) keys[other] = keys[dir];
        keys[dir] = next;
        save();
      }
      this.renderSettingsScreen();
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA")) {
      return;
    }

    const pauseOpen = !el("overlay-pause").hidden;
    const endOpen = !el("overlay-end").hidden;

    if (this.screen === "game") {
      if (event.key === "Escape" || event.key === " ") {
        event.preventDefault();
        if (pauseOpen) this.resumeRound();
        else if (!endOpen) this.pauseRound();
        return;
      }
      if (pauseOpen || endOpen) return;
      const keys = state.settings.keys;
      const map: Record<string, [number, number]> = {
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        [keys.up]: [0, -1],
        [keys.down]: [0, 1],
        [keys.left]: [-1, 0],
        [keys.right]: [1, 0],
      };
      const pressed = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const dir = map[pressed];
      if (dir) {
        event.preventDefault();
        this.game?.turn(dir[0], dir[1]);
      }
      return;
    }

    if (event.key === "Enter" && endOpen) {
      event.preventDefault();
      this.openSetup();
      return;
    }
    if (event.key === "Enter" && this.screen === "start") {
      event.preventDefault();
      this.openSetup();
    }
  }
}

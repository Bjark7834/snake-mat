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
import {
  drawGinger,
  drawPineapple,
  drawScissors,
  drawSnakeBody,
  drawSnakeHead,
  roundRectPath,
} from "./sprites";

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
  "Fem rigtige svar gør slangen længere. forkert svar gør slangen 2 længere eller slutter spillet hvis hård tilstand er på",
  "Pas på væggene og din egen hale. Ingefær gør dig langsommere, saks gør dig kortere.",
];

interface AnswerDemo {
  path: { x: number; y: number }[];
  head: number;
  eaten: boolean;
  filled: number;
}

/** Longest sum the generator can ask, used to pick one text size for all. */
const LONGEST_QUESTION = "Forholdet 1:2. Hvis den første er 9, hvad er den anden?";

function speedLabel(movesPerSecond: number): string {
  const name = speedNameOf(movesPerSecond);
  return name ? SPEED_LABELS[name] : `${movesPerSecond} træk/s`;
}

/** Tilpas name line: locked cosmetics say what they need instead of a position. */
function carouselLabel(item: { id: string; name: string; need: number }, at: number, total: number): string {
  if (!isUnlocked(item.id)) return `${item.name} · låses op ved ${item.need} point`;
  return total > 1 ? `${item.name} · ${at + 1} af ${total}` : item.name;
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
  /** Where each Tilpas carousel is standing; -1 means "follow the saved pick". */
  private carouselIndex = { skin: -1, theme: -1 };
  /** Debug freeze is on (P was pressed and the round stands still). */
  private frozen = false;
  /** Text size for the sum; 0 means "measure it again at the next sum". */
  private questionSize = 0;

  mount(): void {
    this.audio.setVolumes({
      master: state.settings.master,
      music: state.settings.music,
      effects: state.settings.effects,
    });
    this.applySettings();
    this.bind();
    const shell = document.querySelector<HTMLElement>(".game-shell");
    if (shell && typeof ResizeObserver !== "undefined") {
      new ResizeObserver(() => this.fitGame()).observe(shell);
    }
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
    document.body.classList.toggle("in-game", name === "game");
    document.body.classList.toggle("in-start", name === "start");
    if (name === "game") this.fitGame();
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
    this.fitGame();
  }

  /**
   * Gives the board every pixel the rest of the round does not need, so the sum,
   * the board, both bars, the numbers, the arrows and Pause always fit on the
   * screen, whatever the window size.
   */
  private fitGame(): void {
    if (this.screen !== "game") return;
    const shell = document.querySelector<HTMLElement>(".game-shell");
    if (!shell) return;
    const width = shell.clientWidth;
    const height = shell.clientHeight;
    if (width <= 0 || height <= 0) return;

    const style = getComputedStyle(shell);
    let room: number;
    if (style.display === "grid") {
      // Lying on its side: the board takes the width the rail leaves, and the
      // full height, because the rail sits next to it instead of under it.
      const rail = parseFloat(style.getPropertyValue("--rail")) || 232;
      const columnGap = parseFloat(style.columnGap) || 12;
      room = Math.min(width - rail - columnGap, height);
    } else {
      const gap = parseFloat(style.rowGap) || 8;
      const rows = Array.from(shell.children).filter(
        (child): child is HTMLElement => child instanceof HTMLElement && !child.hidden,
      );
      const fixed = rows
        .filter((row) => !row.classList.contains("board-wrap"))
        .reduce((sum, row) => sum + row.offsetHeight, 0);
      const gaps = gap * Math.max(0, rows.length - 1);
      room = Math.min(width, height - fixed - gaps);
    }

    // Two spare pixels keep rounding from ever needing a scrollbar.
    room = Math.max(0, room - 2);
    shell.style.setProperty("--board-size", `${room}px`);
    this.questionSize = 0;
    if (this.lastQuestion) this.setQuestion(this.lastQuestion);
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
   * board around. Every sum shares one text size, picked so the longest sum
   * still fits the card; the size never changes from sum to sum.
   */
  private setQuestion(text: string): void {
    this.lastQuestion = text;
    const card = el("question");
    card.textContent = text;
    const host = card.parentElement;
    if (!host) return;
    if (this.questionSize <= 0) this.fitQuestionText();
    host.style.setProperty("--question-size", `${this.questionSize}px`);
  }

  /** Largest text size at which the longest possible sum still fits the card. */
  private fitQuestionText(): void {
    const card = el("question");
    const host = card.parentElement;
    if (!host) return;
    const keep = card.textContent ?? "";
    card.textContent = LONGEST_QUESTION;
    let size = Math.min(34, Math.max(10, Math.round(host.clientWidth / 8)));
    host.style.setProperty("--question-size", `${size}px`);
    let guard = 0;
    while (
      guard++ < 60 &&
      size > 9 &&
      (card.scrollHeight > host.clientHeight || card.scrollWidth > host.clientWidth + 1)
    ) {
      size -= 1;
      host.style.setProperty("--question-size", `${size}px`);
    }
    this.questionSize = size;
    card.textContent = keep;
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
    this.clearFreeze();
    this.audio.stopMusic();
    this.game?.destroy();
    this.game = null;
    this.carouselIndex = { skin: -1, theme: -1 };
    this.renderCustomize();
    this.show("customize");
  }

  private startRound(): void {
    el("overlay-pause").hidden = true;
    el("overlay-end").hidden = true;
    this.clearFreeze();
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

    el("hud-points").textContent = "0";
    el("streak-count").textContent = `0/${cfg.answersPerGrowth}`;
    el("streak-fill").style.width = "0%";
    el("ginger-fill").style.width = "0%";
    this.audio.startMusic();
  }

  private updateHud(h: HudState): void {
    el("hud-points").textContent = String(h.points);
    el("streak-count").textContent = `${h.streak}/${h.streakGoal}`;
    const pct = h.streakGoal > 0 ? (h.streak / h.streakGoal) * 100 : 0;
    const fill = el("streak-fill");
    fill.style.width = `${Math.min(100, pct)}%`;
    fill.parentElement?.classList.toggle("full", h.streak >= h.streakGoal);

    // The ginger bar is always there; it is empty until a ginger is eaten.
    const left = h.gingerMs > 0 && h.gingerDurationMs > 0 ? h.gingerMs / h.gingerDurationMs : 0;
    el("ginger-fill").style.width = `${Math.max(0, Math.min(100, left * 100))}%`;
  }

  private onRoundEnd(hud: HudState): void {
    this.clearFreeze();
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
      <div><strong>${hud.maxLength}</strong>max længde</div>
      <div><strong>${best}</strong>rekord</div>
      <div><strong>${state.totalPoints}</strong>point i alt</div>
    `;
    el("overlay-end").hidden = false;
    this.game?.destroy();
    this.game = null;
  }

  private pauseRound(): void {
    if (!this.game) return;
    this.clearFreeze();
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
    this.clearFreeze();
    this.audio.stopMusic();
    this.game?.destroy();
    this.game = null;
    this.show("start");
  }

  // ---------- debug freeze ----------

  /** Shows or hides the freeze label and starts or stops the round clock. */
  private setFrozen(next: boolean): void {
    this.frozen = next;
    if (!this.game) return;
    if (next) this.game.freeze();
    else this.game.unfreeze();
  }

  /** Ends a freeze without any label or sound, e.g. when the round is left. */
  private clearFreeze(): void {
    if (!this.frozen) return;
    this.frozen = false;
    this.game?.unfreeze();
  }

  private toggleFreeze(): void {
    if (!this.game) return;
    const next = !this.frozen;
    this.setFrozen(next);
    if (next) this.audio.stopMusic();
    else this.audio.startMusic();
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
        if (this.screen === "game") {
          el("dpad").hidden = !state.settings.dpad;
          this.fitGame();
        }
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

    // Debug-only switch: P freezes the round and P again continues it.
    const freezeRow = document.createElement("label");
    freezeRow.className = "toggle-row";
    const freezeText = document.createElement("span");
    freezeText.textContent = "P fryser spillet";
    const freezeInput = document.createElement("input");
    freezeInput.type = "checkbox";
    freezeInput.checked = state.settings.debugFreeze;
    freezeInput.addEventListener("change", () => {
      state.settings.debugFreeze = freezeInput.checked;
      if (!freezeInput.checked) this.clearFreeze();
      save();
    });
    freezeRow.append(freezeText, freezeInput);
    host.append(freezeRow);

    const hint = document.createElement("p");
    hint.className = "muted";
    hint.textContent = "Med P standser du spillet midt i en runde. P igen fortsætter det.";
    host.append(hint);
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
    this.renderTutorialText();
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

  /**
   * The last page names ginger and scissors, so their sprites sit right after
   * the name, drawn with the same functions as on the board.
   */
  private renderTutorialText(): void {
    const host = el("tutorial-text");
    host.textContent = "";
    if (this.tutorialIndex !== TUTORIAL_PAGES.length - 1) {
      host.textContent = TUTORIAL_PAGES[this.tutorialIndex];
      return;
    }
    host.append(
      "Pas på væggene og din egen hale. ingefær",
      this.inlineSprite("ginger"),
      " gør dig langsommere, saks",
      this.inlineSprite("scissors"),
      " gør dig kortere.",
    );
  }

  private inlineSprite(kind: "ginger" | "scissors"): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = 48;
    canvas.height = 48;
    canvas.className = "sprite-inline";
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    if (ctx) {
      if (kind === "ginger") drawGinger(ctx, 0, 0, 48);
      else drawScissors(ctx, 0, 0, 48);
    }
    return canvas;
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

    const demo = this.tutorialIndex === 2 ? this.answerDemoState(t) : null;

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
      // Once the demo snake has eaten the right answer it stays gone until the
      // loop starts over.
      if (demo?.eaten && pineapple.right) continue;
      const px = pineapple.x * cell;
      const py = pineapple.y * cell;
      // Same pineapple as on the board, so every picture matches the game.
      drawPineapple(ctx, px, py, cell, pineapple.value);
      if (this.tutorialIndex >= 1 && pineapple.right) {
        ctx.strokeStyle = "#8BD450";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(px + cell * 0.5, py + cell * 0.5, cell * 0.56, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (this.tutorialIndex === 0) {
      this.drawTutorialCircuit(cell, t);
      return;
    }
    if (demo) {
      this.drawAnswerDemo(cell, t, demo);
      return;
    }

    const snakeY = 3;
    const offset = 3;
    for (let i = 3; i >= 1; i--) {
      const x = ((offset - i + cells) % cells) * cell;
      drawSnakeBody(ctx, x, snakeY * cell, cell, palette.snake);
    }
    drawSnakeHead(
      ctx,
      offset * cell,
      snakeY * cell,
      cell,
      palette.snakeHead,
      { x: 1, y: 0 },
      t * 1000,
      state.settings.reduceMotion,
    );

    if (this.tutorialIndex === 3) {
      const alpha = 0.28 + Math.abs(Math.sin(t * 2)) * 0.4;
      ctx.strokeStyle = `rgba(242, 112, 92, ${alpha})`;
      ctx.lineWidth = 10;
      ctx.strokeRect(0, 0, w, h);
    }
  }

  /**
   * Page one: the snake drives round the edge of a 3 x 3 square, and the arrow
   * that has always sat above it turns to the heading the snake faces.
   */
  private drawTutorialCircuit(cell: number, t: number): void {
    const canvas = el<HTMLCanvasElement>("tutorial-canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const palette = paletteOf(state.settings.theme, state.settings.skin);

    // Eight cells make the edge of a 3 x 3 square; the middle stays empty.
    const left = 3;
    const top = 3;
    const ring: { x: number; y: number }[] = [];
    for (let x = left; x < left + 3; x++) ring.push({ x, y: top });
    for (let y = top + 1; y < top + 3; y++) ring.push({ x: left + 2, y });
    for (let x = left + 1; x >= left; x--) ring.push({ x, y: top + 2 });
    for (let y = top + 1; y > top; y--) ring.push({ x: left, y });

    const count = ring.length;
    // The first frame's timestamp can sit a hair before tutorialStart, so the
    // index is normalised instead of trusting a possibly negative modulo.
    const head = ((Math.floor(t * 2.2) % count) + count) % count;
    const headCell = ring[head];
    const previous = ring[(head - 1 + count) % count];
    const dir = {
      x: Math.sign(headCell.x - previous.x),
      y: Math.sign(headCell.y - previous.y),
    };

    for (let i = 3; i >= 1; i--) {
      const part = ring[(head - i + count * 2) % count];
      drawSnakeBody(ctx, part.x * cell, part.y * cell, cell, palette.snake);
    }
    drawSnakeHead(
      ctx,
      headCell.x * cell,
      headCell.y * cell,
      cell,
      palette.snakeHead,
      dir,
      t * 1000,
      state.settings.reduceMotion,
    );

    // The arrow keeps its old spot and only turns to the direction of travel.
    ctx.save();
    ctx.translate(canvas.width / 2, cell * 2);
    ctx.rotate(Math.atan2(dir.y, dir.x));
    ctx.fillStyle = "rgba(139, 212, 80, 0.85)";
    ctx.font = `700 ${Math.round(cell * 0.7)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("→", 0, 0);
    ctx.restore();
  }

  /** Third page: the snake walks right, turns up into the 7, eats it and grows. */
  private drawAnswerDemo(cell: number, t: number, demo: AnswerDemo): void {
    const canvas = el<HTMLCanvasElement>("tutorial-canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const palette = paletteOf(state.settings.theme, state.settings.skin);

    const length = demo.eaten ? 5 : 4;
    for (let i = length - 1; i >= 1; i--) {
      const part = demo.path[demo.head - i];
      if (!part) continue;
      drawSnakeBody(ctx, part.x * cell, part.y * cell, cell, palette.snake);
    }
    const headCell = demo.path[demo.head];
    const before = demo.path[Math.max(0, demo.head - 1)];
    drawSnakeHead(
      ctx,
      headCell.x * cell,
      headCell.y * cell,
      cell,
      palette.snakeHead,
      { x: Math.sign(headCell.x - before.x), y: Math.sign(headCell.y - before.y) },
      t * 1000,
      state.settings.reduceMotion,
    );

    this.drawTutorialStreakBar(cell, demo.filled);
  }

  /**
   * The five-answer bar from the game, on the right of the picture: four of five
   * filled while the snake walks, the fifth filling when it eats the 7.
   */
  private drawTutorialStreakBar(cell: number, filled: number): void {
    const canvas = el<HTMLCanvasElement>("tutorial-canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const x = cell * 6.2;
    const y = cell * 0.6;
    const w = cell * 3.2;
    const h = cell * 0.3;

    ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.fill();

    const part = (w * filled) / 5;
    if (part > 0) {
      ctx.fillStyle = "#8BD450";
      roundRectPath(ctx, x, y, Math.max(h, part), h, h / 2);
      ctx.fill();
    }

    ctx.fillStyle = "#F2F6FA";
    ctx.font = `700 ${Math.round(cell * 0.34)}px system-ui, sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(`${filled}/5`, x, y + h + cell * 0.12);
  }

  /** Walk, turn up, eat, hold, repeat: the timing behind the third page. */
  private answerDemoState(t: number): AnswerDemo {
    const path = [
      { x: 1, y: 5 },
      { x: 2, y: 5 },
      { x: 3, y: 5 },
      { x: 4, y: 5 },
      { x: 5, y: 5 },
      { x: 6, y: 5 },
      { x: 6, y: 4 },
      { x: 6, y: 3 },
      { x: 6, y: 2 },
    ];
    const startHead = 3;
    const leadMs = 700;
    const stepMs = 320;
    const holdMs = 1700;
    const moves = path.length - 1 - startHead;
    const cycle = leadMs + moves * stepMs + holdMs;
    const phase = (t * 1000) % cycle;
    const taken = Math.max(0, Math.min(moves, Math.floor((phase - leadMs) / stepMs)));
    const eaten = taken >= moves;
    return { path, head: startHead + taken, eaten, filled: eaten ? 5 : 4 };
  }

  // ---------- customize ----------

  /** Tilpas: the chosen item sits in front, its neighbours peek out behind it. */
  private renderCustomize(): void {
    const skinAt = this.carouselSlot("skin");
    const themeAt = this.carouselSlot("theme");
    const skin = SKINS[skinAt];
    const theme = THEMES[themeAt];

    el("skin-name").textContent = carouselLabel(skin, skinAt, SKINS.length);
    el("theme-name").textContent = carouselLabel(theme, themeAt, THEMES.length);

    el("customize-points").innerHTML = `Point i alt: <strong>${state.totalPoints}</strong>`;

    el<HTMLButtonElement>("skin-prev").disabled = SKINS.length < 2;
    el<HTMLButtonElement>("skin-next").disabled = SKINS.length < 2;
    el<HTMLButtonElement>("theme-prev").disabled = THEMES.length < 2;
    el<HTMLButtonElement>("theme-next").disabled = THEMES.length < 2;

    this.drawCarousel(
      "skin-canvas",
      SKINS.length,
      skinAt,
      (i) => ({
        boardBg: theme.boardBg,
        grid: theme.grid,
        snake: SKINS[i].snake,
        head: SKINS[i].head,
      }),
      (i) => !isUnlocked(SKINS[i].id),
    );
    this.drawCarousel(
      "theme-canvas",
      THEMES.length,
      themeAt,
      (i) => ({
        boardBg: THEMES[i].boardBg,
        grid: THEMES[i].grid,
        snake: skin.snake,
        head: skin.head,
      }),
      (i) => !isUnlocked(THEMES[i].id),
    );
  }

  /** Where a carousel stands: the last item stepped to, else the saved pick. */
  private carouselSlot(kind: "skin" | "theme"): number {
    const list = kind === "skin" ? SKINS : THEMES;
    const stored = this.carouselIndex[kind];
    if (stored >= 0) return Math.min(stored, list.length - 1);
    const saved = kind === "skin" ? state.settings.skin : state.settings.theme;
    const at = list.findIndex((item) => item.id === saved);
    return at < 0 ? 0 : at;
  }

  private stepSkin(step: number): void {
    this.carouselIndex.skin = (this.carouselSlot("skin") + step + SKINS.length) % SKINS.length;
    const skin = SKINS[this.carouselIndex.skin];
    // A locked skin can be looked at, but only an unlocked one is applied.
    if (isUnlocked(skin.id)) {
      state.settings.skin = skin.id;
      save();
    }
    this.renderCustomize();
  }

  private stepTheme(step: number): void {
    this.carouselIndex.theme = (this.carouselSlot("theme") + step + THEMES.length) % THEMES.length;
    const theme = THEMES[this.carouselIndex.theme];
    if (isUnlocked(theme.id)) {
      state.settings.theme = theme.id;
      save();
    }
    this.renderCustomize();
  }

  /** Front card plus its neighbours at the sides, all drawn on one canvas. */
  private drawCarousel(
    canvasId: string,
    count: number,
    at: number,
    colors: (index: number) => { boardBg: string; grid: string; snake: string; head: string },
    locked: (index: number) => boolean,
  ): void {
    const canvas = el<HTMLCanvasElement>(canvasId);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cardW = 214;
    const cardH = Math.round(cardW * 0.64);
    const cardY = Math.round((h - cardH) / 2) - 8;

    for (let dist = 2; dist >= 1; dist--) {
      // Two steps to each side only makes sense when there are that many items.
      if (count < dist * 2 + 1) continue;
      for (const side of [-1, 1]) {
        const index = (at + side * dist + count * 2) % count;
        const scale = dist === 1 ? 0.7 : 0.46;
        const spread = dist === 1 ? 132 : 238;
        const cw = cardW * scale;
        const ch = cardH * scale;
        this.drawCarouselCard(
          ctx,
          w / 2 + side * spread - cw / 2,
          cardY + (cardH - ch) / 2,
          cw,
          ch,
          colors(index),
          locked(index),
          dist === 1 ? 0.92 : 0.6,
        );
      }
    }
    this.drawCarouselCard(ctx, (w - cardW) / 2, cardY, cardW, cardH, colors(at), locked(at), 1);
  }

  private drawCarouselCard(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    colors: { boardBg: string; grid: string; snake: string; head: string },
    locked: boolean,
    alpha: number,
  ): void {
    const radius = Math.min(18, w * 0.1);
    ctx.save();
    ctx.globalAlpha = alpha;

    ctx.fillStyle = colors.boardBg;
    roundRectPath(ctx, x, y, w, h, radius);
    ctx.fill();

    ctx.save();
    roundRectPath(ctx, x, y, w, h, radius);
    ctx.clip();

    const cell = w / 8;
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * cell, y);
      ctx.lineTo(x + i * cell, y + h);
      ctx.stroke();
    }
    for (let row = 1; row * cell < h; row++) {
      ctx.beginPath();
      ctx.moveTo(x, y + row * cell);
      ctx.lineTo(x + w, y + row * cell);
      ctx.stroke();
    }

    const rows = Math.max(1, Math.floor(h / cell));
    const snakeRow = Math.floor(rows / 2);
    const headCol = 4;
    for (let i = 3; i >= 1; i--) {
      drawSnakeBody(ctx, x + (headCol - i) * cell, y + snakeRow * cell, cell, colors.snake);
    }
    drawSnakeHead(
      ctx,
      x + headCol * cell,
      y + snakeRow * cell,
      cell,
      colors.head,
      { x: 1, y: 0 },
      0,
      true,
    );
    ctx.restore();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = 2;
    roundRectPath(ctx, x + 1, y + 1, w - 2, h - 2, radius);
    ctx.stroke();

    if (locked) {
      ctx.fillStyle = "rgba(8, 16, 24, 0.6)";
      roundRectPath(ctx, x, y, w, h, radius);
      ctx.fill();
      this.drawLock(ctx, x + w / 2, y + h / 2, Math.min(w, h) * 0.36);
    }
    ctx.restore();
  }

  /** A padlock over a cosmetic that has not been unlocked yet. */
  private drawLock(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
    const bodyW = size * 1.5;
    const bodyH = size * 1.15;
    const bodyY = cy - size * 0.1;
    ctx.strokeStyle = "#F2F6FA";
    ctx.lineWidth = Math.max(2, size * 0.2);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, bodyY, size * 0.48, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = "#F2F6FA";
    roundRectPath(ctx, cx - bodyW / 2, bodyY, bodyW, bodyH, size * 0.26);
    ctx.fill();
    ctx.fillStyle = "#1E4B54";
    ctx.beginPath();
    ctx.arc(cx, bodyY + bodyH * 0.4, size * 0.16, 0, Math.PI * 2);
    ctx.fill();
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
    // Prøv igen starts a new round at once, with the same settings.
    el("end-again").addEventListener("click", () => {
      this.audio.play("click");
      this.startRound();
    });
    el("end-customize").addEventListener("click", () => {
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
      if (this.screen !== "game") return;
      this.questionSize = 0;
      this.fitGame();
      if (this.lastQuestion) this.setQuestion(this.lastQuestion);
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
      if (state.settings.debugFreeze && (event.key === "p" || event.key === "P") && !pauseOpen && !endOpen) {
        event.preventDefault();
        this.toggleFreeze();
        return;
      }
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
      this.startRound();
      return;
    }
    if (event.key === "Enter" && this.screen === "start") {
      event.preventDefault();
      this.openSetup();
    }
  }
}

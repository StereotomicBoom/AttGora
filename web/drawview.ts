const BOARD_W = 800;
const BOARD_H = 600;
const ERASE = "erase";
const PEN_COLORS: [string, string][] = [
  ["#111111", "Svart"], ["#e0352b", "Röd"], ["#1f6fe0", "Blå"], ["#1f9d48", "Grön"], ["#f08c00", "Orange"], ["#8e44c9", "Lila"],
];
const PEN_SIZES: [number, string][] = [[2, "Tunn"], [5, "Mellan"], [11, "Tjock"]];

let drawOpen = false;

function paintStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  const erase = s.c === ERASE;
  ctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
  ctx.strokeStyle = ctx.fillStyle = erase ? "#000" : s.c;
  ctx.lineWidth = s.w;
  ctx.lineCap = ctx.lineJoin = "round";
  const p = s.p;
  if (p.length <= 2) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], s.w / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  for (let n = 2; n < p.length - 2; n += 2) ctx.quadraticCurveTo(p[n], p[n + 1], (p[n] + p[n + 2]) / 2, (p[n + 1] + p[n + 3]) / 2);
  ctx.lineTo(p[p.length - 2], p[p.length - 1]);
  ctx.stroke();
}

function openDrawingPanel(heading: string, get: () => Stroke[], set: (strokes: Stroke[]) => void, onClosed = () => {}) {
  if (drawOpen) return;
  drawOpen = true;
  let strokes = [...get()];
  const history: Stroke[][] = [];
  let color = PEN_COLORS[0][0];
  let size = PEN_SIZES[1][0];
  let erasing = false;
  let timer = 0;
  let observer: ResizeObserver;
  let onKey: (e: KeyboardEvent) => void;

  const save = () => {
    clearTimeout(timer);
    if (JSON.stringify(strokes) !== JSON.stringify(get())) { set(strokes); render(); }
  };
  const saveSoon = () => { clearTimeout(timer); timer = window.setTimeout(save, 600); };

  openPanel("note-sheet draw-sheet", (sheet, close) => {
    const canvas = el("canvas", "draw-board");
    const ctx = canvas.getContext("2d")!;

    const repaint = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(canvas.width / BOARD_W, 0, 0, canvas.height / BOARD_H, 0, 0);
      for (const s of strokes) paintStroke(ctx, s);
      undo.disabled = !history.length;
      clear.disabled = !strokes.length;
    };
    const fit = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      repaint();
    };
    const change = (next: Stroke[]) => {
      history.push(strokes);
      strokes = next;
      repaint();
      saveSoon();
    };

    const tools = el("div", "draw-tools");
    const swatches: HTMLButtonElement[] = [];
    const sizes: HTMLButtonElement[] = [];
    const eraser = el("button", "draw-tool draw-eraser");
    const paintTools = () => {
      swatches.forEach((b, n) => b.classList.toggle("on", !erasing && PEN_COLORS[n][0] === color));
      sizes.forEach((b, n) => b.classList.toggle("on", PEN_SIZES[n][0] === size));
      eraser.classList.toggle("on", erasing);
    };
    for (const [value, name] of PEN_COLORS) {
      const b = el("button", "draw-tool draw-swatch");
      b.style.setProperty("--swatch", value);
      b.title = name;
      b.setAttribute("aria-label", name);
      b.addEventListener("click", () => { color = value; erasing = false; paintTools(); });
      swatches.push(b);
    }
    for (const [value, name] of PEN_SIZES) {
      const b = el("button", "draw-tool draw-size");
      b.style.setProperty("--d", `${Math.max(4, value * 1.2)}px`);
      b.title = name;
      b.setAttribute("aria-label", name);
      b.addEventListener("click", () => { size = value; paintTools(); });
      sizes.push(b);
    }
    eraser.innerHTML = icons.eraser;
    eraser.title = "Suddgummi";
    eraser.setAttribute("aria-label", "Suddgummi");
    eraser.addEventListener("click", () => { erasing = !erasing; paintTools(); });
    const undo = el("button", "btn icon draw-undo");
    undo.innerHTML = icons.undo;
    undo.title = "Ångra (⌘Z)";
    undo.addEventListener("click", () => {
      if (!history.length) return;
      strokes = history.pop()!;
      repaint();
      saveSoon();
    });
    tools.append(...swatches, el("span", "draw-gap"), ...sizes, el("span", "draw-gap"), eraser, el("span", "spacer"), undo);

    let current: Stroke | null = null;
    let pointer = -1;
    const at = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return [Math.round(((e.clientX - r.left) / r.width) * BOARD_W * 10) / 10, Math.round(((e.clientY - r.top) / r.height) * BOARD_H * 10) / 10];
    };
    canvas.addEventListener("pointerdown", (e) => {
      if (current || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      pointer = e.pointerId;
      current = { c: erasing ? ERASE : color, w: erasing ? size * 3 : size, p: at(e) };
      history.push(strokes);
      strokes = [...strokes, current];
      repaint();
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!current || e.pointerId !== pointer) return;
      const events = e.getCoalescedEvents?.() ?? [e];
      for (const ev of events.length ? events : [e]) {
        const [x, y] = at(ev);
        const p = current.p;
        if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 1.5) continue;
        p.push(x, y);
      }
      repaint();
    });
    const end = (e: PointerEvent) => {
      if (!current || e.pointerId !== pointer) return;
      current = null;
      saveSoon();
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);

    const clear = el("button", "btn", "Rensa");
    clear.addEventListener("click", () => change([]));
    const buttons = panelButtons(["Ta bort", "", () => { strokes = []; close(); }], ["Klar", "default", close]);
    buttons.classList.add("three");
    buttons.prepend(clear);

    onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo.click(); }
    };
    document.addEventListener("keydown", onKey);

    sheet.append(el("div", "sheet-heading", heading), tools, canvas, buttons);
    paintTools();
    observer = new ResizeObserver(fit);
    observer.observe(canvas);
  }, () => {
    save();
    observer?.disconnect();
    document.removeEventListener("keydown", onKey);
    drawOpen = false;
    onClosed();
  });
}

function openDrawing() {
  if (justClosed("drawing")) return;
  const { id, name } = store.currentList;
  openDrawingPanel(name, () => store.lists.find((l) => l.id === id)?.drawing ?? [], (strokes) => store.setListDrawing(id, strokes), () => { panelClosedAt.drawing = Date.now(); });
}

function openTaskDrawing(id: string) {
  const item = store.get(id);
  if (!item) return;
  openDrawingPanel(item.title || "Ritning", () => store.get(id)?.drawing ?? [], (strokes) => store.update(id, { drawing: strokes }));
}

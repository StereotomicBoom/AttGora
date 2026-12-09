let lastDeletedList: { list: TodoList; items: TodoItem[] } | null = null;

function openListMenu() {
  if (justClosed("lists")) return;
  openPanel("list-menu", (sheet, close) => {
    const paint = () => {
      const current = store.currentList;
      const rows = store.lists.map((l) => {
        const b = el("button", "btn list-row" + (l.id === current.id ? " current" : ""), `${l.name} (${store.remainingIn(l.id)})`);
        b.addEventListener("click", () => { if (Date.now() < suppressClickUntil) return; store.selectList(l.id); close(); });
        b.addEventListener("pointerdown", (e) => dragList(e, b, l, sheet, paint));
        return b;
      });
      const add = el("button", "btn", "Ny lista");
      add.addEventListener("click", () => { store.addList(); close(); });
      const rename = el("button", "btn", `Byt namn på ”${current.name}”…`);
      rename.addEventListener("click", () => { close(); renameList(current); });
      const remove = el("button", "btn destructive", `Ta bort ”${current.name}”`);
      remove.disabled = store.lists.length < 2;
      remove.addEventListener("click", () => {
        const r = remove.getBoundingClientRect();
        removeList(current, r.left + r.width / 2, r.top + r.height / 2);
        paint();
      });
      const undo = el("button", "btn", "Ångra");
      undo.disabled = !lastDeletedList;
      undo.addEventListener("click", () => {
        if (!lastDeletedList) return;
        store.restoreList(lastDeletedList.list, lastDeletedList.items);
        lastDeletedList = null;
        paint();
      });
      const split = el("div", "list-split");
      split.append(remove, undo);
      sheet.replaceChildren(...rows, el("div", "list-gap"), add, rename, split);
    };
    paint();
  }, () => { panelClosedAt.lists = Date.now(); });
}

function removeList(list: TodoList, x: number, y: number) {
  if (store.lists.length < 2) return;
  lastDeletedList = { list, items: store.itemsIn(list.id) };
  puff(x, y);
  swoosh();
  store.deleteList(list.id);
}

function dragList(e: PointerEvent, row: HTMLButtonElement, list: TodoList, sheet: HTMLElement, repaint: () => void) {
  if (e.button !== 0) return;
  const startX = e.clientX, startY = e.clientY;
  let ghost: HTMLElement | null = null;
  let outside = false;
  const box = row.getBoundingClientRect();
  const move = (m: PointerEvent) => {
    const dx = m.clientX - startX, dy = m.clientY - startY;
    if (!ghost) {
      if (Math.hypot(dx, dy) < 6) return;
      ghost = row.cloneNode(true) as HTMLElement;
      ghost.classList.add("list-ghost");
      Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px` });
      document.body.append(ghost);
      row.classList.add("dragged");
    }
    ghost.style.transform = `translate(${dx}px, ${dy}px)`;
    const s = sheet.getBoundingClientRect();
    outside = m.clientX < s.left || m.clientX > s.right || m.clientY < s.top || m.clientY > s.bottom;
    ghost.classList.toggle("outside", outside && store.lists.length > 1);
  };
  const up = (u: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    if (!ghost) return;
    suppressClickUntil = Date.now() + 400;
    const g = ghost;
    if (u.type === "pointerup" && outside && store.lists.length > 1) {
      g.classList.add("vanish");
      setTimeout(() => g.remove(), 350);
      removeList(list, u.clientX, u.clientY);
      repaint();
      return;
    }
    g.style.transition = "transform 0.2s ease-out";
    g.style.transform = "";
    setTimeout(() => { g.remove(); row.classList.remove("dragged"); }, 200);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}

function puff(x: number, y: number) {
  const cloud = el("div", "puff");
  cloud.style.left = `${x}px`;
  cloud.style.top = `${y}px`;
  for (let n = 0; n < 7; n++) {
    const ball = el("span");
    const angle = (n / 7) * Math.PI * 2 + Math.random() * 0.6;
    const dist = 26 + Math.random() * 18;
    ball.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    ball.style.setProperty("--dy", `${Math.sin(angle) * dist - 10}px`);
    ball.style.setProperty("--size", `${22 + Math.random() * 16}px`);
    ball.style.animationDelay = `${Math.random() * 60}ms`;
    cloud.append(ball);
  }
  document.body.append(cloud);
  setTimeout(() => cloud.remove(), 800);
}

let swooshAudio: AudioContext | null = null;

function swoosh() {
  try {
    swooshAudio ??= new AudioContext();
    const ctx = swooshAudio;
    if (ctx.state === "suspended") ctx.resume();
    const length = 0.4;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1.2;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    filter.frequency.setValueAtTime(300, t);
    filter.frequency.exponentialRampToValueAtTime(2600, t + 0.18);
    filter.frequency.exponentialRampToValueAtTime(700, t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.6, t + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(t);
    noise.stop(t + length);
  } catch {}
}

function openPanel(cls: string, build: (sheet: HTMLDivElement, close: () => void) => void, onClose = () => {}) {
  const backdrop = el("div", "sheet-backdrop");
  const sheet = el("div", "sheet " + cls);
  backdrop.append(sheet);
  document.body.append(backdrop);
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); close(); } };
  document.addEventListener("keydown", onKey, true);
  backdrop.addEventListener("pointerdown", (e) => { if (e.target === backdrop) close(); });
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    onClose();
    document.removeEventListener("keydown", onKey, true);
    backdrop.remove();
  }
  build(sheet, close);
}

function panelButtons(...buttons: [string, string, () => void][]) {
  const row = el("div", "sheet-buttons");
  for (const [label, cls, onClick] of buttons) {
    const b = el("button", "btn " + cls, label);
    b.addEventListener("click", onClick);
    row.append(b);
  }
  return row;
}

function renameList(list: TodoList) {
  openPanel("", (sheet, close) => {
    const input = el("input", "sheet-field");
    input.value = list.name;
    input.spellcheck = false;
    const save = () => {
      const name = input.value.trim();
      if (name && name !== list.name) store.renameList(list.id, name);
      close();
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } });
    sheet.append(el("div", "sheet-heading", "Byt namn på listan"), input, panelButtons(["Avbryt", "", close], ["Spara", "default", save]));
    requestAnimationFrame(() => { input.focus(); input.select(); });
  });
}

let noteOpen = false;

function openNotePanel(heading: string, get: () => string, set: (text: string) => void, onClosed = () => {}) {
  if (noteOpen) return;
  noteOpen = true;
  let box: HTMLTextAreaElement;
  let timer = 0;
  const save = () => {
    clearTimeout(timer);
    if (box.value !== get()) { set(box.value); render(); }
  };
  openPanel("note-sheet", (sheet, close) => {
    box = el("textarea", "sheet-field note-text");
    box.value = get();
    box.placeholder = "Skriv anteckningar här";
    box.spellcheck = false;
    box.addEventListener("input", () => { clearTimeout(timer); timer = window.setTimeout(save, 600); });
    const clear = el("button", "btn", "Rensa");
    clear.addEventListener("click", () => { box.value = ""; save(); box.focus(); });
    const buttons = panelButtons(["Ta bort", "", () => { box.value = ""; close(); }], ["Klar", "default", close]);
    buttons.classList.add("three");
    buttons.prepend(clear);
    sheet.append(el("div", "sheet-heading", heading), box, buttons);
    requestAnimationFrame(() => box.focus());
  }, () => { save(); noteOpen = false; onClosed(); });
}

const panelClosedAt: Record<string, number> = {};
const justClosed = (kind: string) => Date.now() - (panelClosedAt[kind] ?? 0) < 500;

function openNote() {
  if (justClosed("note")) return;
  const { id, name } = store.currentList;
  openNotePanel(name, () => store.lists.find((l) => l.id === id)?.note ?? "", (text) => store.setListNote(id, text), () => { panelClosedAt.note = Date.now(); });
}

function openTaskNote(id: string) {
  const item = store.get(id);
  if (!item) return;
  openNotePanel(item.title || "Anteckning", () => store.get(id)?.note ?? "", (text) => store.update(id, { note: text }));
}

const store = new Store();
const REPO = "StereotomicBoom/AttGora";

let scale = 1;
let editingId: string | null = null;
let dragging = false;
let suppressClickUntil = 0;
const marked = new Set<string>();
let platform: "mac" | "ios" = "mac";

const icons = {
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><polyline points="5 12.5 10 17.5 19 7" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  star: (filled: boolean) =>
    `<svg viewBox="0 0 24 24"><path d="M12 2.9l2.75 5.82 6.38.78-4.7 4.38 1.2 6.32L12 17.08l-5.63 3.12 1.2-6.32-4.7-4.38 6.38-.78z" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`,
  stopwatch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="13.5" r="7.6"/><path d="M9.6 2.6h4.8M12 2.6v3.3M12 13.5V9.2M18.4 6.6l1.5-1.5"/></svg>',
  chevronUp: '<svg viewBox="0 0 24 24"><polyline points="5 15.5 12 8.5 19 15.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chevronDown: '<svg viewBox="0 0 24 24"><polyline points="5 8.5 12 15.5 19 8.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
  lists: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="5.4" y="5" width="13.1" height="15" transform="rotate(-8 12 5.25)" style="fill: var(--btn)"/><path d="M5.4 5H18.5V17L15.5 20H5.4Z" transform="rotate(3 12 5.25)" style="fill: var(--btn)"/><path d="M18.5 17H15.5V20Z" transform="rotate(3 12 5.25)" fill="currentColor"/><circle cx="12" cy="5.25" r="2.2" fill="currentColor" stroke="none"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 19.5l1-4.2L16.2 4.6a2.1 2.1 0 0 1 3 3L8.5 18.4z"/><path d="M14.4 6.4l3 3"/></svg>',
  brush: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.2 3.8c-1.9.9-6.6 5.3-8.5 7.7l1.8 1.8c2.4-1.9 6.8-6.6 7.7-8.5a.8.8 0 0 0-1-1z"/><path d="M10.4 12.9c-1.9 0-3.4 1.2-3.7 3.1-.2 1.5-.9 2.5-2.3 3 2.8 1.2 6.9.6 7.8-2.4.4-1.4-.3-2.7-1.8-3.7z"/></svg>',
  eraser: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8.6 19.5 3.9 14.8a1.6 1.6 0 0 1 0-2.3L12.5 3.9a1.6 1.6 0 0 1 2.3 0l5.3 5.3a1.6 1.6 0 0 1 0 2.3l-8 8z"/><path d="M8.2 8.2l7.6 7.6M8.6 19.5H20"/></svg>',
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 5 4.5 9l4 4"/><path d="M4.5 9h9.5a5.5 5.5 0 0 1 0 11h-3.5"/></svg>',
  theme: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.6 9.1 4.7 4.7 0 0 0 7 18.5z"/></svg>',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const newInput = $<HTMLTextAreaElement>("new-title");
const list = $<HTMLDivElement>("list");
const empty = $<HTMLDivElement>("empty");
const remaining = $<HTMLSpanElement>("remaining");
const smaller = $<HTMLButtonElement>("smaller");
const bigger = $<HTMLButtonElement>("bigger");
const clearDone = $<HTMLButtonElement>("clear-done");
const syncButton = $<HTMLButtonElement>("sync");
const themeButton = $<HTMLButtonElement>("theme");
const newListButton = $<HTMLButtonElement>("new-list");
const listsButton = $<HTMLButtonElement>("lists");
const noteButton = $<HTMLButtonElement>("note");
const drawingButton = $<HTMLButtonElement>("drawing");
const listStrip = $<HTMLDivElement>("list-strip");

function visibleIds() {
  return store.visible.map((i) => i.id);
}

function alarmLabel(ref: number) {
  return new Date(fromRef(ref)).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
}

function activeAlarm(item: TodoItem) {
  return item.alarm != null && fromRef(item.alarm) > Date.now() ? item.alarm : null;
}

async function saveAsText(item: TodoItem) {
  const when = (ref: number) =>
    new Date(fromRef(ref)).toLocaleString("sv-SE", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const status = item.done ? "Klar" : item.inProgress ? "Pågår" : "Kvar";
  const active = activeAlarm(item);
  const lines = [
    item.title,
    "",
    "Status: " + status,
    ...(item.priority ? ["Prioritet: ★"] : []),
    ...(active != null ? ["Alarm: " + when(active)] : []),
    "Skapad: " + when(item.created),
  ];
  const name = (item.title.replace(/[\/:\\]/g, "-").slice(0, 60).trim() || "Uppgift") + ".txt";
  try {
    await native("saveFile", { name, text: lines.join("\n") + "\n" });
  } catch (err) {
    await native("dialog", { title: "Kunde inte spara", text: String(err) });
  }
}

function render() {
  const ids = visibleIds();
  for (const id of marked) if (!ids.includes(id)) marked.delete(id);
  list.replaceChildren(...ids.map((id, n) => renderRow(store.get(id)!, n + 1)));
  empty.hidden = ids.length > 0;
  empty.textContent = "Inget att göra 🎉";
  remaining.textContent = `${store.remaining} kvar`;
  clearDone.disabled = !store.visible.some((i) => i.done);
  renderListStrip();
  noteButton.classList.toggle("on", !!store.currentList.note?.trim());
  drawingButton.classList.toggle("on", !!store.currentList.drawing?.length);
  smaller.disabled = scale <= 0.7;
  bigger.disabled = scale >= 2.0;
}

function renderListStrip() {
  const chips = store.lists.map((l) => {
    const chip = el("button", "list-chip" + (l.id === store.current ? " current" : ""), l.name);
    chip.dataset.list = l.id;
    const open = () => {
      if (l.id === store.current) openListMenu();
      else store.selectList(l.id);
    };
    chip.addEventListener("click", open);
    if (platform === "mac") chip.addEventListener("contextmenu", (e) => { e.preventDefault(); renameList(l); });
    return chip;
  });
  listStrip.replaceChildren(...chips);
  listStrip.querySelector(".current")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function chipAt(x: number, y: number) {
  const r = listStrip.getBoundingClientRect();
  if (y < r.top || y > r.bottom || x < r.left || x > r.right) return null;
  return [...listStrip.querySelectorAll<HTMLButtonElement>(".list-chip")].find((c) => {
    const b = c.getBoundingClientRect();
    return x >= b.left && x <= b.right && c.dataset.list !== store.current;
  }) ?? null;
}

function renderRow(item: TodoItem, number: number) {
  const wrap = el("div", "item");
  wrap.dataset.id = item.id;
  wrap.classList.toggle("selected", !!selecting?.has(item.id));
  wrap.classList.toggle("marked", marked.has(item.id));
  const row = el("div", "row");
  row.classList.toggle("done", item.done);
  row.classList.toggle("in-progress", item.inProgress);

  const num = el("span", "num", `${number}.`);

  const check = el("button", "check");
  check.innerHTML = item.done ? icons.check : "";
  check.title = "";
  check.setAttribute("aria-label", "Klar");
  check.addEventListener("click", () => store.update(item.id, { done: !item.done }));

  const star = el("button", "star");
  star.classList.toggle("on", !!item.priority);
  star.innerHTML = icons.star(!!item.priority);
  star.title = `Prioritet: ${item.priority ? "Medel" : "Ingen"} (klicka för att ändra)`;
  star.addEventListener("click", () => store.update(item.id, { priority: item.priority ? 0 : STARRED }));

  const gear = el("button", "alarm gear");
  const active = activeAlarm(item);
  gear.classList.toggle("on", active != null || !!item.note || !!item.drawing?.length);
  gear.innerHTML = icons.gear;
  if (active != null) gear.append(el("span", "alarm-time", alarmLabel(active)));
  gear.setAttribute("aria-label", "Tid, anteckning och ritning");
  gear.title = "Tid, anteckning och ritning";
  gear.addEventListener("click", () => openWheel(gear, item));

  const area = el("div", "title-area");
  area.title = "Dubbelklicka: flytta överst";
  if (editingId === item.id) {
    area.append(editor(item));
  } else {
    const text = el("span", "title-text", item.title);
    text.title = item.done ? "" : "Klicka: pågår av/på · Håll in och dra: flytta · Dubbelklicka: ändra text";
    area.append(text);
    if (item.sentTo?.length) {
      const mark = el("button", "shared-mark");
      mark.innerHTML = icons.link;
      mark.title = "Visa vem uppgiften är delad med";
      mark.addEventListener("click", (e) => { e.stopPropagation(); showSentTo(item); });
      area.append(mark);
    }
  }

  for (const target of [num, area]) {
    let timer = 0;
    target.addEventListener("click", (e) => {
      if (editingId === item.id || Date.now() < suppressClickUntil) return;
      if (selecting) return;
      clearTimeout(timer);
      if (e.detail === 1 && !item.done) timer = window.setTimeout(() => store.update(item.id, { inProgress: !item.inProgress }), 280);
    });
    target.addEventListener("dblclick", (e) => {
      if (editingId === item.id || selecting) return;
      clearTimeout(timer);
      if ((e.target as HTMLElement).classList.contains("title-text")) startEditing(item.id);
      else store.moveToTop(item.id);
    });
  }

  row.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    openRowMenu(item);
  });

  row.addEventListener("pointerdown", (e) => startPress(e, wrap, item));

  row.append(num, check, star, gear, area);
  wrap.append(row, el("div", "rule"));
  return wrap;
}

function openWheel(gear: HTMLElement, item: TodoItem) {
  const R = 160, size = R * 2;
  const point = (deg: number, rad: number) => {
    const a = (deg * Math.PI) / 180;
    return `${R + rad * Math.cos(a)} ${R + rad * Math.sin(a)}`;
  };
  const slices: [string, string, boolean, boolean, () => void][] = [
    ["Tid", icons.stopwatch, activeAlarm(item) != null, item.done, () => openAlarm(gear, item.id)],
    ["Anteckning", icons.pencil, !!item.note, false, () => openTaskNote(item.id)],
    ["Ritning", icons.brush, !!item.drawing?.length, false, () => openTaskDrawing(item.id)],
  ];
  const backdrop = el("div", "wheel-backdrop");
  const wheel = el("div", "wheel");
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  const pie = document.createElementNS(ns, "g");
  svg.append(pie);
  wheel.append(svg);
  const close = () => { backdrop.remove(); document.removeEventListener("keydown", onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
  slices.forEach(([label, icon, on, disabled, open], n) => {
    const from = -150 + n * 120, to = from + 120, mid = from + 60;
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", `M ${R} ${R} L ${point(from, R - 1)} A ${R - 1} ${R - 1} 0 0 1 ${point(to, R - 1)} Z`);
    path.setAttribute("class", "wheel-slice" + (on ? " on" : "") + (disabled ? " disabled" : ""));
    pie.append(path);
    const a = (mid * Math.PI) / 180, dist = R * 0.55;
    const tag = el("div", "wheel-label" + (on ? " on" : "") + (disabled ? " disabled" : ""));
    tag.innerHTML = icon;
    tag.append(el("span", "", label));
    tag.style.left = `${((R + dist * Math.cos(a)) / size) * 100}%`;
    tag.style.top = `${((R + dist * Math.sin(a)) / size) * 100}%`;
    wheel.append(tag);
    if (disabled) return;
    path.addEventListener("mouseenter", () => { path.classList.add("hot"); tag.classList.add("hot"); });
    path.addEventListener("mouseleave", () => { path.classList.remove("hot"); tag.classList.remove("hot"); });
    path.addEventListener("click", (e) => { e.stopPropagation(); close(); open(); });
  });
  pie.append(...pie.querySelectorAll(".wheel-slice.on"));
  backdrop.addEventListener("pointerdown", (e) => e.stopPropagation());
  backdrop.addEventListener("click", close);
  backdrop.append(wheel);
  document.body.append(backdrop);
  const half = wheel.offsetWidth / 2;
  const g = gear.getBoundingClientRect();
  const x = Math.min(Math.max(g.left + g.width / 2, half + 8), window.innerWidth - half - 8);
  const y = Math.min(Math.max(g.top + g.height / 2, half + 8), window.innerHeight - half - 8);
  wheel.style.left = `${x - half}px`;
  wheel.style.top = `${y - half}px`;
  const unit = size / wheel.offsetWidth;
  const hx = (g.left + g.width / 2 - (x - half)) * unit;
  const hy = (g.top + g.height / 2 - (y - half)) * unit;
  const hr = (g.height / 2 + 2) * unit;
  const clip = document.createElementNS(ns, "clipPath");
  clip.id = "wheel-hole";
  const cut = document.createElementNS(ns, "path");
  cut.setAttribute("clip-rule", "evenodd");
  cut.setAttribute("d", `M0 0H${size}V${size}H0Z M${hx + hr} ${hy} a${hr} ${hr} 0 1 0 ${-2 * hr} 0 a${hr} ${hr} 0 1 0 ${2 * hr} 0Z`);
  clip.append(cut);
  svg.prepend(clip);
  pie.setAttribute("clip-path", "url(#wheel-hole)");
  const rim = document.createElementNS(ns, "circle");
  rim.setAttribute("class", "wheel-hole");
  rim.setAttribute("cx", `${hx}`);
  rim.setAttribute("cy", `${hy}`);
  rim.setAttribute("r", `${hr}`);
  svg.append(rim);
  document.addEventListener("keydown", onKey, true);
}

async function openRowMenu(item: TodoItem) {
  const picked = await native("menu", {
    items: [
      { title: "Prioritet", submenu: [
        { id: "p0", title: "Ingen", checked: !item.priority },
        { id: "p2", title: "Medel", checked: !!item.priority },
      ] },
      { id: "share", title: "Dela…" },
      { id: "save", title: "Spara som…" },
      ...(platform === "ios" ? [] : [{ separator: true }, { id: "delete", title: "Ta bort" }]),
    ] satisfies MenuEntry[],
  });
  if (picked === "share") shareTask(item.id);
  else if (picked === "save") saveAsText(item);
  else if (picked === "p0") store.update(item.id, { priority: 0 });
  else if (picked === "p2") store.update(item.id, { priority: STARRED });
  else if (picked === "delete") store.delete(item.id);
}

function editor(item: TodoItem) {
  const box = el("textarea", "title-edit");
  box.value = item.title;
  box.rows = 1;
  const fit = () => { box.style.height = "auto"; box.style.height = box.scrollHeight + "px"; };
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    const title = box.value.replace(/\n/g, " ").trim();
    editingId = null;
    if (title && title !== item.title) store.update(item.id, { title });
    else render();
  };
  box.addEventListener("input", fit);
  box.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" && !e.shiftKey) || e.key === "Escape") { e.preventDefault(); finish(); }
  });
  box.addEventListener("blur", finish);
  requestAnimationFrame(() => { fit(); box.focus(); box.select(); });
  return box;
}

function startEditing(id: string) {
  editingId = id;
  render();
}

function startPress(e: PointerEvent, wrap: HTMLDivElement, item: TodoItem) {
  if (e.button !== 0 || editingId || (e.target as HTMLElement).closest("button, textarea")) return;
  const startY = e.clientY, startX = e.clientX;
  if (selecting) {
    window.addEventListener("pointerup", (u) => {
      if (Math.hypot(u.clientX - startX, u.clientY - startY) > 10) return;
      suppressClickUntil = Date.now() + 400;
      toggleSelected(item.id);
    }, { once: true });
    return;
  }
  if (e.shiftKey) {
    suppressClickUntil = Date.now() + 400;
    if (marked.has(item.id)) marked.delete(item.id);
    else marked.add(item.id);
    render();
    return;
  }
  if (marked.size) window.addEventListener("pointerup", () => { if (!dragging) clearMarks(); }, { once: true });
  const cancel = () => {
    clearTimeout(timer);
    window.removeEventListener("pointermove", early);
    window.removeEventListener("pointerup", cancel);
    window.removeEventListener("pointercancel", cancel);
  };
  const early = (m: PointerEvent) => {
    const dx = m.clientX - startX, dy = m.clientY - startY;
    if (Math.hypot(dx, dy) <= 6) return;
    cancel();
    if (platform === "ios" && Math.abs(dx) > Math.abs(dy)) beginSwipe(wrap, startX, item, dx < 0 ? -1 : 1);
  };
  const timer = window.setTimeout(() => { cancel(); beginDrag(wrap, startY, item); }, 350);
  window.addEventListener("pointermove", early);
  window.addEventListener("pointerup", cancel);
  window.addEventListener("pointercancel", cancel);
}

function beginSwipe(wrap: HTMLDivElement, startX: number, item: TodoItem, dir: -1 | 1) {
  const row = wrap.querySelector<HTMLDivElement>(".row")!;
  const width = wrap.getBoundingClientRect().width;
  let dx = 0;
  wrap.classList.add("swiping", dir < 0 ? "swipe-delete" : "swipe-share");
  const move = (m: PointerEvent) => {
    dx = dir < 0 ? Math.min(0, m.clientX - startX) : Math.min(width * 0.4, Math.max(0, m.clientX - startX));
    row.style.transform = `translateX(${dx}px)`;
  };
  const up = (e: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    suppressClickUntil = Date.now() + 300;
    row.style.transition = "transform 0.15s ease-out";
    if (e.type === "pointerup" && dir < 0 && -dx > width / 2) {
      row.style.transform = `translateX(${-width}px)`;
      setTimeout(() => store.delete(item.id), 150);
      return;
    }
    row.style.transform = "";
    setTimeout(() => {
      wrap.classList.remove("swiping", "swipe-delete", "swipe-share");
      row.style.transition = "";
      if (e.type === "pointerup" && dir > 0 && dx > width / 4) startSelecting(item.id);
    }, 150);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}

function clearMarks() {
  if (!marked.size) return;
  marked.clear();
  render();
}

function beginDrag(wrap: HTMLDivElement, startY: number, item: TodoItem) {
  dragging = true;
  const items = [...list.children] as HTMLDivElement[];
  const from = items.indexOf(wrap);
  const rects = items.map((i) => i.getBoundingClientRect());
  const height = rects[from].height;
  const top = list.parentElement!.getBoundingClientRect().top;
  let to = from;
  let moved = 0;
  let target: HTMLButtonElement | null = null;
  let pointerX = 0;
  let ghost: HTMLDivElement | null = null;
  const moving = marked.has(item.id) ? [...marked] : [item.id];
  const movingRows = items.filter((i) => moving.includes(i.dataset.id!));
  wrap.classList.add("dragging");
  document.body.classList.add("is-dragging");

  const scroller = window.setInterval(() => {
    if (!ghost) return;
    const r = listStrip.getBoundingClientRect();
    if (pointerX < r.left + 40) listStrip.scrollLeft -= 8;
    else if (pointerX > r.right - 40) listStrip.scrollLeft += 8;
  }, 16);

  const move = (m: PointerEvent) => {
    const dy = m.clientY - startY;
    moved = Math.max(moved, Math.abs(dy));
    pointerX = m.clientX;
    const above = m.clientY < top;
    for (const r of movingRows) r.classList.toggle("leaving", above);
    if (above && !ghost) {
      ghost = el("div", "task-ghost", moving.length > 1 ? `${moving.length} uppgifter` : item.title);
      document.body.append(ghost);
    } else if (!above && ghost) {
      ghost.remove();
      ghost = null;
    }
    if (ghost) ghost.style.transform = `translate(${m.clientX}px, ${m.clientY}px)`;
    const hit = above ? chipAt(m.clientX, m.clientY) : null;
    if (hit !== target) {
      target?.classList.remove("drop");
      hit?.classList.add("drop");
      target = hit;
    }
    wrap.style.transform = `translateY(${Math.max(dy, top - rects[from].top)}px)`;
    const center = rects[from].top + rects[from].height / 2 + dy;
    to = from;
    if (!above) items.forEach((_, n) => {
      const mid = rects[n].top + rects[n].height / 2;
      if (n > from && center > mid) to = n;
      if (n < from && center < mid && to === from) to = n;
    });
    items.forEach((other, n) => {
      if (n === from) return;
      const shift = from < n && n <= to ? -height : to <= n && n < from ? height : 0;
      other.style.transform = shift ? `translateY(${shift}px)` : "";
    });
  };
  const up = (e: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    clearInterval(scroller);
    ghost?.remove();
    target?.classList.remove("drop");
    dragging = false;
    suppressClickUntil = Date.now() + 300;
    document.body.classList.remove("is-dragging");
    if (e.type === "pointerup" && target) {
      for (const id of moving) marked.delete(id);
      store.moveToList(moving, target.dataset.list!);
    }
    else if (to !== from) store.move(visibleIds(), from, to);
    else render();
    if (platform === "ios" && moved < 8) openRowMenu(item);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
}

function clearPastAlarms() {
  for (const i of store.items) {
    if (i.alarm != null && fromRef(i.alarm) <= Date.now()) store.update(i.id, { alarm: undefined });
  }
}

function fitNewInput() {
  newInput.style.height = "auto";
  newInput.style.height = `${newInput.scrollHeight + newInput.offsetHeight - newInput.clientHeight}px`;
}

function add() {
  store.add(newInput.value);
  newInput.value = "";
  fitNewInput();
  render();
}

async function setScale(value: number) {
  scale = Math.min(2, Math.max(0.7, Math.round(value * 10) / 10));
  document.documentElement.style.setProperty("--s", String(scale));
  fitNewInput();
  await native("setScale", { value: scale });
  render();
}

function isNewer(a: string, b: string) {
  const x = a.split(".").map((n) => Number(n) || 0), y = b.split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
}

async function checkForUpdates(manual: boolean) {
  const current: string = await native("version");
  let release: { tag_name: string; html_url: string } | null = null;
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } });
    if (res.ok) release = await res.json();
  } catch {}
  if (!release) {
    if (manual) native("dialog", { title: "Kunde inte söka efter uppdateringar", text: "Kontrollera internetanslutningen och försök igen." });
    return;
  }
  const latest = release.tag_name.replace(/^v/i, "");
  if (!isNewer(latest, current)) {
    if (manual) native("dialog", { title: "AttGöra är uppdaterad", text: `Du har den senaste versionen (${current}).` });
    return;
  }
  const choice = await native("dialog", { title: "Ny version av AttGöra", text: `Version ${latest} finns. Du har ${current}.`, buttons: ["Ladda ner", "Senare"] });
  if (choice === 0) native("open", { url: release.html_url });
}

window.todo = {
  focusNew: () => newInput.focus(),
  scaleBy: (delta) => setScale(scale + delta),
  resetScale: () => setScale(1),
  checkForUpdates,
  openSync,
  newList: () => store.addList(),
  openNote,
  openDrawing,
  setAlarm: (id, alarm) => {
    closeAlarm?.();
    store.update(id, { alarm: alarm ?? undefined });
  },
};

newInput.addEventListener("input", fitNewInput);
newInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); add(); }
});
let lastTouch = 0;
document.addEventListener("pointerdown", () => { lastTouch = Date.now(); }, true);
newInput.addEventListener("blur", () => {
  if (!matchMedia("(pointer: coarse)").matches || !document.hasFocus()) return;
  if (Date.now() - lastTouch < 500 || !newInput.value.trim()) return;
  add();
});
window.addEventListener("resize", fitNewInput);
smaller.addEventListener("click", () => setScale(scale - 0.1));
bigger.addEventListener("click", () => setScale(scale + 0.1));
clearDone.addEventListener("click", () => store.clearCompleted());
const themes = [["light", "Ljust"], ["mid", "Mellan"], ["dark", "Mörkt"]];
const paintTheme = () => {
  const current = themes.find(([id]) => id === document.documentElement.dataset.theme) ?? themes[0];
  themeButton.title = `Utseende: ${current[1]} (klicka för att byta)`;
};
themeButton.innerHTML = icons.theme;
themeButton.addEventListener("click", () => {
  const n = themes.findIndex(([id]) => id === document.documentElement.dataset.theme);
  const next = themes[(n + 1) % themes.length][0];
  document.documentElement.dataset.theme = next;
  native("setTheme", { value: next });
  paintTheme();
});
new MutationObserver(paintTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
paintTheme();
newListButton.innerHTML = icons.plus;
listsButton.innerHTML = icons.lists;
noteButton.innerHTML = icons.pencil;
drawingButton.innerHTML = icons.brush;
newListButton.addEventListener("click", () => { store.addList(); if (platform === "mac") newInput.focus(); });
listsButton.addEventListener("click", openListMenu);
noteButton.addEventListener("click", openNote);
drawingButton.addEventListener("click", openDrawing);
smaller.innerHTML = icons.minus;
bigger.innerHTML = icons.plus;
syncButton.innerHTML = icons.cloud;
syncButton.addEventListener("click", openSync);
const paintSync = () => {
  syncButton.classList.toggle("on", Sync.signedIn);
  syncButton.classList.toggle("problem", Sync.status === "error");
  syncButton.title = Sync.signedIn ? "Synk: " + (statusText() || "på") : "Synk: av";
};

store.onChange = render;
document.addEventListener("touchmove", (e) => { if (dragging) e.preventDefault(); }, { passive: false });
setInterval(() => { if (!editingId && !dragging && !closeAlarm) render(); }, 30_000);

(async () => {
  platform = await native("platform").catch(() => "mac");
  document.documentElement.dataset.platform = platform;
  scale = await native("getScale");
  document.documentElement.style.setProperty("--s", String(scale));
  fitNewInput();
  await store.load();
  render();
  if (platform === "mac") newInput.focus();
  await Sync.load();
  Sync.onStatus(paintSync);
  paintSync();
  if (platform === "mac") checkForUpdates(false);
  if (platform === "ios" && !isWeb) {
    clearPastAlarms();
    document.addEventListener("visibilitychange", () => { if (!document.hidden) clearPastAlarms(); });
  }
  native("ready");
})();
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && marked.size) clearMarks(); });

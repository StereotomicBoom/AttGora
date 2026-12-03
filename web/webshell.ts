const webStore = {
  get(key: string, fallback: string) {
    try { return localStorage.getItem("attgora." + key) ?? fallback; } catch { return fallback; }
  },
  set(key: string, value: string) {
    try { localStorage.setItem("attgora." + key, value); } catch {}
  },
};

let webItems: TodoItem[] = [];
const ringing = new Set<string>();
let audio: AudioContext | null = null;

function applyWebTheme() {
  const saved = webStore.get("theme", "");
  const theme = saved || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = theme;
  const color = theme === "dark" ? "#1e1e1e" : theme === "mid" ? "#a5a5a4" : "#ffffff";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
}

function webSheet(build: (sheet: HTMLElement, close: () => void) => void, onCancel: () => void) {
  const backdrop = document.createElement("div");
  backdrop.className = "sheet-backdrop web-sheet";
  const sheet = document.createElement("div");
  sheet.className = "sheet";
  backdrop.append(sheet);
  const close = () => backdrop.remove();
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) { close(); onCancel(); } });
  build(sheet, close);
  document.body.append(backdrop);
}

function webButton(label: string, cls: string, onClick: () => void) {
  const b = document.createElement("button");
  b.className = "btn " + cls;
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}

function webDialog(title: string, text: string, buttons: string[]): Promise<number> {
  return new Promise((resolve) => webSheet((sheet, close) => {
    const heading = document.createElement("div");
    heading.className = "sheet-heading";
    heading.textContent = title;
    const body = document.createElement("p");
    body.textContent = text;
    const row = document.createElement("div");
    row.className = "sheet-buttons";
    buttons.forEach((label, n) => row.append(webButton(label, n === 0 ? "default" : "", () => { close(); resolve(n); })));
    sheet.append(heading);
    if (text) sheet.append(body);
    sheet.append(row);
  }, () => resolve(buttons.length - 1)));
}

function flattenMenu(items: MenuEntry[], parent = ""): [string, string][] {
  return items.flatMap((item): [string, string][] => {
    const title = item.title ?? "";
    if (item.submenu) return flattenMenu(item.submenu, title);
    if (!item.id) return [];
    const full = parent ? `${parent}: ${title}` : title;
    return [[item.id, item.checked ? full + " ✓" : full]];
  });
}

function webMenu(items: MenuEntry[]): Promise<string | null> {
  return new Promise((resolve) => webSheet((sheet, close) => {
    sheet.classList.add("web-menu");
    for (const [id, title] of flattenMenu(items)) {
      sheet.append(webButton(title, id === "delete" ? "destructive" : "", () => { close(); resolve(id); }));
    }
    sheet.append(webButton("Avbryt", "cancel", () => { close(); resolve(null); }));
  }, () => resolve(null)));
}

async function webSaveFile(name: string, text: string) {
  const file = new File([text], name, { type: "text/plain" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch { return false; }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return true;
}

function beep() {
  if (!audio) return;
  for (let n = 0; n < 3; n++) {
    const osc = audio.createOscillator(), gain = audio.createGain();
    const start = audio.currentTime + n * 0.35;
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.25, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
    osc.connect(gain).connect(audio.destination);
    osc.start(start);
    osc.stop(start + 0.3);
  }
}

async function ring(item: TodoItem) {
  ringing.add(item.id);
  beep();
  navigator.vibrate?.([300, 150, 300]);
  if (document.hidden && "Notification" in window && Notification.permission === "granted") {
    try { new Notification("Alarm", { body: item.title }); } catch {}
  }
  const choice = await webDialog("Alarm", item.title, ["OK", "Snooza 5 min"]);
  window.todo.setAlarm(item.id, choice === 1 ? nowRef() + 5 * 60 : null);
  ringing.delete(item.id);
}

function checkWebAlarms() {
  const now = Date.now();
  for (const item of webItems) {
    if (item.done || item.alarm == null || ringing.has(item.id)) continue;
    const late = now - fromRef(item.alarm);
    if (late < 0) continue;
    if (late > 10 * 60_000) window.todo.setAlarm(item.id, null);
    else ring(item);
  }
}

async function webNative(cmd: string, args: Record<string, any>): Promise<any> {
  switch (cmd) {
    case "load": return webStore.get("todos", "[]");
    case "loadLists": return webStore.get("lists", "{}");
    case "loadSync": return webStore.get("sync", "{}");
    case "save":
      webStore.set("todos", args.json);
      webItems = JSON.parse(args.json);
      if (webItems.some((i) => i.alarm != null && !i.done) && "Notification" in window && Notification.permission === "default") {
        Notification.requestPermission().catch(() => {});
      }
      return true;
    case "saveLists": webStore.set("lists", args.json); return true;
    case "saveSync": webStore.set("sync", args.json); return true;
    case "setTheme": webStore.set("theme", args.value); applyWebTheme(); return true;
    case "platform": return "ios";
    case "getScale": return Number(webStore.get("scale", "1")) || 1;
    case "setScale": webStore.set("scale", String(args.value)); return true;
    case "version": return "";
    case "open": if (/^https:/.test(args.url)) window.open(args.url, "_blank", "noopener"); return true;
    case "dialog": return webDialog(args.title ?? "", args.text ?? "", args.buttons ?? ["OK"]);
    case "menu": return webMenu(args.items ?? []);
    case "saveFile": return webSaveFile(args.name ?? "Uppgift.txt", args.text ?? "");
    case "sms": location.href = `sms:${args.to ?? ""}?&body=${encodeURIComponent(args.text ?? "")}`; return "opened";
    case "ready":
      setInterval(checkWebAlarms, 5000);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) checkWebAlarms(); });
      checkWebAlarms();
      return true;
    default: throw new Error("unknown command " + cmd);
  }
}

if (isWeb) {
  applyWebTheme();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyWebTheme);
  document.addEventListener("pointerdown", () => {
    if (!audio) audio = new AudioContext();
    if (audio.state === "suspended") audio.resume();
  }, { capture: true });
}

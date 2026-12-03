const SHARE_URL = "https://attgora.gustavlundstrom2.workers.dev/";

const grouped = (key: string) => key.match(/.{1,4}/g)!.join("-");

const shareLink = (keys: string[]) => `${SHARE_URL}#dela=${keys.map(grouped).join(".")}`;

const shareKeysIn = (input: string) => (input.match(/dela=([A-Za-z0-9.\-]+)/)?.[1] ?? input).split(".").filter((k) => k.trim());

let selecting: Set<string> | null = null;
let selectBar: HTMLDivElement | null = null;

function copyField(input: HTMLInputElement) {
  input.focus();
  input.setSelectionRange(0, input.value.length);
  return document.execCommand("copy");
}

function sharedKeys(ids: string[]) {
  let started = false;
  for (const id of ids) {
    if (store.get(id) && !store.get(id)!.share) { store.startSharing(id, Sync.newKey()); started = true; }
  }
  if (started) Sync.now();
  return ids.map((id) => store.get(id)?.share).filter((k): k is string => !!k);
}

const shareTitle = (ids: string[]) => (ids.length === 1 ? `”${store.get(ids[0])?.title ?? ""}”` : `${ids.length} uppgifter`);

function shareTask(id: string) {
  if (selecting) { if (!selecting.has(id)) toggleSelected(id); return; }
  if (platform === "mac") startDockedSharing(id);
  else showSharePanel([id]);
}

function startDockedSharing(id: string) {
  selecting = new Set([id]);
  selectBar = el("div", "select-bar share-dock");
  const heading = el("span", "select-count");
  const field = el("input", "sheet-field sheet-key");
  field.readOnly = true;
  field.placeholder = "Klicka på fler uppgifter för att dela dem tillsammans";
  const message = el("span", "sheet-message");
  const linkFor = () => {
    const keys = sharedKeys([...selecting!].filter((i) => store.get(i)));
    field.value = keys.length ? shareLink(keys) : "";
    return field.value;
  };
  const buttons: [string, string, () => void][] = [["Klar", "", stopSelecting]];
  if (navigator.share) buttons.push(["Dela…", "", () => { const url = linkFor(); if (url) navigator.share({ url }).catch(() => {}); }]);
  buttons.push(["Kopiera länk", "default", () => {
    if (!linkFor()) return;
    message.textContent = copyField(field) ? "Länken är kopierad." : "Markera länken och kopiera den.";
  }]);
  const row = panelButtons(...buttons);
  selectBar.append(heading, field, message, row);
  selectBar.addEventListener("pointerdown", (e) => e.stopPropagation());
  onSelectionChange = () => { field.value = ""; message.textContent = ""; };
  document.body.append(selectBar);
  document.body.classList.add("is-selecting");
  paintSelection();
}

let onSelectionChange = () => {};

function showSharePanel(ids: string[]) {
  const keys = sharedKeys(ids);
  if (!keys.length) return;
  const link = shareLink(keys);
  openPanel("", (sheet, close) => {
    const field = el("input", "sheet-field sheet-key");
    field.value = link;
    field.readOnly = true;
    field.addEventListener("focus", () => field.select());
    const message = el("div", "sheet-message");
    const buttons: [string, string, () => void][] = [
      ["Kopiera", "", () => { message.textContent = copyField(field) ? "Länken är kopierad." : "Markera länken och kopiera den."; }],
    ];
    if (navigator.share) buttons.push(["Dela…", "", () => { navigator.share({ url: link }).catch(() => {}); }]);
    buttons.push(["Klar", "default", close]);
    sheet.append(
      el("div", "sheet-heading", `Dela ${shareTitle(ids)}`),
      el("p", "", "Den som öppnar länken kan se och ändra uppgifterna, i appen eller i webbläsaren. Stjärna, tid och lista är bara dina."),
      field, message, panelButtons(...buttons),
    );
  });
}

function startSelecting(id: string) {
  selecting = new Set([id]);
  selectBar = el("div", "select-bar");
  const count = el("span", "select-count");
  const cancel = el("button", "btn", "Avbryt");
  const share = el("button", "btn default", "Dela…");
  cancel.addEventListener("click", stopSelecting);
  share.addEventListener("click", () => {
    const ids = [...selecting!].filter((i) => store.get(i));
    stopSelecting();
    const keys = sharedKeys(ids);
    if (!keys.length) return;
    if (navigator.share) navigator.share({ url: shareLink(keys) }).catch(() => {});
    else showSharePanel(ids);
  });
  selectBar.append(cancel, count, share);
  document.body.append(selectBar);
  document.body.classList.add("is-selecting");
  paintSelection();
}

function toggleSelected(id: string) {
  if (!selecting) return;
  if (selecting.has(id)) selecting.delete(id);
  else selecting.add(id);
  onSelectionChange();
  paintSelection();
}

function paintSelection() {
  if (!selecting || !selectBar) return;
  const n = selecting.size;
  const docked = selectBar.classList.contains("share-dock");
  selectBar.querySelector(".select-count")!.textContent = docked
    ? (n === 1 ? "Dela 1 uppgift" : `Dela ${n} uppgifter`)
    : (n === 1 ? "1 vald" : `${n} valda`);
  selectBar.querySelector<HTMLButtonElement>(".default")!.disabled = n === 0;
  render();
}

function stopSelecting() {
  selecting = null;
  onSelectionChange = () => {};
  selectBar?.remove();
  selectBar = null;
  document.body.classList.remove("is-selecting");
  render();
}

function openSharedPrompt() {
  openPanel("", (sheet, close) => {
    const input = el("input", "sheet-field");
    input.placeholder = "Klistra in länken";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("autocapitalize", "off");
    const message = el("div", "sheet-message");
    const open = async () => {
      message.classList.remove("error");
      message.textContent = "";
      try {
        if (await receiveShared(input.value)) close();
      } catch (err) {
        message.textContent = (err as Error).message;
        message.classList.add("error");
      }
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); open(); } });
    sheet.append(
      el("div", "sheet-heading", "Öppna delad uppgift"),
      el("p", "", "Klistra in länken du har fått."),
      input, message, panelButtons(["Avbryt", "", close], ["Öppna", "default", open]),
    );
    requestAnimationFrame(() => input.focus());
  });
}

async function receiveShared(input: string) {
  const keys = shareKeysIn(input);
  if (!keys.length) throw new Error("Länken är ofullständig. Kopiera hela länken.");
  const found = await Promise.all(keys.map((k) => Sync.fetchShared(k)));
  const fresh = found.filter(({ item }) => !store.get(item.id));
  let list = store.lists[0].id;
  if (store.lists.length > 1 && fresh.length) {
    const what = fresh.length === 1 ? `”${fresh[0].item.title}”` : `de ${fresh.length} uppgifterna`;
    const picked: number = await native("dialog", {
      title: fresh.length === 1 ? "Lägg till delad uppgift" : "Lägg till delade uppgifter",
      text: `Vilken lista ska ${what} hamna i?`,
      buttons: [...store.lists.map((l) => l.name), "Avbryt"],
    });
    if (picked == null || picked < 0 || picked >= store.lists.length) return false;
    list = store.lists[picked].id;
  }
  for (const { key, item } of [...found].reverse()) store.addShared(item, key, list);
  Sync.now();
  return true;
}

async function receiveSharedFromAddress() {
  if (!/dela=/.test(location.hash)) return;
  const hash = location.hash;
  history.replaceState(null, "", location.pathname + location.search);
  try {
    await receiveShared(hash);
  } catch (err) {
    await native("dialog", { title: "Kunde inte öppna uppgiften", text: (err as Error).message, buttons: ["OK"] });
  }
}

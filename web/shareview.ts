interface Contact { name: string; phone: string; uses?: number }

let selecting: Set<string> | null = null;
let selectBar: HTMLDivElement | null = null;
let contactsCache: Contact[] | null = null;
let stopPicker = () => {};
let showPickerMessage = (_text: string) => {};

const digits = (s: string) => s.replace(/[^\d+]/g, "");
const looksLikeNumber = (s: string) => /^\+?[\d\s\-()]{5,}$/.test(s.trim());
const nativePicker = () => platform === "mac" && !isWeb;
const pickerHeading = () => (selecting?.size === 1 ? "Dela 1 uppgift" : `Dela ${selecting?.size ?? 0} uppgifter`);

function messageText(ids: string[]) {
  const titles = ids.map((id) => store.get(id)?.title.trim()).filter((t): t is string => !!t);
  return titles.length === 1 ? titles[0] : titles.map((t) => `– ${t}`).join("\n");
}

function shareTask(id: string) {
  if (selecting) { if (!selecting.has(id)) toggleSelected(id); return; }
  startSelecting(id);
}

async function loadContacts(): Promise<Contact[] | null> {
  if (isWeb) return null;
  if (!contactsCache) contactsCache = await native("contacts");
  return contactsCache;
}

async function pickerChose(to: string, who: string) {
  const ids = [...(selecting ?? [])].filter((i) => store.get(i));
  if (!ids.length) return;
  showPickerMessage("");
  try {
    const result: string = await native("sms", { to, text: messageText(ids) });
    if (result === "sent" || result === "opened") {
      const c = contactsCache?.find((c) => digits(c.phone) === digits(to));
      if (c) c.uses = (c.uses ?? 0) + 1;
      const name = who.replace(/^Skicka till /, "");
      for (const id of ids) store.update(id, { sentTo: [...(store.get(id)?.sentTo ?? []), { name, at: Date.now() }] });
      stopSelecting();
    } else if (result === "failed") throw new Error(`Meddelandet till ${who} kunde inte skickas.`);
  } catch (err) {
    showPickerMessage((err as Error).message);
  }
}

function startSelecting(id: string) {
  selecting = new Set([id]);
  if (nativePicker()) {
    showPickerMessage = (text) => native("pickerMessage", { text });
    native("pickerOpen", { heading: pickerHeading() });
    render();
    return;
  }
  document.body.classList.add("is-selecting");
  selectBar = el("div", "share-picker");
  const top = el("div", "share-top");
  const heading = el("span", "select-count");
  const cancel = el("button", "btn", "Avbryt");
  cancel.addEventListener("click", () => stopSelecting());
  top.append(heading, cancel);

  const frequent = el("div", "contact-frequent");
  const search = el("input", "sheet-field");
  search.placeholder = isWeb ? "Skriv ett nummer" : "Sök kontakt eller skriv nummer";
  search.autocomplete = "off";
  search.spellcheck = false;
  search.setAttribute("autocapitalize", "off");
  const message = el("div", "sheet-message");
  const list = el("div", "contact-list");
  selectBar.append(top, frequent, search, message, list);
  showPickerMessage = (text) => {
    message.textContent = text;
    message.classList.toggle("error", !!text);
  };

  let contacts: Contact[] = [];
  const row = (title: string, to: string, who = title) => {
    const b = el("button", "contact", title);
    b.addEventListener("click", () => pickerChose(to, who));
    return b;
  };
  const paint = () => {
    frequent.replaceChildren(...contacts.filter((c) => (c.uses ?? 0) > 0)
      .sort((a, b) => (b.uses ?? 0) - (a.uses ?? 0)).slice(0, 3).map((c) => row(c.name.split(" ")[0] || c.phone, c.phone, c.name || c.phone)));
    const q = search.value.trim().toLowerCase();
    const qd = digits(q);
    list.replaceChildren();
    if (looksLikeNumber(q)) list.append(row(`Skicka till ${search.value.trim()}`, digits(search.value)));
    for (const c of contacts) {
      if (q && !c.name.toLowerCase().includes(q) && !(qd.length > 2 && digits(c.phone).includes(qd))) continue;
      list.append(row(c.name || c.phone, c.phone));
    }
  };
  search.addEventListener("input", paint);
  search.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); (list.firstElementChild as HTMLButtonElement | null)?.click(); }
  });
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); stopSelecting(); } };
  document.addEventListener("keydown", onKey, true);
  stopPicker = () => document.removeEventListener("keydown", onKey, true);

  selectBar.addEventListener("pointerdown", (e) => e.stopPropagation());
  document.body.append(selectBar);
  paintSelection();
  paint();

  if (!isWeb) message.textContent = "Hämtar kontakter…";
  loadContacts().then((found) => {
    if (!selectBar?.contains(list)) return;
    message.textContent = found ? "" : "Skriv numret du vill skicka till.";
    contacts = found ?? [];
    paint();
  }).catch(() => {
    message.textContent = "AttGöra får inte läsa kontakterna. Tillåt det i Inställningar, eller skriv ett nummer.";
  });
}

function toggleSelected(id: string) {
  if (!selecting) return;
  if (selecting.has(id)) selecting.delete(id);
  else selecting.add(id);
  paintSelection();
}

function paintSelection() {
  if (!selecting) return;
  if (nativePicker()) native("pickerHeading", { heading: pickerHeading() });
  else if (selectBar) {
    selectBar.querySelector(".select-count")!.textContent = pickerHeading();
    selectBar.classList.toggle("empty", selecting.size === 0);
  }
  render();
}

function stopSelecting(fromNative = false) {
  if (!selecting) return;
  selecting = null;
  if (nativePicker() && !fromNative) native("pickerClose");
  stopPicker();
  stopPicker = () => {};
  showPickerMessage = () => {};
  selectBar?.remove();
  selectBar = null;
  document.body.classList.remove("is-selecting");
  render();
}

function showSentTo(item: TodoItem) {
  const latest = new Map<string, number>();
  for (const s of item.sentTo ?? []) latest.set(s.name, Math.max(latest.get(s.name) ?? 0, s.at));
  const when = (at: number) => new Date(at).toLocaleDateString("sv-SE", { day: "numeric", month: "short" }).replace(".", "");
  const text = [...latest].sort((a, b) => b[1] - a[1]).map(([name, at]) => `${name} (${when(at)})`).join("\n");
  native("dialog", { title: "Delad med", text, buttons: ["OK"] });
}

const STARRED = 2;

const DELETED_KEPT = 400 * 86400;

const DEFAULT_LIST = "default";

const withoutModified = (i: TodoItem) => { const { modified, ...rest } = i; return JSON.stringify(rest); };

const sharedPart = (i: TodoItem) => JSON.stringify([i.title, i.done, i.inProgress, i.note ?? "", i.drawing ?? []]);

const sharedOf = (i: TodoItem): SharedItem => ({
  id: i.id, title: i.title, done: i.done, inProgress: i.inProgress,
  ...(i.note ? { note: i.note } : {}),
  ...(i.drawing?.length ? { drawing: i.drawing } : {}),
  modified: i.sharedModified ?? 0,
});

class Store {
  items: TodoItem[] = [];
  private starredFrom = new Map<string, { at: number; index: number }>();
  deleted: Record<string, number> = {};
  orderModified = 0;
  lists: TodoList[] = [];
  current = DEFAULT_LIST;
  onChange: () => void = () => {};
  onLocalChange: () => void = () => {};

  async load() {
    try {
      const raw = JSON.parse(await native("load")) as Partial<TodoItem>[];
      const items = raw.map((r) => ({
        id: r.id ?? crypto.randomUUID().toUpperCase(),
        title: r.title ?? "",
        done: r.done ?? false,
        created: r.created ?? nowRef(),
        priority: r.priority ? STARRED : 0,
        inProgress: r.inProgress ?? false,
        ...(typeof r.alarm === "number" ? { alarm: r.alarm } : {}),
        ...(typeof r.modified === "number" ? { modified: r.modified } : {}),
        list: r.list ?? DEFAULT_LIST,
        ...(typeof r.note === "string" && r.note ? { note: r.note } : {}),
        ...(Array.isArray(r.drawing) && r.drawing.length ? { drawing: r.drawing } : {}),
        ...(typeof r.share === "string" && r.share ? { share: r.share } : {}),
        ...(typeof r.sharedModified === "number" ? { sharedModified: r.sharedModified } : {}),
        ...(Array.isArray(r.sentTo) && r.sentTo.length ? { sentTo: r.sentTo } : {}),
      }));
      this.items = [...items.filter((i) => !i.done), ...items.filter((i) => i.done)];
    } catch {
      this.items = [];
    }
    try {
      const meta = JSON.parse(await native("loadLists"));
      this.lists = Array.isArray(meta.lists) ? meta.lists : [];
      this.current = meta.current ?? DEFAULT_LIST;
      this.ensureLists();
      const list = this.currentList;
      const oldNote: string | undefined = meta.note?.text;
      const oldDrawing: Stroke[] | undefined = meta.drawing?.strokes;
      let moved = false;
      if (oldNote && !list.note) { list.note = oldNote; moved = true; }
      if (oldDrawing?.length && !list.drawing?.length) { list.drawing = oldDrawing; moved = true; }
      if (moved) list.modified = nowRef();
      if (meta.note || meta.drawing) this.saveMeta();
    } catch {}
    this.ensureLists();
  }

  private ensureLists() {
    if (!this.lists.length) this.lists = [{ id: DEFAULT_LIST, name: "AttGöra", created: 0 }];
    this.lists.sort((a, b) => a.created - b.created);
    if (!this.lists.some((l) => l.id === this.current)) this.current = this.lists[0].id;
  }

  private saveMeta() {
    native("saveLists", { json: JSON.stringify({ lists: this.lists, current: this.current }) });
  }

  listOf(item: TodoItem) {
    return this.lists.some((l) => l.id === item.list) ? item.list! : this.lists[0].id;
  }

  itemsIn(list: string) {
    return this.items.filter((i) => this.listOf(i) === list);
  }

  get visible() {
    return this.itemsIn(this.current);
  }

  get currentList() {
    return this.lists.find((l) => l.id === this.current)!;
  }

  remainingIn(list: string) {
    return this.itemsIn(list).filter((i) => !i.done).length;
  }

  selectList(id: string) {
    this.current = id;
    this.saveMeta();
    this.onChange();
  }

  addList() {
    const now = nowRef();
    this.lists.push({ id: crypto.randomUUID().toUpperCase(), name: "Ny lista", created: now, modified: now });
    this.current = this.lists[this.lists.length - 1].id;
    this.saveMeta();
    this.onChange();
    this.onLocalChange();
  }

  renameList(id: string, name: string) {
    this.lists = this.lists.map((l) => (l.id === id ? { ...l, name, modified: nowRef() } : l));
    this.saveMeta();
    this.onChange();
    this.onLocalChange();
  }

  deleteList(id: string) {
    if (this.lists.length <= 1) return;
    const gone = new Set(this.itemsIn(id).map((i) => i.id));
    this.lists = this.lists.filter((l) => l.id !== id);
    this.deleted[id] = nowRef();
    this.ensureLists();
    this.saveMeta();
    this.set(this.items.filter((i) => !gone.has(i.id)));
  }

  restoreList(list: TodoList, items: TodoItem[]) {
    delete this.deleted[list.id];
    for (const i of items) delete this.deleted[i.id];
    this.lists = [...this.lists.filter((l) => l.id !== list.id), { ...list, modified: nowRef() }];
    this.ensureLists();
    this.current = list.id;
    this.saveMeta();
    this.set([...this.items.filter((i) => !items.some((r) => r.id === i.id)), ...items]);
  }

  private updateList(id: string, change: Partial<TodoList>) {
    this.lists = this.lists.map((l) => {
      if (l.id !== id) return l;
      const next: TodoList = { ...l, ...change, modified: nowRef() };
      if (!next.note) delete next.note;
      if (!next.drawing?.length) delete next.drawing;
      return next;
    });
    this.saveMeta();
    this.onLocalChange();
  }

  setListNote(id: string, note: string) {
    this.updateList(id, { note });
  }

  setListDrawing(id: string, drawing: Stroke[]) {
    this.updateList(id, { drawing });
  }

  private placed(items: TodoItem[], item: TodoItem, afterStarred = !item.priority) {
    const rest = items.filter((i) => i.id !== item.id);
    let at = 0;
    if (afterStarred) rest.forEach((i, n) => { if (!i.done && i.priority && this.listOf(i) === this.listOf(item)) at = n + 1; });
    rest.splice(at, 0, item);
    return rest;
  }

  private arrange(next: TodoItem[]) {
    const wasDone = new Set(this.items.filter((i) => i.done).map((i) => i.id));
    const unticked = next.filter((i) => !i.done && wasDone.has(i.id));
    let open = next.filter((i) => !i.done && !wasDone.has(i.id));
    for (const item of [...unticked].reverse()) open = this.placed(open, item);
    const done = next.filter((i) => i.done).map((i) => {
      if (i.alarm == null && !i.inProgress) return i;
      const { alarm, ...rest } = i;
      return { ...rest, inProgress: false };
    });
    return [...open, ...done];
  }

  private set(next: TodoItem[]) {
    const prev = this.items;
    const arranged = this.arrange(next);
    this.stamp(prev, arranged);
    this.items = arranged;
    native("save", { json: JSON.stringify(this.items) });
    this.onChange();
    this.onLocalChange();
  }

  replace(items: TodoItem[], deleted: Record<string, number>, orderModified: number, lists: TodoList[]) {
    this.items = this.arrange(items);
    this.deleted = deleted;
    this.orderModified = orderModified;
    this.lists = lists;
    this.ensureLists();
    this.saveMeta();
    native("save", { json: JSON.stringify(this.items) });
    this.onChange();
  }

  private stamp(prev: TodoItem[], next: TodoItem[]) {
    const now = nowRef();
    const before = new Map(prev.map((i) => [i.id, i]));
    for (let n = 0; n < next.length; n++) {
      const old = before.get(next[n].id);
      if (old && withoutModified(old) === withoutModified(next[n])) continue;
      const changed = { ...next[n], modified: now };
      const sharedChanged = !old || sharedPart(old) !== sharedPart(changed);
      if (changed.share && sharedChanged && changed.sharedModified === old?.sharedModified) changed.sharedModified = now;
      next[n] = changed;
    }
    const nextIds = new Set(next.map((i) => i.id));
    for (const i of prev) if (!nextIds.has(i.id)) this.deleted[i.id] = now;
    for (const [id, at] of Object.entries(this.deleted)) if (at < now - DELETED_KEPT) delete this.deleted[id];
    const prevIds = new Set(prev.map((i) => i.id));
    const kept = (list: TodoItem[], other: Set<string>) => list.filter((i) => other.has(i.id)).map((i) => i.id).join();
    if (kept(prev, nextIds) !== kept(next, prevIds)) this.orderModified = now;
  }

  get(id: string) {
    return this.items.find((i) => i.id === id);
  }

  get remaining() {
    return this.remainingIn(this.current);
  }

  add(title: string) {
    const trimmed = title.trim();
    if (!trimmed) return;
    const item: TodoItem = { id: crypto.randomUUID().toUpperCase(), title: trimmed, done: false, created: nowRef(), priority: 0, inProgress: false, list: this.current };
    this.set(this.placed(this.items, item));
  }

  update(id: string, change: Partial<TodoItem>) {
    const before = this.get(id);
    let updated: TodoItem | undefined;
    const next = this.items.map((i) => {
      if (i.id !== id) return i;
      updated = { ...i, ...change };
      if (updated.alarm == null) delete updated.alarm;
      if (!updated.note) delete updated.note;
      if (!updated.drawing?.length) delete updated.drawing;
      return updated;
    });
    const restarred = updated && !updated.done && !before!.priority !== !updated.priority;
    if (!restarred) return this.set(next);
    const from = this.starredFrom.get(id);
    this.starredFrom.delete(id);
    if (updated!.priority) {
      this.starredFrom.set(id, { at: Date.now(), index: this.items.indexOf(before!) });
    } else if (from && Date.now() - from.at < 60_000) {
      const rest = next.filter((i) => i.id !== id);
      rest.splice(Math.min(from.index, rest.length), 0, updated!);
      return this.set(rest);
    }
    this.set(this.placed(next, updated!, true));
  }

  move(visible: string[], from: number, to: number) {
    const reordered = [...visible];
    reordered.splice(to, 0, reordered.splice(from, 1)[0]);
    const visibleSet = new Set(visible);
    let n = 0;
    this.set(this.items.map((i) => (visibleSet.has(i.id) ? this.get(reordered[n++])! : i)));
  }

  moveToList(ids: string[], list: string) {
    const moving = new Set(ids);
    this.set(this.items.map((i) => (moving.has(i.id) ? { ...i, list } : i)));
  }

  moveToTop(id: string) {
    const item = this.get(id);
    if (item) this.set(this.placed(this.items, item));
  }

  delete(id: string) {
    this.set(this.items.filter((i) => i.id !== id));
  }

  applyShared(remote: SharedItem) {
    const local = this.get(remote.id);
    if (!local) return;
    const { note, drawing, ...rest } = local;
    const merged: TodoItem = {
      ...rest, title: remote.title, done: remote.done, inProgress: remote.inProgress, sharedModified: remote.modified,
      ...(remote.note ? { note: remote.note } : {}),
      ...(remote.drawing?.length ? { drawing: remote.drawing } : {}),
    };
    this.set(this.items.map((i) => (i.id === remote.id ? merged : i)));
  }

  clearCompleted() {
    this.set(this.items.filter((i) => !i.done || this.listOf(i) !== this.current));
  }
}

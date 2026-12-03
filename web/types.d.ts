interface Window {
  webkit: { messageHandlers: { native: { postMessage(message: Record<string, unknown>): Promise<any> } } };
  todo: {
    focusNew(): void;
    scaleBy(delta: number): void;
    resetScale(): void;
    checkForUpdates(manual: boolean): void;
    setAlarm(id: string, alarm: number | null): void;
    openSync(): void;
    newList(): void;
    openNote(): void;
    openDrawing(): void;
  };
}

interface TodoItem {
  id: string;
  title: string;
  done: boolean;
  created: number;
  priority: number;
  inProgress: boolean;
  alarm?: number;
  modified?: number;
  list?: string;
  note?: string;
  drawing?: Stroke[];
  share?: string;
  sharedModified?: number;
  sentTo?: { name: string; at: number }[];
}

interface SharedItem {
  id: string;
  title: string;
  done: boolean;
  inProgress: boolean;
  note?: string;
  drawing?: Stroke[];
  modified: number;
}

interface TodoList {
  id: string;
  name: string;
  created: number;
  modified?: number;
}

interface Note {
  text: string;
  modified: number;
}

interface Stroke {
  c: string;
  w: number;
  p: number[];
}

interface Drawing {
  strokes: Stroke[];
  modified: number;
}

interface MenuEntry {
  id?: string;
  title?: string;
  checked?: boolean;
  separator?: boolean;
  submenu?: MenuEntry[];
}

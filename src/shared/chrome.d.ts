type BrowserTab = { id?: number; windowId: number; url?: string; pendingUrl?: string; active: boolean };
type MessageSender = { id?: string; url?: string; tab?: BrowserTab; frameId?: number };
type ChromeEvent<Args extends unknown[]> = {
  addListener(listener: (...args: Args) => void): void;
  removeListener(listener: (...args: Args) => void): void;
};
type StorageArea = {
  get(key: string): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
};
declare const chrome: {
  runtime: {
    id: string;
    getURL(path: string): string;
    sendMessage(message: unknown): Promise<unknown>;
    onMessage: ChromeEvent<[unknown, MessageSender, (response: unknown) => void]>;
    onInstalled: ChromeEvent<[]>;
    onStartup: ChromeEvent<[]>;
  };
  sidePanel: { setPanelBehavior(options: { openPanelOnActionClick: boolean }): Promise<void> };
  storage: { local: StorageArea; session: StorageArea };
  tabs: {
    query(options: { active?: boolean; windowId?: number }): Promise<BrowserTab[]>;
    sendMessage(tabId: number, message: unknown, options: { frameId: number }): Promise<unknown>;
    update(tabId: number, options: { active: boolean }): Promise<BrowserTab>;
    create(options: { url: string; windowId: number }): Promise<BrowserTab>;
    onActivated: ChromeEvent<[{ tabId: number; windowId: number }]>;
    onUpdated: ChromeEvent<[number, { url?: string; status?: string }, BrowserTab]>;
    onRemoved: ChromeEvent<[number, { windowId: number }]>;
  };
  windows: { getCurrent(): Promise<{ id?: number }> };
};

/**
 * B8: Platform Gateway — 외부 메시징 플랫폼 연동
 */
export interface PlatformMessage {
  platform: string;
  channelId: string;
  userId: string;
  content: string;
  timestamp: string;
}

export interface PlatformAdapter {
  id: string;
  name: string;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  send(channelId: string, content: string): Promise<void>;
  onMessage(handler: (msg: PlatformMessage) => void): void;
}

export class PlatformGateway {
  private adapters: Map<string, PlatformAdapter> = new Map();
  private messageHandler: ((msg: PlatformMessage) => void) | null = null;

  register(adapter: PlatformAdapter): void {
    this.adapters.set(adapter.id, adapter);
    adapter.onMessage((msg) => this.messageHandler?.(msg));
  }

  async connectAll(): Promise<{ connected: string[]; failed: string[] }> {
    const connected: string[] = [], failed: string[] = [];
    for (const [id, adapter] of this.adapters) {
      try { await adapter.connect(); connected.push(id); }
      catch { failed.push(id); }
    }
    return { connected, failed };
  }

  async send(platform: string, channelId: string, content: string): Promise<boolean> {
    const adapter = this.adapters.get(platform);
    if (!adapter) return false;
    await adapter.send(channelId, content);
    return true;
  }

  onMessage(handler: (msg: PlatformMessage) => void): void { this.messageHandler = handler; }
  listPlatforms(): string[] { return Array.from(this.adapters.keys()); }

  async disconnectAll(): Promise<void> {
    for (const adapter of this.adapters.values()) { try { await adapter.disconnect(); } catch {} }
  }
}

// Telegram Adapter (구현 예시)
export class TelegramAdapter implements PlatformAdapter {
  id = "telegram";
  name = "Telegram";
  private token: string;
  private handler: ((msg: PlatformMessage) => void) | null = null;

  constructor(token: string) { this.token = token; }

  async connect(): Promise<void> {
    if (!this.token) throw new Error("Telegram token required");
    // Bot API polling 시작 (실제 구현 시 node-telegram-bot-api 사용)
  }
  async disconnect(): Promise<void> {}
  async send(channelId: string, content: string): Promise<void> {
    await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: channelId, text: content, parse_mode: "Markdown" }),
    });
  }
  onMessage(handler: (msg: PlatformMessage) => void): void { this.handler = handler; }
}

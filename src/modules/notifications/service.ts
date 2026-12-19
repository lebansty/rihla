import "server-only";

export interface NotificationProvider {
  send(to: Record<string, string>, title: string, body: string): Promise<void>;
}

/** Demo provider: logs notifications. Swap for SMS / WhatsApp / push in production. */
class ConsoleNotificationProvider implements NotificationProvider {
  async send(to: Record<string, string>, title: string, body: string) {
    console.log(`[notify] ${JSON.stringify(to)} :: ${title} — ${body}`);
  }
}

const provider: NotificationProvider = new ConsoleNotificationProvider();

export function notify(to: Record<string, string>, title: string, body: string): void {
  provider.send(to, title, body).catch((e) => console.error("[notify] failed", e));
}

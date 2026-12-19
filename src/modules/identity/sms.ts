import "server-only";

export interface SmsProvider {
  send(to: string, message: string): Promise<void>;
}

/** Development / demo provider: writes the message to the server log instead of sending an SMS. */
export class ConsoleSmsProvider implements SmsProvider {
  async send(to: string, message: string): Promise<void> {
    console.log(`[sms:console] to=${to} :: ${message}`);
  }
}

export function smsProvider(): SmsProvider {
  // Plug a real provider (e.g. an SMS gateway) in here, selected by env.
  return new ConsoleSmsProvider();
}

import { msg, renderMessage, type Locale, type MessageDescriptor, type MessageKey } from './messages.js';

export class MessageError extends Error {
  readonly messageData: MessageDescriptor;
  constructor(key: MessageKey, args: MessageDescriptor['args'] = {}) {
    const descriptor = msg(key, args); super(renderMessage(descriptor, 'en')); this.messageData = descriptor;
  }
}

export function errorText(error: unknown, locale: Locale): string {
  return error instanceof MessageError ? renderMessage(error.messageData, locale) : error instanceof Error ? error.message : String(error);
}

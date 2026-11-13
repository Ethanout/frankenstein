import { renderMessage, type Locale, type MessageDescriptor } from './messages.js';

export type MessageValue = string | MessageDescriptor;
export function messageFields(value: MessageValue): { message: string; messageData?: MessageDescriptor } {
  return typeof value === 'string' ? { message: value } : { message: renderMessage(value, 'zh-cn'), messageData: value };
}
export function messageText(value: MessageValue, locale: Locale = 'zh-cn'): string {
  return typeof value === 'string' ? value : renderMessage(value, locale);
}
export function hoverFields(value: MessageValue): { text: string; textData?: MessageDescriptor } {
  return typeof value === 'string' ? { text: value } : { text: renderMessage(value, 'zh-cn'), textData: value };
}

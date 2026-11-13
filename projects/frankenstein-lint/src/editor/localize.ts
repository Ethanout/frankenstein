import * as vscode from 'vscode';
import { renderMessage, msg, type Locale, type MessageKey, type MessageDescriptor } from '../model/messages.js';

export function editorLocale(uri?: vscode.Uri): Locale {
  const configured = vscode.workspace.getConfiguration('frankenstein', uri).get<string>('locale', 'auto');
  return configured === 'en' || configured === 'zh-cn' ? configured : vscode.env.language.toLowerCase().startsWith('zh') ? 'zh-cn' : 'en';
}
export function ui(key: MessageKey, args: MessageDescriptor['args'] = {}): string { return renderMessage(msg(key, args), editorLocale(vscode.window.activeTextEditor?.document.uri)); }

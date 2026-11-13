import * as vscode from 'vscode';
import type { EditorRequest, EditorResult } from '../model/editor.js';
import { toRange } from './providers.js';

export interface EditorSource { query(document: vscode.TextDocument, kind: EditorRequest['kind'], offset?: number, signal?: AbortSignal): Promise<EditorResult | undefined> }
const tokenTypes = ['keyword', 'number', 'string', 'operator', 'variable', 'type', 'property', 'comment', 'macro'];
export const semanticLegend = new vscode.SemanticTokensLegend(tokenTypes);
async function query(source: EditorSource, document: vscode.TextDocument, kind: EditorRequest['kind'], token: vscode.CancellationToken, offset?: number) {
  const abort = new AbortController(); if (token.isCancellationRequested) { return undefined; }
  const subscription = token.onCancellationRequested(() => abort.abort());
  try { return await source.query(document, kind, offset, abort.signal); } finally { subscription.dispose(); }
}
export class CommandCompletionProvider implements vscode.CompletionItemProvider {
  constructor(private readonly source: EditorSource) {}
  async provideCompletionItems(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken): Promise<vscode.CompletionList | undefined> {
    const result = await query(this.source, document, 'completion', token, document.offsetAt(position));
    if (!result || !('items' in result)) { return undefined; }
    return new vscode.CompletionList(result.items.map(value => {
      const item = new vscode.CompletionItem(value.label, value.source === 'registry' ? vscode.CompletionItemKind.Value : vscode.CompletionItemKind.Keyword);
      item.insertText = value.text; item.detail = value.detail; item.range = toRange(value.range, document); return item;
    }), !result.complete);
  }
}
export class CommandSemanticProvider implements vscode.DocumentSemanticTokensProvider {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeSemanticTokens = this.changed.event;
  constructor(private readonly source: EditorSource) {}
  refresh(): void { this.changed.fire(); }
  dispose(): void { this.changed.dispose(); }
  async provideDocumentSemanticTokens(document: vscode.TextDocument, token: vscode.CancellationToken): Promise<vscode.SemanticTokens | undefined> {
    const result = await query(this.source, document, 'tokens', token);
    if (!result || !('tokens' in result)) { return undefined; }
    const builder = new vscode.SemanticTokensBuilder(semanticLegend);
    for (const value of result.tokens) {
      const range = toRange(value.range, document);
      for (let line = range.start.line; line <= range.end.line; line++) {
        const start = line === range.start.line ? range.start.character : 0;
        const end = line === range.end.line ? range.end.character : document.lineAt(line).text.length;
        if (end > start) { builder.push(new vscode.Range(line, start, line, end), value.kind); }
      }
    }
    return builder.build();
  }
}
export class CommandHoverProvider implements vscode.HoverProvider {
  constructor(private readonly source: EditorSource) {}
  async provideHover(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken): Promise<vscode.Hover | undefined> {
    const result = await query(this.source, document, 'hover', token, document.offsetAt(position));
    if (!result || !('entries' in result) || !result.entries.length) { return undefined; }
    const text = new vscode.MarkdownString(); text.isTrusted = false;
    result.entries.forEach(entry => text.appendText(entry.text + '\n\n'));
    return new vscode.Hover(text, toRange(result.entries[0]!.range, document));
  }
}

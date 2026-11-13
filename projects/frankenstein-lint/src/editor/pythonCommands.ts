import * as vscode from 'vscode';
import type { Controller } from './controller.js';
import type { SyntaxToken } from '../model/syntax.js';

const colors: Partial<Record<SyntaxToken['kind'], string>> = { keyword: 'symbolIcon.keywordForeground',
  variable: 'symbolIcon.variableForeground', number: 'symbolIcon.numberForeground', string: 'symbolIcon.stringForeground',
  property: 'symbolIcon.propertyForeground', comment: 'descriptionForeground', operator: 'symbolIcon.operatorForeground',
  type: 'symbolIcon.typeParameterForeground', macro: 'symbolIcon.variableForeground' };

/** Decorate only proven embedded command ranges; the user's Python semantic provider keeps ownership. */
export class PythonCommandDecorations implements vscode.Disposable {
  private readonly styles = new Map<string, vscode.TextEditorDecorationType>();
  private readonly subscriptions: vscode.Disposable[] = [];
  private cancellation?: AbortController;
  private timer?: ReturnType<typeof setTimeout>;
  constructor(private readonly controller: Controller) {
    for (const color of new Set(Object.values(colors))) { this.styles.set(color, vscode.window.createTextEditorDecorationType({ color: new vscode.ThemeColor(color) })); }
    this.subscriptions.push(vscode.window.onDidChangeVisibleTextEditors(() => this.schedule()),
      vscode.workspace.onDidChangeTextDocument(() => this.schedule()), controller.onDidChangeEditorContext(() => this.schedule()));
    this.schedule();
  }
  private schedule(): void {
    this.cancellation?.abort(); clearTimeout(this.timer);
    for (const editor of vscode.window.visibleTextEditors) { for (const style of this.styles.values()) { editor.setDecorations(style, []); } }
    this.timer = setTimeout(() => { void this.refresh(); }, 100);
  }
  private async refresh(): Promise<void> {
    const request = new AbortController(); this.cancellation = request;
    for (const editor of vscode.window.visibleTextEditors.filter(editor => editor.document.languageId === 'python' && editor.document.uri.scheme === 'file')) {
      try {
        const result = await this.controller.query(editor.document, 'tokens', undefined, request.signal);
        if (request.signal.aborted) { return; }
        if (!result || !('tokens' in result)) { continue; }
        for (const [color, style] of this.styles) {
          editor.setDecorations(style, result.tokens.filter(token => colors[token.kind] === color).map(token => new vscode.Range(editor.document.positionAt(token.range.start), editor.document.positionAt(token.range.end))));
        }
      } catch {
        // Worker failures are surfaced by Controller; stale decoration requests are discarded.
        for (const style of this.styles.values()) { editor.setDecorations(style, []); }
      }
    }
  }
  dispose(): void { this.cancellation?.abort(); clearTimeout(this.timer); for (const value of [...this.subscriptions, ...this.styles.values()]) { value.dispose(); } }
}

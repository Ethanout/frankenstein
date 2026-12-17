import * as vscode from 'vscode';
import { ui } from './localize.js';
import { docEdit, toRange, type ReportSource } from './providers.js';

/** Immutable snapshots keep previews read-only, including their original side. */
export class FixPreview implements vscode.TextDocumentContentProvider, vscode.Disposable {
  private readonly snapshots = new Map<string, string>();
  private readonly registration = vscode.workspace.registerTextDocumentContentProvider('frank-fix-preview', this);
  private sequence = 0;
  constructor(private readonly source: ReportSource) {}
  provideTextDocumentContent(uri: vscode.Uri): string { return this.snapshots.get(uri.toString()) ?? ''; }
  async show(uri: string, version: number, findingIndex: number): Promise<boolean> {
    const document = vscode.workspace.textDocuments.find(document => document.uri.toString() === uri);
    const report = this.source.report(uri);
    if (!document || document.version !== version || !report || report.version !== version || report.sourceText !== document.getText()) {
      void vscode.window.showInformationMessage(ui('ui.fixStale')); return false;
    }
    const finding = report.findings[findingIndex]; const fix = finding?.fix;
    const edit = findingIndex === -1 ? docEdit(document)?.get(document.uri)[0]
      : fix ? vscode.TextEdit.replace(toRange(fix.range, document), document.eol === vscode.EndOfLine.CRLF ? fix.text.replace(/\r?\n/g, '\r\n') : fix.text) : undefined;
    if (!edit) { return false; }
    const original = document.getText(); const start = document.offsetAt(edit.range.start); const end = document.offsetAt(edit.range.end);
    const updated = original.slice(0, start) + edit.newText + original.slice(end);
    const id = ++this.sequence;
    const before = vscode.Uri.from({ scheme: 'frank-fix-preview', path: `/${id}/before/${uri.split('/').at(-1)}` });
    const after = before.with({ path: before.path.replace('/before/', '/after/') });
    this.snapshots.set(before.toString(), original); this.snapshots.set(after.toString(), updated);
    while (this.snapshots.size > 32) { this.snapshots.delete(this.snapshots.keys().next().value!); }
    await vscode.commands.executeCommand('vscode.diff', before, after, ui('ui.previewFix', { '0': fix?.title ?? ui('ui.addHeader') }));
    return true;
  }
  dispose(): void { this.registration.dispose(); this.snapshots.clear(); }
}

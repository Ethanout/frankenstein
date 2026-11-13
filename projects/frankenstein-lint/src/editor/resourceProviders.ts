import * as vscode from 'vscode';
import type { EditorRequest, EditorResult } from '../model/editor.js';
import { ui } from './localize.js';

interface ResourceSource { resourceRevision?(): number; query(document: vscode.TextDocument, kind: EditorRequest['kind'], offset?: number, signal?: AbortSignal, newName?: string): Promise<EditorResult | undefined> }
async function query(source: ResourceSource, document: vscode.TextDocument, kind: EditorRequest['kind'], offset: number, token: vscode.CancellationToken, newName?: string) {
  if (token.isCancellationRequested) { return undefined; }
  const abort = new AbortController(); const subscription = token.onCancellationRequested(() => abort.abort());
  try { return await source.query(document, kind, offset, abort.signal, newName); } finally { subscription.dispose(); }
}
async function locations(source: ResourceSource, document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken, kind: 'definition' | 'references'): Promise<vscode.Location[]> {
  const result = await query(source, document, kind, document.offsetAt(position), token);
  if (!result || !('locations' in result)) { return []; }
  return Promise.all(result.locations.map(async location => {
    if (location.uri.endsWith('.nbt')) { return new vscode.Location(vscode.Uri.parse(location.uri), new vscode.Range(0, 0, 0, 0)); }
    const target = await vscode.workspace.openTextDocument(vscode.Uri.parse(location.uri));
    return new vscode.Location(target.uri, new vscode.Range(target.positionAt(location.range.start), target.positionAt(location.range.end)));
  }));
}
export class ResourceDefinitionProvider implements vscode.DefinitionProvider {
  constructor(private readonly source: ResourceSource) {}
  provideDefinition(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken): Promise<vscode.Location[]> { return locations(this.source, document, position, token, 'definition'); }
}
export class ResourceReferenceProvider implements vscode.ReferenceProvider {
  constructor(private readonly source: ResourceSource) {}
  provideReferences(document: vscode.TextDocument, position: vscode.Position, _context: vscode.ReferenceContext, token: vscode.CancellationToken): Promise<vscode.Location[]> { return locations(this.source, document, position, token, 'references'); }
}
export class ResourceRenameProvider implements vscode.RenameProvider {
  constructor(private readonly source: ResourceSource) {}
  async provideRenameEdits(document: vscode.TextDocument, position: vscode.Position, name: string, token: vscode.CancellationToken): Promise<vscode.WorkspaceEdit | undefined> {
    const result = await query(this.source, document, 'rename', document.offsetAt(position), token, name);
    if (!result || !('edits' in result)) { return undefined; }
    if (!result.complete) { throw Error(result.reason ?? ui('resource.renameIncomplete')); }
    const revision = this.source.resourceRevision?.();
    const opened = new Map<string, vscode.TextDocument>();
    for (const change of result.edits) {
      if (token.isCancellationRequested) { return undefined; }
      opened.set(change.uri, await vscode.workspace.openTextDocument(vscode.Uri.parse(change.uri)));
    }
    for (const snapshot of result.documents) {
      if (token.isCancellationRequested) { return undefined; }
      const open = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === snapshot.uri);
      const text = open?.getText() ?? new TextDecoder('utf-8', { fatal: true }).decode(await vscode.workspace.fs.readFile(vscode.Uri.parse(snapshot.uri)));
      if (text !== snapshot.text || snapshot.version >= 0 && open?.version !== snapshot.version) { throw Error(ui('resource.renameChanged')); }
    }
    // Reads and document opens yield to editor events. Recheck all open versions after the final await.
    if (revision !== this.source.resourceRevision?.()) { throw Error(ui('resource.renameChanged')); }
    for (const snapshot of result.documents) {
      const open = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === snapshot.uri);
      if (open && (open.getText() !== snapshot.text || snapshot.version >= 0 && open.version !== snapshot.version)) { throw Error(ui('resource.renameChanged')); }
    }
    const edits = new vscode.WorkspaceEdit();
    for (const change of result.edits) {
      const target = opened.get(change.uri)!;
      edits.replace(target.uri, new vscode.Range(target.positionAt(change.range.start), target.positionAt(change.range.end)), change.text);
    }
    for (const move of result.moves) { edits.renameFile(vscode.Uri.parse(move.uri), vscode.Uri.parse(move.target), { overwrite: false }); }
    return token.isCancellationRequested ? undefined : edits;
  }
}

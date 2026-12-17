import { ui, editorLocale } from './localize.js';
import * as vscode from 'vscode';
import type { AnalysisReport as FileReport } from '../model/reports.js';
import { LineIndex, type SourceRange } from '../model/source.js';
import { identity } from '../core/model.js';
import { ruleDescription } from '../rules/catalog.js';

export interface ReportSource { report(uri: string): FileReport | undefined }
export function toRange(source: SourceRange, document: vscode.TextDocument | LineIndex): vscode.Range {
  const index = document instanceof LineIndex ? document : new LineIndex(document.getText());
  const start = index.position(source.start); const end = index.position(source.end);
  return new vscode.Range(start.line, start.character, end.line, end.character);
}
export class HoverProvider implements vscode.HoverProvider {
  constructor(private readonly source: ReportSource) {}
  provideHover(document: vscode.TextDocument, position: vscode.Position): vscode.Hover | undefined {
    const report = this.source.report(document.uri.toString());
    if (!report || report.version !== document.version) { return undefined; }
    const text = new vscode.MarkdownString();
    // 所有来自文档的文本均转义，绝不创建可执行 command: 链接。
    text.isTrusted = false;
    let range: vscode.Range | undefined;
    for (const finding of report.findings) {
      const at = toRange(finding.range, document);
      if (at.contains(position)) { text.appendText(`${finding.code}: ${ruleDescription(finding.code, editorLocale(document.uri))}\n${finding.message}\n\n`); range = at; }
    }
    for (const hover of report.hovers) {
      const at = toRange(hover.range, document);
      if (at.contains(position)) { text.appendText(hover.text + '\n\n'); range = at; }
    }
    return range ? new vscode.Hover(text, range) : undefined;
  }
}
export class CodeActions implements vscode.CodeActionProvider {
  static readonly metadata = { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] };
  constructor(private readonly source: ReportSource) {}
  provideCodeActions(document: vscode.TextDocument, range: vscode.Range): vscode.CodeAction[] {
    const report = this.source.report(document.uri.toString());
    if (!report || report.version !== document.version) { return []; }
    const actions: vscode.CodeAction[] = [];
    const template = range.start.line === 0 && /\.(?:mcfunction|bolt)$/.test(document.uri.path) ? docEdit(document) : undefined;
    if (template) {
      const action = new vscode.CodeAction(ui("ui.addHeader"), vscode.CodeActionKind.QuickFix);
      action.edit = template;
      actions.push(action);
      actions.push(previewAction(document, -1, ui('ui.addHeader')));
    }
    for (const [index, finding] of report.findings.entries()) {
      if (!toRange(finding.range, document).intersection(range)) { continue; }
      if (finding.fix) {
        const action = new vscode.CodeAction(finding.fix.title, vscode.CodeActionKind.QuickFix);
        action.edit = new vscode.WorkspaceEdit();
        action.edit.replace(document.uri, toRange(finding.fix.range, document), normalizeEol(finding.fix.text, document));
        actions.push(action);
        actions.push(previewAction(document, index, finding.fix.title));
      }
    }
    return actions;
  }
}
function previewAction(document: vscode.TextDocument, index: number, title: string): vscode.CodeAction {
  const action = new vscode.CodeAction(ui('ui.previewFix', { '0': title }), vscode.CodeActionKind.QuickFix);
  action.command = { title: action.title, command: 'frankenstein.previewFix', arguments: [document.uri.toString(), document.version, index] };
  return action;
}
export function docEdit(document: vscode.TextDocument): vscode.WorkspaceEdit | undefined {
  if (/^\uFEFF?\s*#>/.test(document.getText())) { return undefined; }
  const id = identity(document.uri.toString())?.id ?? '';
  const template = [`#> ${id}`, '#   TODO: 说明函数用途、执行条件和主要结果。', '#', '', ''].join('\n');
  const edit = new vscode.WorkspaceEdit();
  edit.insert(document.uri, new vscode.Position(0, document.getText().startsWith('\uFEFF') ? 1 : 0), normalizeEol(template, document));
  return edit;
}
function normalizeEol(text: string, document: vscode.TextDocument): string { return document.eol === vscode.EndOfLine.CRLF ? text.replace(/\r?\n/g, '\r\n') : text; }

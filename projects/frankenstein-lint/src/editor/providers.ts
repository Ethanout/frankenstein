import * as vscode from 'vscode';
import type { FileReport, Span } from '../core/model.js';
import { identity } from '../core/model.js';
import { ruleDescription } from '../rules/catalog.js';

export interface ReportSource { report(uri: string): FileReport | undefined }
export function toRange(span: Span, document?: vscode.TextDocument): vscode.Range {
  const range = new vscode.Range(span.line, span.start, span.endLine ?? span.line, Math.max(span.start + (span.endLine ? 0 : 1), span.end));
  return document ? document.validateRange(range) : range;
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
      const at = toRange(finding, document);
      if (at.contains(position)) { text.appendText(`${finding.code}: ${ruleDescription(finding.code)}\n${finding.message}\n\n`); range = at; }
    }
    for (const hover of report.hovers) {
      const at = toRange(hover, document);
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
    for (const finding of report.findings) {
      if (!toRange(finding, document).intersection(range)) { continue; }
      if (finding.fix) {
        const action = new vscode.CodeAction(finding.fix.title, vscode.CodeActionKind.QuickFix);
        action.edit = new vscode.WorkspaceEdit();
        action.edit.replace(document.uri, toRange(finding.fix.span, document), normalizeEol(finding.fix.text, document));
        actions.push(action);
      }
      if (finding.code === 'D1') {
        const action = new vscode.CodeAction('添加函数头文档模板', vscode.CodeActionKind.QuickFix);
        action.edit = docEdit(document);
        actions.push(action);
      }
    }
    return actions;
  }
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

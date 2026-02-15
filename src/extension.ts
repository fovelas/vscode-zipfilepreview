import * as vscode from 'vscode';
import { ZipEditorProvider } from './zipEditorProvider';
import { ZipContentProvider } from './zipContentProvider';

export function activate(context: vscode.ExtensionContext) {
  const contentProvider = new ZipContentProvider();

  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(
      ZipContentProvider.scheme,
      contentProvider
    )
  );

  const editorProvider = new ZipEditorProvider(context, contentProvider);

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      ZipEditorProvider.viewType,
      editorProvider,
      {
        supportsMultipleEditorsPerDocument: true,
        webviewOptions: {
          retainContextWhenHidden: true,
        },
      }
    )
  );
}

export function deactivate() {}

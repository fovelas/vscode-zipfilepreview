import * as vscode from 'vscode';
import JSZip from 'jszip';
import { ZipDocument } from './zipDocument';
import { ZipContentProvider } from './zipContentProvider';
import { parseZipFile, getFileContent } from './zipService';
import { getWebviewContent } from './webview/webviewContent';
import { WebviewMessage, ZipEntry } from './types';

function isValidEntryPath(entries: ZipEntry[], path: string, depth: number = 0, maxDepth: number = 100): boolean {
  if (depth > maxDepth) { return false; }
  for (const entry of entries) {
    if (entry.path === path) { return true; }
    if (entry.children && isValidEntryPath(entry.children, path, depth + 1, maxDepth)) { return true; }
  }
  return false;
}

export class ZipEditorProvider implements vscode.CustomReadonlyEditorProvider<ZipDocument> {

  public static readonly viewType = 'zipfilepreview.zipEditor';

  private zipIdMap = new Map<string, { zipId: string; refCount: number }>(); // document uri -> zipId + ref count
  private pendingOpens = new Map<string, Promise<ZipDocument>>();

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly contentProvider: ZipContentProvider
  ) {}

  async openCustomDocument(
    uri: vscode.Uri,
    openContext: vscode.CustomDocumentOpenContext,
    token: vscode.CancellationToken
  ): Promise<ZipDocument> {
    const key = uri.toString();
    const pending = this.pendingOpens.get(key);
    if (pending) {
      return pending;
    }

    const promise = this._doOpenCustomDocument(uri, openContext, token);
    this.pendingOpens.set(key, promise);

    try {
      return await promise;
    } finally {
      this.pendingOpens.delete(key);
    }
  }

  private async _doOpenCustomDocument(
    uri: vscode.Uri,
    _openContext: vscode.CustomDocumentOpenContext,
    _token: vscode.CancellationToken
  ): Promise<ZipDocument> {
    const config = vscode.workspace.getConfiguration('zipfilepreview');
    const maxFileSizeMB = config.get<number>('maxFileSize', 100);
    const maxEntryCount = config.get<number>('maxEntryCount', 10000);
    const maxDepth = config.get<number>('maxDepth', 100);

    // Check file size limit
    let fileStat: vscode.FileStat;
    try {
      fileStat = await vscode.workspace.fs.stat(uri);
    } catch {
      vscode.window.showErrorMessage('Failed to access ZIP file: The file may have been deleted or is inaccessible.');
      return new ZipDocument(uri, [], new JSZip());
    }
    const fileSizeMB = fileStat.size / (1024 * 1024);

    if (fileSizeMB > maxFileSizeMB) {
      const choice = await vscode.window.showWarningMessage(
        `This ZIP file is ${fileSizeMB.toFixed(1)} MB, which exceeds the ${maxFileSizeMB} MB limit. Opening large files may affect performance.`,
        'Open Anyway',
        'Cancel'
      );
      if (choice !== 'Open Anyway') {
        return new ZipDocument(uri, [], new JSZip());
      }
    }

    const data = await vscode.workspace.fs.readFile(uri);

    let zip, entries, totalEntryCount;
    try {
      ({ zip, entries, totalEntryCount } = await parseZipFile(data, maxDepth));
    } catch {
      vscode.window.showErrorMessage(
        `Failed to open ZIP file: The file may be corrupted or not a valid ZIP archive.`
      );
      return new ZipDocument(uri, [], new JSZip());
    }

    // Check entry count limit
    if (totalEntryCount > maxEntryCount) {
      const choice = await vscode.window.showWarningMessage(
        `This ZIP file contains ${totalEntryCount} entries, which exceeds the ${maxEntryCount} entry limit. Opening large archives may affect performance.`,
        'Open Anyway',
        'Cancel'
      );
      if (choice !== 'Open Anyway') {
        return new ZipDocument(uri, [], new JSZip());
      }
    }

    const doc = new ZipDocument(uri, entries, zip);
    const zipId = this.contentProvider.registerZip(zip);
    this.zipIdMap.set(uri.toString(), { zipId, refCount: 0 });

    doc.onDispose(() => {
      this.contentProvider.unregisterZip(zipId);
      const current = this.zipIdMap.get(uri.toString());
      if (current?.zipId === zipId) {
        this.zipIdMap.delete(uri.toString());
      }
    });

    return doc;
  }

  async resolveCustomEditor(
    document: ZipDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri],
    };

    const zipFileName = document.uri.path.split('/').pop() || 'unknown.zip';

    // Get zip file metadata
    let fileSize = 0;
    let createdDate = 0;
    try {
      const fileStat = await vscode.workspace.fs.stat(document.uri);
      fileSize = fileStat.size;
      createdDate = fileStat.ctime;
    } catch {
      // Metadata unavailable — continue with defaults
    }

    const config = vscode.workspace.getConfiguration('zipfilepreview');
    const maxDepthForWebview = config.get<number>('maxDepth', 100);

    webviewPanel.webview.html = getWebviewContent(
      webviewPanel.webview,
      this.context.extensionUri,
      document.entries,
      zipFileName,
      { fileSize, createdDate },
      maxDepthForWebview
    );

    const entry = this.zipIdMap.get(document.uri.toString());
    if (entry) { entry.refCount++; }

    this.context.subscriptions.push(
      webviewPanel.onDidDispose(() => {
        const entry = this.zipIdMap.get(document.uri.toString());
        if (entry) {
          entry.refCount--;
        }
      })
    );

    webviewPanel.webview.onDidReceiveMessage(
      async (message: WebviewMessage) => {
        switch (message.type) {
          case 'openFile': {
            try {
              const innerPath = message.path;
              if (typeof innerPath !== 'string' || !isValidEntryPath(document.entries, innerPath)) {
                vscode.window.showErrorMessage('Invalid file path');
                return;
              }
              const zipId = this.zipIdMap.get(document.uri.toString())?.zipId;
              if (!zipId) {
                vscode.window.showErrorMessage('Zip file not loaded');
                return;
              }

              const fileName = innerPath.split('/').pop() || innerPath;

              // URI: zip-content://{zipId}/{innerPath}
              const uri = vscode.Uri.from({
                scheme: ZipContentProvider.scheme,
                authority: zipId,
                path: '/' + innerPath,
              });

              const doc = await vscode.workspace.openTextDocument(uri);

              // Set language based on file extension
              const ext = fileName.split('.').pop()?.toLowerCase();
              const langMap: Record<string, string> = {
                'ts': 'typescript', 'tsx': 'typescriptreact',
                'js': 'javascript', 'jsx': 'javascriptreact',
                'json': 'json', 'html': 'html', 'css': 'css',
                'scss': 'scss', 'less': 'less', 'md': 'markdown',
                'xml': 'xml', 'yaml': 'yaml', 'yml': 'yaml',
                'py': 'python', 'rs': 'rust', 'go': 'go',
                'java': 'java', 'c': 'c', 'cpp': 'cpp', 'h': 'c',
                'sh': 'shellscript', 'bat': 'bat', 'ps1': 'powershell',
                'sql': 'sql', 'svg': 'xml', 'toml': 'toml',
              };
              const lang = ext && langMap[ext];
              if (lang) {
                await vscode.languages.setTextDocumentLanguage(doc, lang);
              }

              await vscode.window.showTextDocument(doc, {
                viewColumn: vscode.ViewColumn.Active,
                preview: true,
              });
            } catch (err) {
              vscode.window.showErrorMessage(`Failed to open file: ${message.path}`);
            }
            break;
          }
          case 'selectFile': {
            try {
              if (typeof message.path !== 'string' || !isValidEntryPath(document.entries, message.path)) {
                webviewPanel.webview.postMessage({ type: 'error', message: 'Invalid file path' });
                return;
              }
              if (!document.zip) {
                webviewPanel.webview.postMessage({ type: 'error', message: 'Zip file has been disposed' });
                return;
              }
              const config = vscode.workspace.getConfiguration('zipfilepreview');
              const maxExtractBytes = config.get<number>('maxFileSize', 100) * 1024 * 1024;
              const result = await getFileContent(document.zip, message.path, maxExtractBytes);
              webviewPanel.webview.postMessage({
                type: 'fileContent',
                data: {
                  path: message.path,
                  content: result.content,
                  isBinary: result.isBinary,
                },
              });
            } catch (err) {
              webviewPanel.webview.postMessage({
                type: 'error',
                message: `Failed to read file: ${message.path}`,
              });
            }
            break;
          }
          case 'ready':
            break;
        }
      },
      undefined,
      this.context.subscriptions
    );
  }
}

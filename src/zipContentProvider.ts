import * as vscode from 'vscode';
import JSZip from 'jszip';

export class ZipContentProvider implements vscode.TextDocumentContentProvider {

  public static readonly scheme = 'zip-content';

  private zipInstances = new Map<string, JSZip>();
  private nextId = 1;

  registerZip(zip: JSZip): string {
    const id = String(this.nextId++);
    this.zipInstances.set(id, zip);
    return id;
  }

  unregisterZip(id: string): void {
    this.zipInstances.delete(id);
  }

  async provideTextDocumentContent(uri: vscode.Uri): Promise<string> {
    // URI format: zip-content://{zipId}/{innerPath}
    const zipId = uri.authority;
    const innerPath = uri.path.substring(1); // remove leading /

    const zip = this.zipInstances.get(zipId);
    if (!zip) {
      return '// Error: zip file not loaded';
    }

    const file = zip.file(innerPath);
    if (!file) {
      return '// Error: file not found in archive: ' + innerPath;
    }

    const config = vscode.workspace.getConfiguration('zipfilepreview');
    const maxExtractBytes = config.get<number>('maxFileSize', 100) * 1024 * 1024;

    // Pre-extraction size check
    const uncompressedSize = (file as any)._data?.uncompressedSize;
    if (typeof uncompressedSize === 'number' && uncompressedSize > maxExtractBytes) {
      return `// File too large to preview: ${(uncompressedSize / (1024 * 1024)).toFixed(1)} MB exceeds ${(maxExtractBytes / (1024 * 1024)).toFixed(0)} MB limit.`;
    }

    const uint8array = await file.async('uint8array');

    // Post-extraction safety net
    if (uint8array.length > maxExtractBytes) {
      return `// Extracted file too large: ${(uint8array.length / (1024 * 1024)).toFixed(1)} MB exceeds limit.`;
    }

    // Binary check
    const checkLength = Math.min(8192, uint8array.length);
    for (let i = 0; i < checkLength; i++) {
      if (uint8array[i] === 0) {
        return '// Binary file cannot be displayed as text';
      }
    }

    const decoder = new TextDecoder('utf-8');
    return decoder.decode(uint8array);
  }
}

/**
 * Represents an entry (file or directory) in a zip archive
 */
export interface ZipEntry {
  /** Display name only (e.g., "file.txt") */
  name: string;
  /** Full path inside zip (e.g., "src/file.txt") */
  path: string;
  /** Whether this entry is a directory */
  isDirectory: boolean;
  /** Uncompressed size in bytes */
  size: number;
  /** Compressed size in bytes */
  compressedSize: number;
  /** ISO date string */
  date: string;
  /** Sub-items for directories */
  children: ZipEntry[];
}

/**
 * Messages sent from extension to webview
 */
export type ExtensionMessage =
  | { type: 'fileTree'; data: ZipEntry[] }
  | { type: 'fileContent'; data: { path: string; content: string; isBinary: boolean } }
  | { type: 'error'; message: string };

/**
 * Messages sent from webview to extension
 */
export type WebviewMessage =
  | { type: 'ready' }
  | { type: 'selectFile'; path: string }
  | { type: 'openFile'; path: string }
  | { type: 'toggleFolder'; path: string };

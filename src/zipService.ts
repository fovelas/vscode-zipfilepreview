import JSZip from 'jszip';
import { ZipEntry } from './types';

export async function parseZipFile(data: Uint8Array, maxDepth: number = 100): Promise<{ zip: JSZip; entries: ZipEntry[]; totalEntryCount: number }> {
  const zip = await JSZip.loadAsync(data);
  const totalEntryCount = Object.keys(zip.files).length;
  const entries = buildTree(zip, maxDepth);
  return { zip, entries, totalEntryCount };
}

export function buildTree(zip: JSZip, maxDepth: number = 100): ZipEntry[] {
  const entries: ZipEntry[] = [];

  // Collect only file entries (skip directories), use full path as name
  Object.values(zip.files).forEach((entry) => {
    if (entry.dir) { return; }

    const path = entry.name;
    const pathParts = path.split('/').filter(Boolean);
    if (pathParts.length > maxDepth) { return; }

    const size = (entry as any)._data?.uncompressedSize || 0;
    const compressedSize = (entry as any)._data?.compressedSize || 0;
    const date = entry.date.toISOString();

    entries.push({
      name: path,
      path: path,
      isDirectory: false,
      size: size,
      compressedSize: compressedSize,
      date: date,
      children: []
    });
  });

  // Sort alphabetically by path
  entries.sort((a, b) => a.path.localeCompare(b.path));

  return entries;
}

export async function getFileContent(zip: JSZip, path: string, maxExtractBytes: number): Promise<{ content: string; isBinary: boolean }> {
  const file = zip.file(path);

  if (!file) {
    throw new Error(`File not found: ${path}`);
  }

  // Pre-extraction size check using JSZip metadata
  const uncompressedSize = (file as any)._data?.uncompressedSize;
  if (typeof uncompressedSize === 'number' && uncompressedSize > maxExtractBytes) {
    throw new Error(
      `File too large to preview: ${(uncompressedSize / (1024 * 1024)).toFixed(1)} MB exceeds ${(maxExtractBytes / (1024 * 1024)).toFixed(0)} MB limit.`
    );
  }

  const uint8array = await file.async('uint8array');

  // Post-extraction safety net
  if (uint8array.length > maxExtractBytes) {
    throw new Error(
      `Extracted file too large: ${(uint8array.length / (1024 * 1024)).toFixed(1)} MB exceeds limit.`
    );
  }

  // Check if binary by looking for null bytes in first 8192 bytes
  const checkLength = Math.min(8192, uint8array.length);
  let isBinary = false;

  for (let i = 0; i < checkLength; i++) {
    if (uint8array[i] === 0) {
      isBinary = true;
      break;
    }
  }

  if (isBinary) {
    // Convert to base64
    const base64 = Buffer.from(uint8array).toString('base64');
    return { content: base64, isBinary: true };
  } else {
    // Decode as text
    const decoder = new TextDecoder('utf-8');
    const content = decoder.decode(uint8array);
    return { content, isBinary: false };
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) {
    return '--';
  }

  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }

  // Format with appropriate precision
  if (unitIndex === 0) {
    return `${size} ${units[unitIndex]}`;
  } else {
    return `${size.toFixed(2)} ${units[unitIndex]}`;
  }
}

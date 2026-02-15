import * as vscode from 'vscode';
import { ZipEntry } from '../types';

/**
 * Generates a random nonce for Content Security Policy
 */
export function getNonce(): string {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}

/**
 * Counts total number of files (non-directory entries) recursively
 */
function countFiles(entries: ZipEntry[]): number {
  return entries.length;
}

/**
 * Generates the complete HTML content for the webview
 */
export interface ZipMeta {
  fileSize: number;
  createdDate: number;
}

function formatMetaSize(bytes: number): string {
  if (bytes === 0) { return '0 B'; }
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0) + ' ' + units[i];
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMetaDate(timestamp: number): string {
  if (!timestamp) { return '--'; }
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return pad(d.getDate()) + '-' + pad(d.getMonth() + 1) + '-' + d.getFullYear()
         + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}

export function getWebviewContent(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  entries: ZipEntry[],
  zipFileName: string,
  zipMeta: ZipMeta,
  maxDepth: number = 100
): string {
  const nonce = getNonce();
  const totalFileCount = countFiles(entries);
  const zipSizeStr = formatMetaSize(zipMeta.fileSize);
  const zipDateStr = formatMetaDate(zipMeta.createdDate);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}'; font-src ${webview.cspSource};">
  <title>Zip File Preview</title>
  <style nonce="${nonce}">
    body {
      padding: 0;
      margin: 0;
      color: var(--vscode-foreground);
      background: var(--vscode-editor-background);
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
    }

    .info-bar {
      padding: 10px 16px;
      border-bottom: 1px solid var(--vscode-panel-border);
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }

    .zip-icon {
      width: 32px;
      height: 32px;
      display: inline-flex;
      flex-shrink: 0;
      margin-top: 2px;
    }

    .zip-info {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .zip-info-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .zip-name {
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .zip-detail {
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
    }

    .zip-detail-separator {
      color: var(--vscode-descriptionForeground);
      opacity: 0.5;
    }

    .search-bar {
      padding: 6px 16px;
      border-bottom: 1px solid var(--vscode-panel-border);
    }

    .search-box {
      position: relative;
      display: flex;
      align-items: center;
    }

    .search-box .search-icon {
      position: absolute;
      left: 8px;
      width: 14px;
      height: 14px;
      pointer-events: none;
      color: var(--vscode-input-placeholderForeground);
    }

    .search-box input {
      width: 100%;
      height: 24px;
      padding: 2px 8px 2px 28px;
      border: 1px solid var(--vscode-input-border, transparent);
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      border-radius: 2px;
      outline: none;
      box-sizing: border-box;
    }

    .search-box input:focus {
      border-color: var(--vscode-focusBorder);
    }

    .search-box input::placeholder {
      color: var(--vscode-input-placeholderForeground);
    }

    .tree-container {
      overflow: auto;
      height: calc(100vh - 100px);
    }

    .tree-header {
      display: grid;
      padding: 4px 16px;
      font-weight: 600;
      border-bottom: 1px solid var(--vscode-panel-border);
      position: sticky;
      top: 0;
      background: var(--vscode-editor-background);
      z-index: 10;
      color: var(--vscode-descriptionForeground);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .tree-header .col {
      position: relative;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding: 0 12px;
      text-align: left;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 4px;
      user-select: none;
    }

    .tree-header .col:hover {
      color: var(--vscode-foreground);
    }

    .sort-icon {
      width: 12px;
      height: 12px;
      display: inline-flex;
      flex-shrink: 0;
    }

    .separator {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 7px;
      margin-left: -3px;
      cursor: col-resize;
      user-select: none;
      z-index: 20;
      display: flex;
      align-items: stretch;
      justify-content: center;
    }

    .separator::before {
      content: '';
      width: 1px;
      background: var(--vscode-panel-border);
    }

    .separator:hover::before,
    .separator.active::before {
      width: 2px;
      background: var(--vscode-focusBorder);
    }

    .tree-row {
      display: grid;
      padding: 0 16px;
      height: 22px;
      line-height: 22px;
      cursor: pointer;
      user-select: none;
    }

    .tree-row:hover {
      background: var(--vscode-list-hoverBackground);
    }

    .tree-row.selected {
      background: var(--vscode-list-activeSelectionBackground);
      color: var(--vscode-list-activeSelectionForeground);
    }

    .tree-row .name {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .tree-row .size,
    .tree-row .compressed,
    .tree-row .date {
      color: var(--vscode-descriptionForeground);
      font-variant-numeric: tabular-nums;
      text-align: left;
      padding: 0 12px;
    }

    .icon {
      width: 16px;
      height: 16px;
      display: inline-flex;
      flex-shrink: 0;
    }

    .chevron {
      width: 16px;
      display: inline-flex;
      transition: transform 0.1s;
      cursor: pointer;
      flex-shrink: 0;
    }

    .chevron.open {
      transform: rotate(90deg);
    }

    .chevron.hidden {
      visibility: hidden;
    }

    .children.collapsed {
      display: none;
    }

    .empty-state {
      padding: 40px;
      text-align: center;
      color: var(--vscode-descriptionForeground);
    }
  </style>
</head>
<body>
  <div class="info-bar">
    <span class="zip-icon">
      <svg width="32" height="32" viewBox="0 -960 960 960" xmlns="http://www.w3.org/2000/svg">
        <path d="M140-160q-24 0-42-18.5T80-220v-520q0-23 18-41.5t42-18.5h256q12.44 0 23.72 5t19.37 13.09L481-740h339q23 0 41.5 18.5T880-680v460q0 23-18.5 41.5T820-160H140Zm408-60h92v-92h92v-92h-92v-92h92v-92h-92v-92h-92v92h92v92h-92v92h92v92h-92v92Z" fill="var(--vscode-icon-foreground, #c5c5c5)"/>
      </svg>
    </span>
    <div class="zip-info">
      <span class="zip-name">${escapeHtml(zipFileName)}</span>
      <div class="zip-info-row">
        <span class="zip-detail" id="fileCountBadge">${totalFileCount} files</span>
        <span class="zip-detail-separator">|</span>
        <span class="zip-detail">${zipSizeStr}</span>
        <span class="zip-detail-separator">|</span>
        <span class="zip-detail">${zipDateStr}</span>
      </div>
    </div>
  </div>
  <div class="search-bar">
    <div class="search-box">
      <svg class="search-icon" width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M11.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0zM10.7 11.4a6 6 0 1 1 .7-.7l3.15 3.15a.5.5 0 0 1-.7.7L10.7 11.4z" fill="currentColor"/>
      </svg>
      <input type="text" id="searchInput" placeholder="Search files and folders..." />
    </div>
  </div>
  <div class="tree-container">
    <div class="tree-header" id="treeHeader"></div>
    <div class="tree-body" id="tree" role="tree"></div>
  </div>

  <script nonce="${nonce}">
    (function() {
      const vscode = acquireVsCodeApi();
      const entries = ${JSON.stringify(entries).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')};
      const MAX_DEPTH = ${maxDepth};

      let selectedElement = null;

      const tree = document.getElementById('tree');
      const treeHeader = document.getElementById('treeHeader');

      // Sort state
      const sortKeys = ['name', 'size', 'compressedSize', 'date'];
      // Natural sort direction per column: true=asc is natural, false=desc is natural
      const naturalAsc = [true, false, false, false];
      let currentSortCol = 0; // default: Name
      let currentSortAsc = true; // default: A-Z (natural for Name)

      const downChevronSvg = '<svg class="sort-icon" width="12" height="12" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
      const upChevronSvg = '<svg class="sort-icon" width="12" height="12" viewBox="0 0 16 16"><path d="M4 10l4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';

      // Column definitions
      const colDefs = ['Name', 'Size', 'Compressed', 'Date Modified'];

      // All columns in px. Name gets remaining space initially.
      const fixedWidths = [0, 90, 100, 160];
      const minColWidth = 50;
      const containerWidth = treeHeader.parentElement.clientWidth - 32; // minus padding
      fixedWidths[0] = Math.max(200, containerWidth - fixedWidths[1] - fixedWidths[2] - fixedWidths[3]);
      const colWidths = [...fixedWidths];

      // Build header with separators and sort indicators
      function buildHeader() {
        treeHeader.innerHTML = '';
        treeHeader.style.position = 'relative';
        const tmpl = getGridTemplate();
        treeHeader.style.gridTemplateColumns = tmpl;

        let offsetLeft = 16; // padding-left
        colDefs.forEach((label, i) => {
          const col = document.createElement('span');
          col.className = 'col';
          col.dataset.col = String(i);

          const labelSpan = document.createElement('span');
          labelSpan.textContent = label;
          col.appendChild(labelSpan);

          // Sort icon: down chevron = natural direction, up chevron = reversed
          if (i === currentSortCol) {
            const iconSpan = document.createElement('span');
            const isNatural = currentSortAsc === naturalAsc[i];
            iconSpan.innerHTML = isNatural ? downChevronSvg : upChevronSvg;
            col.appendChild(iconSpan);
          }

          treeHeader.appendChild(col);

          // Add separator after each column except the last
          if (i < colDefs.length - 1) {
            offsetLeft += colWidths[i];
            const sep = document.createElement('span');
            sep.className = 'separator';
            sep.dataset.sep = String(i);
            sep.style.left = offsetLeft + 'px';
            treeHeader.appendChild(sep);
          }
        });
      }

      function getGridTemplate() {
        return colWidths.map(w => w + 'px').join(' ');
      }

      function applyGridTemplate() {
        const tmpl = getGridTemplate();
        treeHeader.style.gridTemplateColumns = tmpl;
        document.querySelectorAll('.tree-row').forEach(row => {
          row.style.gridTemplateColumns = tmpl;
        });

        // Reposition separators
        let offsetLeft = 16;
        treeHeader.querySelectorAll('.separator').forEach(sep => {
          const idx = parseInt(sep.dataset.sep);
          offsetLeft = 16;
          for (let c = 0; c <= idx; c++) offsetLeft += colWidths[c];
          sep.style.left = offsetLeft + 'px';
        });
      }

      // Event delegation for header column sort clicks
      treeHeader.addEventListener('click', (e) => {
        if (e.target.closest('.separator')) return;
        const col = e.target.closest('.col');
        if (!col) return;
        const i = parseInt(col.dataset.col);
        if (i === currentSortCol) {
          currentSortAsc = !currentSortAsc;
        } else {
          currentSortCol = i;
          currentSortAsc = naturalAsc[i];
        }
        buildHeader();
        refreshTree();
      });

      buildHeader();

      // Resize via separator drag
      let resizing = null;

      treeHeader.addEventListener('mousedown', (e) => {
        const sep = e.target.closest('.separator');
        if (!sep) return;

        const sepIndex = parseInt(sep.dataset.sep);
        e.preventDefault();
        sep.classList.add('active');
        document.body.style.cursor = 'col-resize';

        resizing = {
          sepIndex: sepIndex,
          startX: e.clientX,
          startLeftWidth: colWidths[sepIndex],
          separator: sep
        };
      });

      document.addEventListener('mousemove', (e) => {
        if (!resizing) return;
        e.preventDefault();
        const delta = e.clientX - resizing.startX;
        const newLeftWidth = Math.max(minColWidth, resizing.startLeftWidth + delta);
        colWidths[resizing.sepIndex] = newLeftWidth;
        applyGridTemplate();
      });

      document.addEventListener('mouseup', () => {
        if (!resizing) return;
        resizing.separator.classList.remove('active');
        document.body.style.cursor = '';
        resizing = null;
      });

      // SVG icon strings
      const folderOpenIcon = '<svg width="16" height="16" viewBox="0 -960 960 960" xmlns="http://www.w3.org/2000/svg"><path d="M140-160q-24 0-42-18.5T80-220v-520q0-23 18-41.5t42-18.5h256q12 0 23.5 5t19.5 13l42 42h339q23 0 41.5 18.5T880-680v460q0 23-18.5 41.5T820-160H140Z" fill="#dcb67a"/></svg>';
      const folderClosedIcon = '<svg width="16" height="16" viewBox="0 -960 960 960" xmlns="http://www.w3.org/2000/svg"><path d="M140-160q-24 0-42-18.5T80-220v-520q0-23 18-41.5t42-18.5h256q12 0 23.5 5t19.5 13l42 42h339q23 0 41.5 18.5T880-680v460q0 23-18.5 41.5T820-160H140Z" fill="#dcb67a" opacity="0.7"/></svg>';
      const fileIcon = '<svg width="16" height="16" viewBox="0 -960 960 960" xmlns="http://www.w3.org/2000/svg"><path d="M220-80q-24 0-42-18t-18-42v-680q0-24 18-42t42-18h336q12 0 23.5 5t19.5 13l183 183q8 8 13 19.5t5 23.5v496q0 24-18 42t-42 18H220Zm331-584q0 13 8.5 21.5T581-634h159L551-820v156Z" fill="#c5c5c5"/></svg>';
      const chevronIcon = '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';

      function formatSize(bytes) {
        if (bytes === 0) return '--';
        const units = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(1024));
        return (bytes / Math.pow(1024, i)).toFixed(i > 0 ? 1 : 0) + ' ' + units[i];
      }

      function formatDate(isoString) {
        if (!isoString) return '--';
        const d = new Date(isoString);
        const pad = (n) => String(n).padStart(2, '0');
        return pad(d.getDate()) + '-' + pad(d.getMonth() + 1) + '-' + d.getFullYear()
               + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
      }

      function renderTree(entries, container) {
        const tmpl = getGridTemplate();

        entries.forEach(entry => {
          const row = document.createElement('div');
          row.className = 'tree-row';
          row.style.gridTemplateColumns = tmpl;
          row.setAttribute('role', 'treeitem');
          row.dataset.path = entry.path;
          row.dataset.isDir = 'false';

          const nameCell = document.createElement('span');
          nameCell.className = 'name';

          const icon = document.createElement('span');
          icon.className = 'icon';
          icon.innerHTML = fileIcon;
          nameCell.appendChild(icon);

          const nameText = document.createElement('span');
          nameText.textContent = entry.name;
          nameCell.appendChild(nameText);

          const sizeCell = document.createElement('span');
          sizeCell.className = 'size';
          sizeCell.textContent = formatSize(entry.size);

          const compressedCell = document.createElement('span');
          compressedCell.className = 'compressed';
          compressedCell.textContent = formatSize(entry.compressedSize);

          const dateCell = document.createElement('span');
          dateCell.className = 'date';
          dateCell.textContent = formatDate(entry.date);

          row.appendChild(nameCell);
          row.appendChild(sizeCell);
          row.appendChild(compressedCell);
          row.appendChild(dateCell);

          container.appendChild(row);
        });
      }

      function sortEntries(list) {
        const key = sortKeys[currentSortCol];
        const asc = currentSortAsc;

        return [...list].sort((a, b) => {
          let cmp = 0;
          if (key === 'name') {
            cmp = a.name.localeCompare(b.name);
          } else if (key === 'size') {
            cmp = a.size - b.size;
          } else if (key === 'compressedSize') {
            cmp = a.compressedSize - b.compressedSize;
          } else if (key === 'date') {
            cmp = new Date(a.date).getTime() - new Date(b.date).getTime();
          }
          return asc ? cmp : -cmp;
        });
      }

      // Search functionality
      const searchInput = document.getElementById('searchInput');
      const fileCountBadge = document.getElementById('fileCountBadge');

      function filterEntries(list, query) {
        if (!query) return list;
        const lower = query.toLowerCase();
        return list.filter(entry => entry.name.toLowerCase().includes(lower));
      }

      function refreshTree() {
        const query = searchInput.value.trim();
        let data = sortEntries(entries);
        if (query) data = filterEntries(data, query);
        tree.innerHTML = '';
        selectedElement = null;
        renderTree(data, tree);
        fileCountBadge.textContent = data.length + ' files';
      }

      // Event delegation for tree rows
      tree.addEventListener('click', (e) => {
        const row = e.target.closest('.tree-row');
        if (!row) return;

        if (selectedElement) selectedElement.classList.remove('selected');
        row.classList.add('selected');
        selectedElement = row;
        vscode.postMessage({ type: 'selectFile', path: row.dataset.path });
      });

      tree.addEventListener('dblclick', (e) => {
        const row = e.target.closest('.tree-row');
        if (!row || row.dataset.isDir === 'true') return;
        vscode.postMessage({ type: 'openFile', path: row.dataset.path });
      });

      searchInput.addEventListener('input', () => refreshTree());

      // Initial render (sorted by Name A-Z)
      refreshTree();

      window.addEventListener('message', (event) => {
        const message = event.data;
        switch (message.type) {
          case 'fileTree':
            tree.innerHTML = '';
            renderTree(message.data, tree);
            break;
        }
      });

      vscode.postMessage({ type: 'ready' });
    })();
  </script>
</body>
</html>`;
}

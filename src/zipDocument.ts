import * as vscode from 'vscode';
import JSZip from 'jszip';
import { ZipEntry } from './types';

export class ZipDocument implements vscode.CustomDocument {
    readonly uri: vscode.Uri;
    private _entries: ZipEntry[];
    private _zip: JSZip | null;
    private _onDisposeCallback?: () => void;

    get entries(): ZipEntry[] { return this._entries; }
    get zip(): JSZip | null { return this._zip; }

    constructor(uri: vscode.Uri, entries: ZipEntry[], zip: JSZip) {
        this.uri = uri;
        this._entries = entries;
        this._zip = zip;
    }

    onDispose(callback: () => void): void {
        this._onDisposeCallback = callback;
    }

    dispose(): void {
        this._onDisposeCallback?.();
        this._zip = null;
        this._entries = [];
    }
}

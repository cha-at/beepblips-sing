import type { Voicebank } from '../domain/voicebank/types';
import { VOICEBANKS_STORE, openDatabase } from './db';

export interface StoredVoicebank {
  barcode: string;
  record: Voicebank;
  importedAt: string;
}

/** 自定义音色的 IndexedDB 存储。 */
export class VoicebankStore {
  private db: IDBDatabase | null = null;

  constructor(private readonly factory?: IDBFactory) {}

  async open(): Promise<IDBDatabase> {
    if (this.db) return this.db;
    this.db = await openDatabase(this.factory ?? indexedDB);
    return this.db;
  }

  async close(): Promise<void> {
    this.db?.close();
    this.db = null;
  }

  async put(record: Voicebank, importedAt: Date = new Date()): Promise<StoredVoicebank> {
    const db = await this.open();
    const stored: StoredVoicebank = {
      barcode: record.barcode,
      record,
      importedAt: importedAt.toISOString(),
    };
    const tx = db.transaction(VOICEBANKS_STORE, 'readwrite');
    tx.objectStore(VOICEBANKS_STORE).put(stored, record.barcode);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('音色保存失败'));
      tx.onabort = () => reject(tx.error ?? new Error('音色保存被中止'));
    });
    return stored;
  }

  async list(): Promise<StoredVoicebank[]> {
    const db = await this.open();
    const tx = db.transaction(VOICEBANKS_STORE, 'readonly');
    const request = tx.objectStore(VOICEBANKS_STORE).getAll();
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve((request.result ?? []) as StoredVoicebank[]);
      request.onerror = () => reject(request.error ?? new Error('读取音色库失败'));
    });
  }

  async get(barcode: string): Promise<StoredVoicebank | null> {
    const db = await this.open();
    const tx = db.transaction(VOICEBANKS_STORE, 'readonly');
    const request = tx.objectStore(VOICEBANKS_STORE).get(barcode);
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve((request.result as StoredVoicebank | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error('读取音色失败'));
    });
  }

  async delete(barcode: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(VOICEBANKS_STORE, 'readwrite');
    tx.objectStore(VOICEBANKS_STORE).delete(barcode);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('删除音色失败'));
    });
  }
}

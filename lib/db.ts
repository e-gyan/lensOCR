import Dexie, { type Table } from 'dexie';

export interface Document {
  id?: number;
  filename: string;
  uploadedAt: number;
  fileData: ArrayBuffer;
  pageCount?: number;
  tags?: string[];
  category?: string;
  notes?: string;
  editedAt?: number;
}

export interface PageData {
  id?: number;
  docId: number;
  pageNumber: number;
  text: string;
}

export class AppDB extends Dexie {
  documents!: Table<Document, number>;
  pages!: Table<PageData, number>;

  constructor() {
    super('PDF_OCR_DB');
    this.version(1).stores({
      documents: '++id, uploadedAt',
      pages: '++id, docId, pageNumber, text'
    });
    this.version(2).stores({
      documents: '++id, uploadedAt, category, *tags',
      pages: '++id, docId, pageNumber, text'
    });
    this.version(3).stores({
      documents: '++id, uploadedAt, category, *tags',
      pages: '++id, docId, pageNumber, text'
    });
  }
}

export const db = new AppDB();

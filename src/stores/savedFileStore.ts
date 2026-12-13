// src/stores/savedFileStore.ts
// The file the app saved last, shown by SavedFileSheet until it is closed.
import { create } from 'zustand';

export interface SavedFile {
  name: string;
  blob: Blob;
  /** Where it went, in words: "Downloads", or the full path on a computer. */
  where: string;
  /** Android: the content link other apps can read it by. */
  uri?: string;
  /** The message that goes with it on WhatsApp or in a share. */
  text?: string;
  /** Opens that person's chat where WhatsApp allows it. */
  phone?: string;
}

interface SavedFileState {
  file: SavedFile | null;
  show: (file: SavedFile) => void;
  close: () => void;
}

export const useSavedFileStore = create<SavedFileState>((set) => ({
  file: null,
  show: (file) => set({ file }),
  close: () => set({ file: null }),
}));

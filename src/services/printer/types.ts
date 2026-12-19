// src/services/printer/types.ts
import type { PaperWidth } from "../receipt/types";

/**
 * bluetooth: Android, by MAC address. network: Wi-Fi/LAN port 9100, Android and desktop.
 * system: a printer installed on the computer (USB or shared), desktop app only; the receipt goes
 * to it as raw ESC/POS through Windows' print spooler or CUPS on Linux and Mac.
 */
export type PrinterKind = "bluetooth" | "network" | "system";

export interface PrinterTarget {
  /** "bt:<mac>", "net:<host>:<port>" or "sys:<printer name>" */
  id: string;
  kind: PrinterKind;
  name: string;
  /** MAC address for Bluetooth, IP address for network printers, the queue name for system printers. */
  address: string;
  port?: number;
  /** This printer's roll; unset means the paper in the receipt settings. */
  paperWidth?: PaperWidth;
  /** This printer's characters per line on its roll (0 = standard). Only read with paperWidth. */
  charsPerLine?: number;
}

/** A printer as seen in the latest search. */
export interface DiscoveredPrinter extends PrinterTarget {
  /** Bluetooth: paired with this phone. */
  paired?: boolean;
  /** Seen during this search (Bluetooth in range, network port answered, system printer installed). */
  available: boolean;
  /** Its type or name says it is a receipt printer. */
  isPrinter?: boolean;
  saved: boolean;
}

/** Printing preferences kept on this device (each till has its own printer). */
export interface DevicePrinterPrefs {
  printers: PrinterTarget[];
  defaultId: string | null;
  copies: number;
  autoCut: boolean;
}

export interface PrintingSupport {
  bluetooth: boolean;
  network: boolean;
  /** Printers installed on the computer (desktop app). */
  system: boolean;
  /** Why printing is unavailable here, when it is. */
  reason?: string;
}

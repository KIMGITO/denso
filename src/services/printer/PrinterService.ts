// src/services/printer/PrinterService.ts
// Finds receipt printers and sends ESC/POS jobs over Bluetooth (Android), Wi-Fi/LAN (Android,
// desktop) or to a printer installed on the computer (desktop: USB or shared, through the
// Windows spooler or CUPS). Nothing here reports success unless the bytes reached the printer
// (for an installed printer: its print queue took the whole job).
import { nativePlatformService } from "../../core/native/NativePlatformService";
import { BluetoothSerial, NetworkPrinter, bytesToBase64 } from "../../core/native/BluetoothService";
import type { NativeBluetoothDevice } from "../../core/native/BluetoothService";
import { DevicePrinterPrefs, DiscoveredPrinter, PrinterTarget, PrintingSupport } from "./types";

const PREFS_KEY = "kkm_receipt_printers_v2";
const RAW_PORT = 9100;
const MAX_COPIES = 5;
const BLUETOOTH_SEARCH_MS = 8000;
const NETWORK_SCAN_MS = 400;
const PROBE_MS = 1500;
/** The phone may keep a dead link to a printer switched off since: connect afresh once. */
const BLUETOOTH_RETRIES = 1;

const DEFAULT_PREFS: DevicePrinterPrefs = { printers: [], defaultId: null, copies: 1, autoCut: true };

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

function tauriInvoke(): Invoke | null {
  const tauri = typeof window !== "undefined" ? (window as unknown as { __TAURI__?: { core?: { invoke?: Invoke } } }).__TAURI__ : undefined;
  return tauri?.core?.invoke ?? null;
}

const isAndroid = () => nativePlatformService.isAndroid();

export const bluetoothId = (address: string) => `bt:${address.toUpperCase()}`;
export const networkId = (host: string, port = RAW_PORT) => `net:${host}:${port}`;
export const systemId = (name: string) => `sys:${name}`;

// Android's major device classes that are never printers (BluetoothClass.Device.Major).
const CLASS_COMPUTER = 0x0100;
const CLASS_PHONE = 0x0200;
const CLASS_AUDIO_VIDEO = 0x0400;
const CLASS_WEARABLE = 0x0700;
const CLASS_TOY = 0x0800;
const CLASS_HEALTH = 0x0900;
const NOT_PRINTER_CLASSES: ReadonlySet<number> = new Set([CLASS_COMPUTER, CLASS_PHONE, CLASS_AUDIO_VIDEO, CLASS_WEARABLE, CLASS_TOY, CLASS_HEALTH]);

// Names receipt printers go by: matches "XP-58IIH", "MTP-II", "InnerPrinter", "EPSON TM-T20",
// "POS-80", "RPP02N", "BlueTooth Printer"; rejects "JBL Flip 5", "Galaxy Buds".
// https://regex101.com/?regex=print%7Cpos%5B-_%20%5D%3F%5Cd%7C%5Cbpos%5Cb%7Creceipt%7Cthermal%7C%5Cbxp-%7C%5Cbmtp%7C%5Cbtm-%7C%5Cbrpp%3F%5Cd%7Cxprinter%7Cgprinter%7Crongta%7Chprt%7Cbixolon%7Czjiang%7Cgoojprt%7Csunmi%7Cinner&flags=i&testString=MTP-II
const PRINTER_NAME = /print|pos[-_ ]?\d|\bpos\b|receipt|thermal|\bxp-|\bmtp|\btm-|\brpp?\d|xprinter|gprinter|rongta|hprt|bixolon|zjiang|goojprt|sunmi|inner/i;

// A dotted IPv4 address: matches "192.168.1.50", rejects "192.168.1.300" and "printer.local".
// https://regex101.com/?regex=%5E(25%5B0-5%5D%7C2%5B0-4%5D%5Cd%7C1%3F%5Cd%3F%5Cd)(%5C.(25%5B0-5%5D%7C2%5B0-4%5D%5Cd%7C1%3F%5Cd%3F%5Cd))%7B3%7D%24&testString=192.168.1.50
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

/** Listed in a Bluetooth search: printers, anything paired or unnamed, and anything not plainly something else. */
export function maybePrinter(d: NativeBluetoothDevice): boolean {
  if (d.isPrinter || d.paired || !d.name || PRINTER_NAME.test(d.name)) return true;
  return d.majorClass === undefined || !NOT_PRINTER_CLASSES.has(d.majorClass);
}

function errorText(err: unknown, fallback: string): string {
  if (typeof err === "string") return err;
  const message = (err as { message?: unknown } | null)?.message;
  return typeof message === "string" && message ? message : fallback;
}

/** Runs the jobs one after another, in order. */
async function inOrder<T>(items: readonly T[], run: (item: T) => Promise<unknown>): Promise<void> {
  await items.reduce<Promise<unknown>>(async (done, item) => {
    await done;
    return run(item);
  }, Promise.resolve());
}

class PrinterService {
  private listeners = new Set<(prefs: DevicePrinterPrefs) => void>();

  public support(): PrintingSupport {
    if (isAndroid()) return { bluetooth: true, network: true, system: false };
    if (tauriInvoke()) return { bluetooth: false, network: true, system: true };
    return {
      bluetooth: false,
      network: false,
      system: false,
      reason: 'Printers work in the Android and desktop apps. Download the PDF.',
    };
  }

  public canPrint(): boolean {
    const s = this.support();
    return s.bluetooth || s.network || s.system;
  }

  // ---------- preferences (this device only) ----------

  public getPrefs(): DevicePrinterPrefs {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        return {
          ...DEFAULT_PREFS,
          ...saved,
          printers: Array.isArray(saved.printers) ? saved.printers : [],
          copies: Math.min(MAX_COPIES, Math.max(1, Number(saved.copies) || 1)),
        };
      }
    } catch {
      // Storage can be unavailable; fall back to defaults.
    }
    return { ...DEFAULT_PREFS };
  }

  public savePrefs(update: Partial<DevicePrinterPrefs>): DevicePrinterPrefs {
    const next = { ...this.getPrefs(), ...update };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      // Not fatal: the choice simply is not remembered.
    }
    this.listeners.forEach((l) => l(next));
    return next;
  }

  public onPrefsChange(listener: (prefs: DevicePrinterPrefs) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Saves the printer (keeping a paper already set for it, unless the new copy says otherwise). */
  public remember(printer: PrinterTarget, makeDefault = true): void {
    const prefs = this.getPrefs();
    const before = prefs.printers.find((p) => p.id === printer.id);
    const merged: PrinterTarget = {
      id: printer.id,
      kind: printer.kind,
      name: printer.name,
      address: printer.address,
      port: printer.port,
      paperWidth: printer.paperWidth ?? before?.paperWidth,
      charsPerLine: printer.paperWidth ? printer.charsPerLine : before?.charsPerLine,
    };
    const printers = [merged, ...prefs.printers.filter((p) => p.id !== printer.id)];
    this.savePrefs({ printers, defaultId: makeDefault ? printer.id : prefs.defaultId ?? printer.id });
  }

  public forget(id: string): void {
    const prefs = this.getPrefs();
    const printers = prefs.printers.filter((p) => p.id !== id);
    this.savePrefs({ printers, defaultId: prefs.defaultId === id ? printers[0]?.id ?? null : prefs.defaultId });
  }

  public rename(id: string, name: string): void {
    const prefs = this.getPrefs();
    this.savePrefs({ printers: prefs.printers.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p)) });
  }

  /** Sets the roll this printer has; no paper means the one in the receipt settings. */
  public setPaper(id: string, paper: Pick<PrinterTarget, "paperWidth" | "charsPerLine">): void {
    const prefs = this.getPrefs();
    this.savePrefs({
      printers: prefs.printers.map((p) =>
        p.id === id ? { ...p, paperWidth: paper.paperWidth, charsPerLine: paper.paperWidth ? paper.charsPerLine || 0 : undefined } : p,
      ),
    });
  }

  /** The saved copy of a printer (with its paper), or the printer as given. */
  public saved(printer: PrinterTarget): PrinterTarget {
    return this.getPrefs().printers.find((p) => p.id === printer.id) ?? printer;
  }

  // ---------- discovery ----------

  /** One transport's search, its failure noted as a problem instead of failing the whole search. */
  private async search(list: () => Promise<DiscoveredPrinter[]>, problem: string, found: Map<string, DiscoveredPrinter>, problems: string[]): Promise<void> {
    try {
      (await list()).forEach((p) => found.set(p.id, p));
    } catch (err) {
      problems.push(errorText(err, problem));
    }
  }

  /**
   * Searches every transport this platform has and merges the results with saved printers.
   * Saved printers that did not answer are still listed, marked unavailable.
   */
  public async discover(options: { bluetooth?: boolean; network?: boolean; system?: boolean } = {}): Promise<{ printers: DiscoveredPrinter[]; problems: string[] }> {
    const support = this.support();
    const problems: string[] = [];
    const found = new Map<string, DiscoveredPrinter>();
    const savedList = this.getPrefs().printers;

    await Promise.all([
      support.bluetooth && options.bluetooth !== false ? this.search(() => this.discoverBluetooth(), "Bluetooth search failed.", found, problems) : null,
      support.network && options.network !== false ? this.search(() => this.discoverNetwork(), "Wi-Fi search failed.", found, problems) : null,
      support.system && options.system !== false ? this.search(() => this.discoverSystem(), "Could not list this computer's printers.", found, problems) : null,
    ]);

    // Saved network printers outside the scanned subnet (or with a custom port) are checked directly.
    const missing = savedList.filter((saved) => !found.has(saved.id) && (saved.kind !== "bluetooth" || support.bluetooth) && (saved.kind !== "system" || support.system));
    const checked = await Promise.all(
      missing.map(async (saved): Promise<DiscoveredPrinter> => {
        const available = saved.kind === "network" && support.network ? await this.probe(saved.address, saved.port ?? RAW_PORT).catch(() => false) : false;
        return { ...saved, available, saved: true };
      }),
    );
    checked.forEach((p) => found.set(p.id, p));

    const printers = Array.from(found.values()).map((p) => {
      const saved = savedList.find((s) => s.id === p.id);
      return { ...p, name: saved?.name || p.name, paperWidth: saved?.paperWidth, charsPerLine: saved?.charsPerLine, saved: !!saved };
    });
    printers.sort((a, b) => Number(b.saved) - Number(a.saved) || Number(b.available) - Number(a.available) || Number(!!b.isPrinter) - Number(!!a.isPrinter) || a.name.localeCompare(b.name));
    return { printers, problems };
  }

  private async discoverBluetooth(): Promise<DiscoveredPrinter[]> {
    const { granted } = await BluetoothSerial.ensureAccess();
    if (!granted) throw new Error("Allow Bluetooth access (Nearby devices) to find printers.");
    const { value: enabled } = await BluetoothSerial.isEnabled();
    if (!enabled) throw new Error('Bluetooth is off. Turn it on to find printers.');
    const { list } = await BluetoothSerial.discover({ timeoutMs: BLUETOOTH_SEARCH_MS });
    const LAST_MAC_CHARS = -5;
    return list
      // Headphones, watches, phones and cars cannot print. Many cheap printers report no type,
      // so anything not plainly something else is listed (printers first).
      .filter(maybePrinter)
      .map((d) => ({
        id: bluetoothId(d.address),
        kind: "bluetooth" as const,
        name: d.name || `Bluetooth printer ${d.address.slice(LAST_MAC_CHARS)}`,
        address: d.address,
        paired: d.paired,
        available: d.inRange || d.connected,
        isPrinter: d.isPrinter || (!!d.name && PRINTER_NAME.test(d.name)),
        saved: false,
      }));
  }

  private async discoverNetwork(): Promise<DiscoveredPrinter[]> {
    const invoke = tauriInvoke();
    const scan = async (): Promise<Array<{ host: string; port: number; name?: string }>> => {
      if (isAndroid()) return (await NetworkPrinter.scan({ port: RAW_PORT, timeoutMs: NETWORK_SCAN_MS })).list;
      if (invoke) return (await invoke<{ list: Array<{ host: string; port: number }> }>("printer_scan_network", { port: RAW_PORT, timeoutMs: NETWORK_SCAN_MS })).list;
      return [];
    };
    return (await scan()).map((p) => ({
      id: networkId(p.host, p.port),
      kind: "network" as const,
      name: p.name || `Network printer ${p.host}`,
      address: p.host,
      port: p.port,
      available: true,
      saved: false,
    }));
  }

  /** Printers installed on this computer (desktop app): USB receipt printers show up here. */
  private async discoverSystem(): Promise<DiscoveredPrinter[]> {
    const invoke = tauriInvoke();
    if (!invoke) return [];
    const { list } = await invoke<{ list: Array<{ name: string }> }>("printer_list_system");
    return list.map((p) => ({
      id: systemId(p.name),
      kind: "system" as const,
      name: p.name,
      address: p.name,
      available: true,
      isPrinter: PRINTER_NAME.test(p.name),
      saved: false,
    }));
  }

  public async probe(host: string, port = RAW_PORT): Promise<boolean> {
    if (!IPV4.test(host.trim())) throw new Error("Enter an IP address like 192.168.1.50.");
    const invoke = tauriInvoke();
    if (isAndroid()) return (await NetworkPrinter.probe({ host: host.trim(), port, timeoutMs: PROBE_MS })).reachable;
    if (invoke) return invoke<boolean>("printer_probe", { host: host.trim(), port, timeoutMs: PROBE_MS });
    return false;
  }

  /** Adds a network printer by IP after checking that it answers. */
  public async addNetworkPrinter(host: string, port = RAW_PORT, name?: string): Promise<PrinterTarget> {
    const reachable = await this.probe(host, port);
    if (!reachable) throw new Error(`Nothing answered at ${host.trim()}:${port}. Check the IP and power.`);
    const printer: PrinterTarget = { id: networkId(host.trim(), port), kind: "network", name: name?.trim() || `Network printer ${host.trim()}`, address: host.trim(), port };
    this.remember(printer, this.getPrefs().printers.length === 0);
    return printer;
  }

  // ---------- printing ----------

  /**
   * Sends the jobs (one per copy) in order; throws with a message the cashier can act on when it
   * does not print.
   */
  public async print(printer: PrinterTarget, jobs: Uint8Array[]): Promise<void> {
    if (!jobs.length || jobs.some((j) => !j.length)) throw new Error("Nothing to print.");
    if (printer.kind === "bluetooth") return this.printBluetooth(printer, jobs);
    if (printer.kind === "system") return this.printSystem(printer, jobs);
    return this.printNetwork(printer, jobs);
  }

  private async printBluetooth(printer: PrinterTarget, jobs: Uint8Array[]): Promise<void> {
    if (!isAndroid()) throw new Error("Bluetooth printers work from the Android app.");
    const { granted } = await BluetoothSerial.ensureAccess();
    if (!granted) throw new Error("Allow Bluetooth access (Nearby devices) to print.");
    // The phone keeps the link open between prints. If the printer was switched off since, the
    // first write fails on the dead link: connect afresh and send that copy again.
    const sendCopy = async (job: Uint8Array, retriesLeft: number): Promise<void> => {
      try {
        await BluetoothSerial.connect({ address: printer.address });
        await BluetoothSerial.write({ value: bytesToBase64(job) });
      } catch (err) {
        await BluetoothSerial.disconnect().catch(() => undefined);
        if (retriesLeft > 0) return sendCopy(job, retriesLeft - 1);
        throw new Error(errorText(err, `Could not print to ${printer.name}.`));
      }
    };
    await inOrder(jobs, (job) => sendCopy(job, BLUETOOTH_RETRIES));
  }

  private async printSystem(printer: PrinterTarget, jobs: Uint8Array[]): Promise<void> {
    const invoke = tauriInvoke();
    if (!invoke) throw new Error("Printers on this computer work from the desktop app.");
    try {
      await inOrder(jobs, (job) => invoke<void>("printer_send_system", { name: printer.address, data: Array.from(job) }));
    } catch (err) {
      throw new Error(errorText(err, `Could not print to ${printer.name}.`));
    }
  }

  private async printNetwork(printer: PrinterTarget, jobs: Uint8Array[]): Promise<void> {
    const port = printer.port ?? RAW_PORT;
    const invoke = tauriInvoke();
    const send = async (job: Uint8Array): Promise<unknown> => {
      if (isAndroid()) return NetworkPrinter.send({ host: printer.address, port, value: bytesToBase64(job) });
      if (invoke) return invoke("printer_send", { host: printer.address, port, data: Array.from(job) });
      throw new Error(this.support().reason);
    };
    try {
      await inOrder(jobs, send);
    } catch (err) {
      throw new Error(errorText(err, `Could not print to ${printer.name}.`));
    }
  }
}

export const printerService = new PrinterService();
export default printerService;

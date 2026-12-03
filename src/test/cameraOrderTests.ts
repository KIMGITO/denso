// Camera helpers (src/utils/camera.ts) and regular-order states (20261224002).
import { facingFromLabel, nextCamera, shouldMirror, toCameraError, openCamera, CameraError, type CameraDevice } from "../utils/camera";
import { orderState, pauseText, customersForDay, type RegularOrder } from "../services/regularOrders";

type Run = (name: string, fn: () => void) => void;
const eq = (got: unknown, want: unknown, what: string) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

const cam = (deviceId: string, label: string): CameraDevice => ({ deviceId, label, facing: facingFromLabel(label) });

export function runCameraOrderTests(runTest: Run) {
  runTest("Camera: a laptop's single webcam offers no switch and is mirrored", () => {
    const laptop = [cam("w1", "Integrated Webcam (0bda:58fd)")];
    eq(nextCamera(laptop, "w1"), null, "no switch with one camera");
    eq(nextCamera([], null), null, "no switch with none");
    eq(shouldMirror("unknown", 1), true, "unknown single camera mirrored like a webcam");
    eq(shouldMirror("environment", 2), false, "back camera not mirrored");
  });
  runTest("Camera: a phone switches between its cameras in turn", () => {
    const phone = [cam("b", "camera2 0, facing back"), cam("f", "camera2 1, facing front")];
    eq(phone.map((c) => c.facing), ["environment", "user"], "facing from labels");
    eq(nextCamera(phone, "b")?.deviceId, "f", "back -> front");
    eq(nextCamera(phone, "f")?.deviceId, "b", "front -> back");
    eq(nextCamera(phone, "unknown-id")?.deviceId, "b", "unknown current -> first");
  });
  runTest("Camera: browser errors become plain problems", () => {
    eq(toCameraError({ name: "NotAllowedError" }).problem, "denied", "permission");
    eq(toCameraError({ name: "NotFoundError" }).problem, "none", "no camera");
    eq(toCameraError({ name: "NotReadableError" }).problem, "busy", "in use");
    eq(toCameraError(new Error("x")).problem, "failed", "other");
    eq(toCameraError({ name: "NotFoundError" }).message.includes("Upload a photo"), true, "always offers upload");
  });

  // openCamera with a fake browser: falls back to any camera, stops trying when access is refused.
  const nav = globalThis.navigator as unknown as { mediaDevices?: unknown };
  const had = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const fake = (impl: (c: MediaStreamConstraints) => Promise<MediaStream>) => {
    const calls: MediaStreamConstraints[] = [];
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { ...(nav ?? {}), mediaDevices: { getUserMedia: (c: MediaStreamConstraints) => { calls.push(c); return impl(c); } } } });
    return calls;
  };
  const restore = () => { if (had) Object.defineProperty(globalThis, "navigator", had); };
  const stream = {} as MediaStream;
  const err = (name: string) => Object.assign(new Error(name), { name });
  void (async () => {
    try {
      let calls = fake(async (c) => { if (c.video !== true) throw err("OverconstrainedError"); return stream; });
      eq(await openCamera({ prefer: "environment" }) === stream, true, "laptop: back camera refused, any camera opens");
      eq(calls.length, 2, "two tries");
      calls = fake(async () => { throw err("NotAllowedError"); });
      const e = await openCamera({ prefer: "environment" }).catch((x) => x);
      eq(e instanceof CameraError && e.problem, "denied", "denied surfaces");
      eq(calls.length, 1, "asked once only when denied");
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
      eq((await openCamera().catch((x) => x)).problem, "unsupported", "no mediaDevices");
      console.log("✅ TEST PASSED: Camera: openCamera falls back and never asks twice");
    } catch (e) {
      console.error("❌ TEST FAILED: Camera: openCamera falls back and never asks twice", e);
      process.exitCode = 1;
    } finally {
      restore();
    }
  })();

  runTest("Regular orders: state from pauses", () => {
    const base = { status: "active" as const, pausedToday: false, resumesOn: "2026-12-03", endsOn: null };
    const T = "2026-12-03";
    eq(orderState(base, T), "running", "running");
    eq(orderState({ ...base, pausedToday: true, resumesOn: "2026-12-20" }, T), "paused_until", "holiday pause");
    eq(orderState({ ...base, pausedToday: true, resumesOn: null }, T), "paused", "until resumed");
    eq(orderState({ ...base, endsOn: "2026-12-01" }, T), "ended", "past last day");
    eq(pauseText({ startsOn: "2026-12-15", endsOn: "2027-01-05" }), "15 Dec – 5 Jan", "range text");
    eq(pauseText({ startsOn: "2026-12-15", endsOn: null }), "From 15 Dec until resumed", "open text");
  });
  runTest("Regular orders: a paused customer is not 'still to serve'", () => {
    const o = { id: "o1", customerId: "c1", customerName: "School", customerPhone: null, productName: "Milk", price: 60 } as RegularOrder;
    const line = { orderId: "o1", customerId: "c1", productId: "p", day: "2026-12-03", planned: 20, state: "paused" as const, quantity: 0, transactionId: null, message: "Paused", by: null };
    const days = customersForDay({ orders: [o], lines: [line] }, "2026-12-03");
    eq(days[0].state, "paused", "paused, not open");
    eq(days[0].value, 0, "nothing to collect");
  });
}

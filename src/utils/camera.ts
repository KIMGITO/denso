// src/utils/camera.ts
// Opening a camera safely on every device. Laptops usually have one front webcam; phones have
// a back and a front camera (sometimes several back ones). So: never assume a back camera,
// count the cameras before offering a switch, fall back to "any camera" when a choice is
// refused, explain every failure in plain words, and always stop the tracks.

/** A camera the browser reported. Labels are empty until camera access has been allowed. */
export interface CameraDevice {
  deviceId: string;
  label: string;
  /** Best guess from the label: back, front, or unknown (most laptop webcams say nothing). */
  facing: 'environment' | 'user' | 'unknown';
}

export type CameraProblem = 'unsupported' | 'denied' | 'none' | 'busy' | 'failed';

/** An error carrying which kind of camera problem happened, for the right words and fallback. */
export class CameraError extends Error {
  constructor(public readonly problem: CameraProblem, message: string) {
    super(message);
    this.name = 'CameraError';
  }
}

const CAMERA_WORDS: Record<CameraProblem, string> = {
  unsupported: "This device or browser can't use a camera here. Upload a photo from the device instead.",
  denied: 'Camera access is blocked. Allow the camera for this app in the browser or phone settings, or upload a photo instead.',
  none: 'No camera was found on this device. Upload a photo from the device instead.',
  busy: 'The camera is being used by another app (for example a video call). Close it and try again, or upload a photo instead.',
  failed: "The camera couldn't start. Try again, or upload a photo from the device instead.",
};

// Camera labels that mean the back camera. Matches "camera2 0, facing back", "Rear Camera";
// rejects "Integrated Webcam". https://regex101.com/?regex=back%7Crear%7Cenvironment%7Cworld&flags=i
const BACK_WORDS = /back|rear|environment|world/i;
// Labels that mean a front / laptop camera. Matches "Front Camera", "Integrated Webcam",
// "FaceTime HD Camera"; rejects "Rear Camera". https://regex101.com/?regex=front%7Cuser%7Cface%7Cselfie%7Cintegrated%7Cwebcam%7Cfacetime&flags=i
const FRONT_WORDS = /front|user|face|selfie|integrated|webcam|facetime/i;

export function facingFromLabel(label: string): CameraDevice['facing'] {
  if (BACK_WORDS.test(label)) return 'environment';
  if (FRONT_WORDS.test(label)) return 'user';
  return 'unknown';
}

export const cameraSupported = (): boolean =>
  typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

/** The video inputs the browser knows about (may be empty or unlabeled before permission). */
export async function listCameras(): Promise<CameraDevice[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'videoinput')
      .map((d) => ({ deviceId: d.deviceId, label: d.label, facing: facingFromLabel(d.label) }));
  } catch {
    return [];
  }
}

/** Turns a getUserMedia failure into a CameraError with words a shop worker can act on. */
export function toCameraError(err: unknown): CameraError {
  if (err instanceof CameraError) return err;
  const name = (err as { name?: string } | null)?.name ?? '';
  const problem: CameraProblem = ERROR_PROBLEM[name] ?? 'failed';
  return new CameraError(problem, CAMERA_WORDS[problem]);
}

/** Browser error names (DOMException.name, old Chrome names too) → what went wrong. */
const ERROR_PROBLEM: Record<string, CameraProblem> = {
  NotAllowedError: 'denied',
  PermissionDeniedError: 'denied',
  SecurityError: 'denied',
  NotFoundError: 'none',
  DevicesNotFoundError: 'none',
  OverconstrainedError: 'none',
  NotReadableError: 'busy',
  TrackStartError: 'busy',
  AbortError: 'busy',
};

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((t) => {
    try {
      t.stop();
    } catch {
      /* already stopped */
    }
  });
}

/** Which way the running camera faces: from the track itself, else from its label. */
export function streamFacing(stream: MediaStream): CameraDevice['facing'] {
  const track = stream.getVideoTracks()[0];
  if (!track) return 'unknown';
  const fm = (track.getSettings?.() as MediaTrackSettings | undefined)?.facingMode;
  if (fm === 'environment' || fm === 'user') return fm;
  return facingFromLabel(track.label);
}

export const streamDeviceId = (stream: MediaStream): string | null =>
  (stream.getVideoTracks()[0]?.getSettings?.() as MediaTrackSettings | undefined)?.deviceId ?? null;

export interface OpenCameraOptions {
  /** A specific camera (from listCameras), e.g. after the user pressed Switch. */
  deviceId?: string | null;
  /** Preferred side when no device is chosen. Only a preference: a laptop webcam still opens. */
  prefer?: 'environment' | 'user';
  /** Ideal frame size; refused sizes fall back to whatever the camera gives. */
  ideal?: { width: number; height: number };
}

/**
 * Opens a camera, trying in turn: the chosen device, the preferred side, then any camera.
 * Each step only runs if the previous one failed for a reason other than permission, so the
 * user is asked at most once. Throws CameraError.
 */
export async function openCamera(opts: OpenCameraOptions = {}): Promise<MediaStream> {
  if (!cameraSupported()) throw new CameraError('unsupported', CAMERA_WORDS.unsupported);
  const size = opts.ideal ? { width: { ideal: opts.ideal.width }, height: { ideal: opts.ideal.height } } : {};
  const attempts: MediaStreamConstraints[] = [
    ...(opts.deviceId ? [{ video: { deviceId: { exact: opts.deviceId }, ...size }, audio: false }] : []),
    ...(opts.prefer ? [{ video: { facingMode: { ideal: opts.prefer }, ...size }, audio: false }] : []),
    { video: true, audio: false },
  ];
  // One attempt after another; stop early when access is refused (asking again won't help).
  const result = await attempts.reduce<Promise<{ stream: MediaStream | null; err: unknown; stop: boolean }>>(
    async (prev, constraints) => {
      const soFar = await prev;
      if (soFar.stream || soFar.stop) return soFar;
      try {
        return { stream: await navigator.mediaDevices.getUserMedia(constraints), err: null, stop: false };
      } catch (err) {
        const problem = toCameraError(err).problem;
        return { stream: null, err, stop: problem === 'denied' || problem === 'unsupported' };
      }
    },
    Promise.resolve({ stream: null, err: null, stop: false }),
  );
  if (result.stream) return result.stream;
  throw toCameraError(result.err);
}

/**
 * The camera to switch to: the next one in the list after the one running. Returns null when
 * there is only one camera (laptops), so no switch button is offered.
 */
const MIN_CAMERAS_TO_SWITCH = 2;

export function nextCamera(cameras: CameraDevice[], currentId: string | null): CameraDevice | null {
  if (cameras.length < MIN_CAMERAS_TO_SWITCH) return null;
  const i = cameras.findIndex((c) => c.deviceId === currentId);
  return cameras[(i + 1) % cameras.length] ?? null;
}

/** Selfie cameras are shown mirrored, like a mirror; back cameras are not. */
export const shouldMirror = (facing: CameraDevice['facing'], cameraCount: number): boolean =>
  facing === 'user' || (facing === 'unknown' && cameraCount <= 1);

// src/services/notifications/notificationTone.ts
// Per-device notification tone, backed by the MP3s in `public/sounds/`.
//
// Web and desktop: plays /sounds/notificationN.mp3 with an HTMLAudioElement.
// Android 8+: the sound belongs to the notification channel, not to the message, so each tone has
// its own channel ("tone_notification2"), made by NotificationService before it is used.
// `npm run sounds:sync` copies public/sounds/*.mp3 into android/app/src/main/res/raw/.
// send-fcm keeps the same list of sound names (supabase/functions/send-fcm/index.ts).

export type NotificationToneId = "default" | "chime" | "ding" | "bell" | "alert" | "marimba";

export interface NotificationTone {
  id: NotificationToneId;
  /** Friendly name shown in the UI (not the raw filename) */
  label: string;
  description: string;
  /** Source filename inside public/sounds/ (e.g. notification1.mp3) */
  file: string;
  /** Native raw asset name WITHOUT extension (used for channels, FCM `sound` + Capacitor) */
  soundName: string;
}

export const NOTIFICATION_TONES: NotificationTone[] = [
  { id: "default", label: "Default", description: "Standard tone", file: "notification1.mp3", soundName: "notification1" },
  { id: "chime", label: "Chime", description: "Bright chime", file: "notification2.mp3", soundName: "notification2" },
  { id: "ding", label: "Ding", description: "Clear ding", file: "notification3.mp3", soundName: "notification3" },
  { id: "bell", label: "Bell", description: "Bell ring", file: "notification5.mp3", soundName: "notification5" },
  { id: "alert", label: "Alert", description: "Attention alert", file: "notification6.mp3", soundName: "notification6" },
  { id: "marimba", label: "Marimba", description: "Warm marimba", file: "notification9.mp3", soundName: "notification9" },
];

/** The Android channel that plays a tone. */
export const toneChannelId = (tone: Pick<NotificationTone, "soundName">) => `tone_${tone.soundName}`;

const STORAGE_KEY = "kkm_notification_tone_v1";

export class NotificationToneService {
  static getTones(): NotificationTone[] {
    return NOTIFICATION_TONES;
  }

  static getToneId(): NotificationToneId {
    try {
      const val = localStorage.getItem(STORAGE_KEY);
      if (val && NOTIFICATION_TONES.some((t) => t.id === val)) {
        return val as NotificationToneId;
      }
    } catch {}
    return "default";
  }

  static setToneId(id: NotificationToneId): void {
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {}
  }

  static getTone(): NotificationTone {
    const id = this.getToneId();
    return NOTIFICATION_TONES.find((t) => t.id === id) || NOTIFICATION_TONES[0];
  }

  /** Native raw asset name WITHOUT extension — used as `sound` in FCM payloads */
  static getNativeSoundName(): string {
    const tone = this.getTone();
    return `${tone.soundName}.mp3`;
  }

  // -------------------------------------------------------------------------
  // Web playback — plays the user-uploaded MP3 from public/sounds/
  // -------------------------------------------------------------------------
  private static audioEl: HTMLAudioElement | null = null;

  static playWebTone(_reducedMotion = false): void {
    if (typeof window === "undefined") return;

    const tone = this.getTone();
    const src = `/sounds/${tone.file}`;

    try {
      if (!this.audioEl) {
        this.audioEl = new Audio();
        this.audioEl.volume = 0.75;
      }
      this.audioEl.src = src;
      this.audioEl.play().catch((e) => {
        // If the file isn't uploaded yet or autoplay is blocked, fall through silently.
        console.warn("[NotificationTone] Playback failed:", e);
      });
    } catch (e) {
      console.warn("[NotificationTone] Web playback failed:", e);
    }
  }

  /**
   * Total duration is not statically known for MP3s; return null.
   */
  static getToneDurationMs(): number | null {
    return null;
  }
}
// ---------------------------------------------------------------------------
// Ringing alert tone: alarms and urgent alerts, which loop until Accept.
// Separate from the notification tone. "alarm" is the phone's own alarm sound on Android;
// in the browser and desktop app, where there is no system alarm sound, it plays Alert.
// ---------------------------------------------------------------------------
export type RingToneId = "alarm" | NotificationToneId;

const RING_STORAGE_KEY = "kkm_ring_tone_v1";
const RING_FALLBACK: NotificationToneId = "alert";

export const RingToneService = {
  getId(): RingToneId {
    try {
      const val = localStorage.getItem(RING_STORAGE_KEY);
      if (val === "alarm" || NOTIFICATION_TONES.some((t) => t.id === val)) return val as RingToneId;
    } catch {}
    return "alarm";
  },

  setId(id: RingToneId): void {
    try {
      localStorage.setItem(RING_STORAGE_KEY, id);
    } catch {}
  },

  /** Raw sound name the Android ringing service plays, or "alarm" for the phone's alarm sound. */
  nativeName(this: { getId(): RingToneId }, id: RingToneId = this.getId()): string {
    if (id === "alarm") return "alarm";
    return NOTIFICATION_TONES.find((t) => t.id === id)?.soundName || "alarm";
  },

  /** File played in the browser and desktop app. */
  webUrl(this: { getId(): RingToneId }, id: RingToneId = this.getId()): string {
    const tone = NOTIFICATION_TONES.find((t) => t.id === (id === "alarm" ? RING_FALLBACK : id));
    return `/sounds/${(tone || NOTIFICATION_TONES[0]).file}`;
  },
};

// src/services/notifications/notificationPreferences.ts
// Reads and changes this person's notification settings. The database owns the rules and also
// applies them to pushes; this copy decides what the inbox shows.

import { AppNotification } from "../../types";
import { getSupabase } from "../supabaseClient";

export interface NotificationCategorySetting {
  category: string;
  types: string[];
  locked: boolean;
  followsRole: boolean;
  enabled: boolean;
  /** This person's own choice; the business level caps it. */
  level?: PersonLevel;
}

export type PersonLevel = "sound" | "quiet" | "off";
export type BusinessLevel = "sound" | "quiet";
export type NotificationLevel = "ring" | PersonLevel;

export interface BusinessTypeLevel {
  type: string;
  level: BusinessLevel;
  /** Can ring until accepted (fn_notification_type_rings): not changeable. */
  rings: boolean;
}

const RANK: Record<PersonLevel, number> = { sound: 2, quiet: 1, off: 0 };

export interface NotificationSettings {
  userId: string;
  role: string;
  paused: boolean;
  categories: NotificationCategorySetting[];
  hiddenTypes: string[];
  businessLevels?: BusinessTypeLevel[];
  canSetBusiness?: boolean;
}

const CACHE_KEY = "kkm_notification_settings_v2";

let settings: NotificationSettings | null = null;

function remember(businessId: string, value: NotificationSettings) {
  settings = value;
  try {
    localStorage.setItem(`${CACHE_KEY}:${businessId}`, JSON.stringify(value));
  } catch {
    // The saved copy only helps when offline.
  }
}

function recall(businessId: string): NotificationSettings | null {
  try {
    const saved = localStorage.getItem(`${CACHE_KEY}:${businessId}`);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

export class NotificationPreferences {
  public static get(): NotificationSettings | null {
    return settings;
  }

  /** On sign-out, so the next person never inherits these settings. */
  public static clear(): void {
    settings = null;
    try {
      Object.keys(localStorage)
        .filter((key) => key.startsWith(`${CACHE_KEY}:`))
        .forEach((key) => localStorage.removeItem(key));
    } catch {
      // Nothing saved.
    }
  }

  /** Tests only: set (or clear) the loaded settings. */
  public static setForTest(value: NotificationSettings | null): void {
    settings = value;
  }

  public static async load(businessId: string): Promise<NotificationSettings | null> {
    const { data, error } = await getSupabase().rpc("get_my_notification_settings", {
      p_business_id: businessId,
    });
    if (error) {
      console.error("Could not load notification settings:", error);
      settings = settings ?? recall(businessId);
      return settings;
    }
    remember(businessId, data as NotificationSettings);
    return settings;
  }

  /** Pass "all" as the category to pause or resume everything that can be turned off. */
  public static async set(businessId: string, category: string, enabled: boolean): Promise<void> {
    const { error } = await getSupabase().rpc("set_my_notification_setting", {
      p_business_id: businessId,
      p_category: category,
      p_enabled: enabled,
    });
    if (error) throw error;
    await this.load(businessId);
  }

  private static categoryFor(type: string, direct: boolean): NotificationCategorySetting | undefined {
    // A rider's assignment is stored as "Online Store", but to them it's a delivery.
    if (type === "Online Store" && direct) {
      return settings?.categories.find((c) => c.category === "deliveries");
    }
    return settings?.categories.find((c) => c.types.includes(type));
  }

  public static async setMyLevel(businessId: string, category: string, level: PersonLevel): Promise<void> {
    const { error } = await getSupabase().rpc("set_my_notification_level", {
      p_business_id: businessId, p_category: category, p_level: level,
    });
    if (error) throw error;
    await this.load(businessId);
  }

  public static async setBusinessLevel(businessId: string, type: string, level: BusinessLevel): Promise<void> {
    const { error } = await getSupabase().rpc("set_business_notification_level", {
      p_business_id: businessId, p_type: type, p_level: level,
    });
    if (error) throw error;
    await this.load(businessId);
  }

  /** The person's own level for a category (old settings have only on/off). */
  public static personLevel(category: NotificationCategorySetting): PersonLevel {
    const own: PersonLevel = category.level ?? (category.enabled ? "sound" : "off");
    return category.locked && own === "off" ? "quiet" : own;
  }

  /**
   * Same rule as fn_notification_level, without the ringing titles: the quieter of the
   * business level and the person's own. Before settings load everything sounds, because a
   * missed alert costs more than an extra one.
   */
  public static levelFor(type: string, direct = false): NotificationLevel {
    if (!settings) return "sound";
    if (!direct && settings.hiddenTypes.includes(type)) return "off";
    const business: PersonLevel = settings.businessLevels?.find((b) => b.type === type)?.level ?? "sound";
    const category = this.categoryFor(type, direct);
    let person: PersonLevel = category ? this.personLevel(category) : "sound";
    if (settings.paused && !category?.locked) person = "off";
    return RANK[person] < RANK[business] ? person : business;
  }

  public static isTypeEnabled(type: string, direct = false): boolean {
    return this.levelFor(type, direct) !== "off";
  }

  public static shouldShow(notification: Pick<AppNotification, "type" | "user_id" | "role">): boolean {
    if (!settings) return true;
    const direct = !!notification.user_id;
    if (direct && notification.user_id !== settings.userId) return false;
    if (!direct && notification.role) {
      const category = this.categoryFor(notification.type, false);
      const followsRole = !category || category.followsRole;
      if (followsRole && !settings.hiddenTypes.includes(notification.type)
          && notification.role.toLowerCase() !== settings.role.toLowerCase()) {
        return false;
      }
    }
    return this.isTypeEnabled(notification.type, direct);
  }
}

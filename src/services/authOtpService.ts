import { getSupabase } from "./supabaseClient";
import { needsInternetMessage, networkService, offlineBlock } from "./networkService";
import { isNetworkError } from "./offline/salesOutbox";
import { toUserMessage } from "../utils/userError";

/** `retryIn`: seconds before another code can be asked for. `skipped`: nothing was sent, a recent code is still good. */
type OtpResult = { success: boolean; error?: string; retryIn?: number; skipped?: boolean };

const MS_PER_SECOND = 1000;
/** Requests running now, by email + kind: a second tap gets the same answer, not a second email. */
const inFlight = new Map<string, Promise<OtpResult>>();
/** When another code may be asked for, by email + kind (kept for the session, so leaving a screen does not reset it). */
const sendAllowedAt = new Map<string, number>();

/** Client for the auth-otp edge function. Codes are created and checked only on the server. */
export class AuthOtpService {
  private static async call(body: Record<string, unknown>, fallback: string): Promise<OtpResult> {
    const offline = await offlineBlock(body.action === "send" ? "get a code" : "check the code");
    if (offline) return { success: false, error: offline };
    try {
      const { data, error } = await getSupabase().functions.invoke("auth-otp", { body });
      if (error) {
        // The server's own reply (for example "try again in 12 minutes") is shown as it is.
        const context = (error as { context?: { json?: () => Promise<unknown> } }).context;
        const reply = (await context?.json?.().catch(() => null)) as { error?: unknown; retryIn?: unknown } | null;
        if (typeof reply?.error === "string" && reply.error) {
          return { success: false, error: reply.error, retryIn: typeof reply.retryIn === "number" ? reply.retryIn : undefined };
        }
        throw error;
      }
      if (data !== null && typeof data === "object" && typeof data.success !== "boolean") {
        return { success: false, error: fallback };
      }
      const retryIn = typeof data?.retryIn === "number" ? data.retryIn : undefined;
      return data?.success
        ? { success: true, retryIn }
        : { success: false, error: data?.error || fallback, retryIn };
    } catch (err) {
      console.error(`[AuthOtpService] ${body.action} failed:`, err);
      // Only say "offline" when a fresh check agrees; a server hiccup is not a lost connection.
      if (isNetworkError(err) && !(await networkService.confirmOnline())) {
        return { success: false, error: needsInternetMessage("do that") };
      }
      return { success: false, error: toUserMessage(err, fallback) };
    }
  }

  /** Asks for a code at most once at a time, and not again while the last one is still good. */
  private static async send(type: "signup" | "password_reset", email: string, name?: string): Promise<OtpResult> {
    const key = `${type}:${email.trim().toLowerCase()}`;
    const running = inFlight.get(key);
    if (running) return running;
    const waitMs = (sendAllowedAt.get(key) ?? 0) - Date.now();
    if (waitMs > 0) return { success: true, skipped: true, retryIn: Math.ceil(waitMs / MS_PER_SECOND) };

    const request = this.call({ action: "send", type, email, name }, "Could not send the code. Try again.");
    inFlight.set(key, request);
    try {
      const result = await request;
      if (result.success && result.retryIn) sendAllowedAt.set(key, Date.now() + result.retryIn * MS_PER_SECOND);
      return result;
    } finally {
      inFlight.delete(key);
    }
  }

  static sendSignupCode(email: string, name?: string) {
    return this.send("signup", email, name);
  }

  static sendPasswordResetCode(email: string) {
    return this.send("password_reset", email);
  }

  static verifySignupCode(email: string, code: string) {
    return this.call({ action: "verify_signup", email, code }, "Invalid or expired verification code.");
  }

  static verifyPasswordResetCode(email: string, code: string) {
    return this.call({ action: "verify_reset", email, code }, "Invalid or expired recovery code.");
  }

  /**
   * True when another account already has this phone (owner's rule, 2026-12-12: the sign-up stops
   * and says so; nothing is saved). The database refuses it too (handle_new_user, 20261231034).
   */
  static async phoneTaken(email: string, phone: string): Promise<{ taken: boolean; error?: string }> {
    const offline = await offlineBlock("check the phone number");
    if (offline) return { taken: false, error: offline };
    try {
      const { data, error } = await getSupabase().functions.invoke("auth-otp", { body: { action: "phone_check", email, phone } });
      if (error) throw error;
      return { taken: data?.taken === true };
    } catch (err) {
      console.error("[AuthOtpService] phone_check failed:", err);
      return { taken: false, error: toUserMessage(err, "Could not check the phone number. Try again.") };
    }
  }

  static resetPassword(email: string, code: string, password: string) {
    return this.call({ action: "reset_password", email, code, password }, "Failed to update password. Please try again.");
  }
}

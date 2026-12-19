# Quieter notifications: Ring, Sound, Quiet

Date: 2026-12-19. Status: approved by the owner, not built. Part 1 of 2 (part 2:
`2026-12-19-whatsapp-auto-sending-design.md`).

## Why

Phones sound too often and several sound at once. Every notification row is pushed with sound
to every phone it is for (`trg_push_new_notification` -> `send-fcm`), with no grouping, no
spacing and no "list only" level. Example: one big sale that leaves 6 products low makes 6
separate notifications and 6 sounds (`src/stores/inventoryStore.ts`, one
`createInventoryAlert` per product). Staff start ignoring sounds, so the alerts that matter get
missed.

Success: a busy shop hears one sound where it used to hear many, ringing alerts still ring, and
nothing is lost from the bell list.

## What exists today (checked in code)

- Types and categories: `fn_notification_catalog()` (13 categories, `account` locked).
- Per-person on/off per category: `notification_preferences` (business_id, user_id, category,
  enabled), RPCs `get_my_notification_settings` / `set_my_notification_setting`, screen
  `src/components/NotificationSettingsPanel.tsx`, client filter
  `src/services/notifications/notificationPreferences.ts`.
- Who gets a push: `fn_notification_recipients` (applies role + settings).
- Ringing (loud until accepted, native Android `RingAlarm` service): decided by
  `fn_ringing_alert_target(type, title, direct)` (latest in
  `20261204007_platform_payments_website.sql`): shift reminders, a rider's own new delivery, new
  online order, online payment needs checking, delivery not completed. Escalation cron
  `escalate_unaccepted_alerts`.
- Sound: `send-fcm` sends a normal FCM notification on channel `tone_<tone>`; in-app/web path
  `pushNotificationService.handleIncomingPush` vibrates and shows a browser notification.

## Goals

1. Three levels for every notification type:
   - **Ring**: unchanged rules (`fn_ringing_alert_target`). Not changeable by anyone here.
   - **Sound**: a normal push with the person's tone.
   - **Quiet**: saved and shown in the bell list (and the badge count), no push, no sound,
     no vibration.
2. Defaults (by type):
   - Sound: Purchase Approval, Stock Almost Finished, Out Of Stock, Supplier Bill Due,
     Debt Due Reminder, Credit Sale, Delivery Assigned, Online Store (non-ringing ones),
     Low Cash Balance, Alert Not Accepted, Business Announcement, Custom Notification,
     Schedule Reminder / Scheduled Reminder (when not ringing), Role Invitation.
   - Quiet: Payment Received, Delivery Completed, Stock Transfer, Reorder Suggestion,
     Sales Summary, Daily/Weekly/Monthly Report, AI Business Insight, AI Recommendation,
     AI Risk Alert, Account Activity, System Update.
   - Any type not in the catalog: Sound (a missed alert costs more than an extra one).
3. **Owner sets the level for the whole business** per type (Sound or Quiet). Permission:
   `settings.update`, checked in the RPC.
4. **Each person can lower their own** per category: Sound -> Quiet -> Off (Off = today's
   switched-off). A person can never raise above the business level, and can't lower Ring or
   the locked `account` category below Quiet.
5. **Fewer sounds at once** (server side, `send-fcm`):
   - **Grouping:** if a push of the same type already went to the same person in the last
     2 minutes, the new one is sent silently and replaces the earlier tray entry (Android
     `tag` = type, iOS `thread-id`), with a combined text such as "5 stock alerts" taken
     from a count of those rows.
   - **Spacing:** a device makes at most one sound every 30 seconds; a push inside that gap
     is delivered silently (still visible in the tray). Track `last_sound_at` per device
     token row.
   - Ringing alerts are exempt from both, but if two ring on one phone at the same time the
     phone rings once and the ringing screen shows the next one after Accept (one at a time).
6. **Fix noisy sources:** stock alerts after one sale / stock change become one notification
   listing the products ("3 products running low: Sugar, Milk, Bread"), not one per product
   (`inventoryStore.ts` both loops).
7. The app open on screen (web, desktop, phone) follows the same level: Quiet rows appear in
   the list with no vibration or browser notification.

## Non-goals

- No change to which alerts ring, and no way to make a type ring.
- No quiet hours / do-not-disturb schedule (can come later).
- No change to who receives what (roles, permissions, `fn_notification_recipients` audience).

## Anti-goals

- A ringing alert ever being muted, grouped away or delayed.
- Anything disappearing from the bell list.
- Two places deciding the level: the database decides; `send-fcm` and the app only read it.

## Approaches considered

1. **Levels in the database, read by `send-fcm` (chosen).** One source of truth, works with the
   app closed, matches how settings and ringing are decided today.
2. Levels only in the app: can't silence pushes when the app is closed. Rejected.
3. Delay and batch pushes (digest every N minutes): quieter but late; a debt due or approval
   arriving minutes late is worse than one extra sound. Rejected in favour of "first one sounds,
   the rest in the window are silent".

## Data (builder's detail, within these rules)

- Add a default level to the catalog (`fn_notification_catalog` gains `default_level`).
- New table for business overrides: `notification_type_levels (business_id, type, level)`,
  RLS + GRANT to `authenticated` (permission rule), writes via RPC checking `settings.update`.
- `notification_preferences` gains `level` (sound | quiet | off); `enabled` stays in step for
  old clients (off <-> enabled = false) until they update.
- One function returns the effective level for (business, user, type, title, direct):
  ring if `fn_ringing_alert_target` says so, else the lower of business level and person level.
  `fn_notification_recipients` keeps its job; `send-fcm` asks for the level per recipient.
- `device_fcm_tokens.last_sound_at` for spacing.
- Android: a silent channel (no sound, low importance) for silent deliveries. This needs a new
  app build; until phones update, they get the sound channel (no worse than today).

## Screens

`NotificationSettingsPanel.tsx`:
- **For everyone in this business** (only with `settings.update`): each type with a
  `Segmented` Sound / Quiet. Ring types shown as "Rings until accepted", not changeable.
- **For me**: each category with `Segmented` Sound / Quiet / Off, capped by the business level.
- Short plain text only (UI style rule). Shared components only (component rule).

## Done means

- Migration applied on test, `bash scripts/check-live-grants.sh` clean,
  `supabase/tests/permissions/permissions_test.sh` passes (new table + RPC).
- `send-fcm` redeployed on test.
- On a test phone: a 6-product low-stock sale gives one notification with one sound; a Quiet
  type shows in the bell with no sound; a ringing online order still rings.
- Docs updated (user guide 10.2 Notifications, public user guide Notifications, generated
  reference), PDFs rebuilt; To finish steps written.

## Left to the builder

Exact SQL names, the combined-text wording per type, how the ringing screen shows "next one",
and the migration number.

# Notification Sounds

Each file is one tone in the app's tone picker (`src/services/notifications/notificationTone.ts`).
The app never shows the raw file names.

| File | Display name |
|------|-------------|
| `notification1.mp3` | Default |
| `notification2.mp3` | Chime |
| `notification3.mp3` | Ding |
| `notification5.mp3` | Bell |
| `notification6.mp3` | Alert |
| `notification9.mp3` | Marimba |

The browser and desktop app play `/sounds/<file>` directly.

For Android:
1. Update the files here (keep the names). A new name also goes in `notificationTone.ts` and in
   `supabase/functions/send-fcm/index.ts`.
2. Run `npm run sounds:sync` to copy them into `android/app/src/main/res/raw/`.
3. Run `npm run android` (or `npx cap sync android`) to rebuild the app.

On Android 8+ a channel's sound is fixed when the channel is first made. To change what a tone
sounds like, ship it under a new file name.

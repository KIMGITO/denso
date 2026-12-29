# YouTube uploads by computer: Google Cloud set-up and the API audit

Date: 2026-12-29. For the owner. Design: `docs/superpowers/specs/2026-12-29-howto-videos-design.md`.

The how-to videos are uploaded by hand in YouTube Studio for now. Videos uploaded by computer
(YouTube Data API) from a Google Cloud project that has not passed YouTube's API audit are locked
**private**, and can't be made public, even in Studio. Once the audit passes, updated videos can be
uploaded by the computer. The audit is free; Google usually answers within a few weeks and may ask
for changes.

## 1. Google Cloud project (about 15 minutes)

1. Sign in at https://console.cloud.google.com with the Google account that owns the YouTube channel.
2. Create a project, for example `denso-youtube`.
3. APIs & Services > Library: enable **YouTube Data API v3**.
4. APIs & Services > OAuth consent screen: user type **External**, app name `Denso how-to uploads`,
   support email and developer email your own, scope `https://www.googleapis.com/auth/youtube.upload`.
   Add yourself as a test user.
5. APIs & Services > Credentials > Create credentials > OAuth client ID > **Desktop app**. Download
   the JSON and save it as `~/denso-secrets/shared/youtube-oauth-client.json` (file mode 600). Add a
   line for it in `~/denso-secrets/README.txt`.

The first upload by computer opens a browser once for you to allow it; the refresh token it gets is
saved as `~/denso-secrets/shared/youtube-refresh-token.txt`. After either file is made, run
`bash ~/denso-secrets/save-locked-copy.sh` and put the new `~/denso-secrets-<date>.tar.age` off the
computer.

## 2. The audit request

Form: https://support.google.com/youtube/contact/yt_api_form (choose the audit / quota extension form).
Answers to give, all true for this use:

| Question | Answer |
|---|---|
| What the app does | Uploads our own how-to videos for our own shop software to our own channel |
| Who uses it | Only the channel owner, from one computer |
| Channels | One: the Denso channel |
| Uploads | About 5 a month (updated videos when a screen changes) |
| Data kept | None. No other users' data is read or stored |
| Scope | `youtube.upload` only |
| Quota | The default 10,000 units a day is enough (an upload costs about 1,600) |

## 3. After the audit passes

Ask Claude to add the upload step to the video tool (`~/Projects/denso-ads/howto/`), using the two
files above. Until then, upload in YouTube Studio with `howto/upload/youtube-details.md`.

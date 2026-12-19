import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getFcmAccess, ringMessage, sendFcm } from '../shared/fcm.ts';
import { matchesAnySecret } from '../shared/guard.ts';
import { groupedTitle, planPush, type Level } from './pushPlan.ts';

// The tones the app ships (src/services/notifications/notificationTone.ts).
const TONES = ['notification1', 'notification2', 'notification3', 'notification5', 'notification6', 'notification9'];

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  // Handle CORS Preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // Only backend callers may push: the notifications webhook and other functions.
  // The webhook must send the service role key or the FCM_WEBHOOK_SECRET value as a bearer token.
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!matchesAnySecret(bearer, [Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), Deno.env.get('FCM_WEBHOOK_SECRET')])) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await req.json();

    // Support both direct client invocations and database webhooks
    const isDirectInvoke = body.notification !== undefined;
    const notificationPayload = isDirectInvoke ? body.notification : body.record;
    const targetPayload = isDirectInvoke ? body.target : body.record;

    const title = notificationPayload?.title;
    const messageText = isDirectInvoke ? notificationPayload?.body : notificationPayload?.message;
    const type = isDirectInvoke ? notificationPayload?.data?.type : notificationPayload?.type;
    const notificationId = notificationPayload?.id || notificationPayload?.notification_id || null;

    // 1. Initialize Supabase Client
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // 2. Fetch device tokens (including the per-device sound tone)
    let query = supabaseClient.from('device_fcm_tokens').select('device_token, user_id, id, sound, last_sound_at');

    // Pushes stay inside the notification's own business; there is no all-devices fallback.
    const businessId = targetPayload?.business_id || notificationPayload?.business_id || null;

    // The database applies each person's notification settings and role. For a saved
    // notification it also gives each person's level (ring/sound/quiet/off) and how many of the
    // same type they got in the last 2 minutes (fn_notification_push_plan).
    const plan = new Map<string, { level: Level; recentSameType: number }>();
    let recipients: string[] = [];
    if (!isDirectInvoke && notificationId) {
      const { data: rows, error: planError } = await supabaseClient.rpc('fn_notification_push_plan', {
        p_notification_id: notificationId,
      });
      if (planError) throw planError;
      for (const r of (rows ?? []) as { user_id: string; level: Level; recent_same_type: number }[]) {
        plan.set(r.user_id, { level: r.level, recentSameType: r.recent_same_type });
        recipients.push(r.user_id);
      }
    } else {
      const { data, error: recipientsError } = await supabaseClient.rpc('fn_notification_recipients', {
        p_business_id: businessId,
        p_user_id: targetPayload?.user_id ?? null,
        p_role: targetPayload?.role ?? null,
        p_type: type ?? '',
      });
      if (recipientsError) throw recipientsError;
      recipients = data ?? [];
    }
    query = query.in('user_id', recipients ?? []);

    const { data: tokens, error: tokensError } = await query;

    if (tokensError || !tokens || tokens.length === 0) {
      console.warn(`[send-fcm] PUSH_SEND no device tokens for ${(recipients ?? []).length} recipient(s), type=${type}`);

      // Nobody has a phone registered: say so, instead of leaving it pending forever.
      // (The status enum is pending | delivered | failed.)
      if (notificationId) {
        await supabaseClient
          .from('notifications')
          .update({ status: 'failed', sent_at: new Date().toISOString() })
          .eq('id', notificationId);
      }

      return new Response(JSON.stringify({ message: "No tokens found" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    // 3. Sign in to FCM
    const access = await getFcmAccess();

    // Alerts that ring go as data-only messages, so the app's own service rings them.
    const ring = !isDirectInvoke && targetPayload?.ring === true && !!notificationId;
    let recordPayload: Record<string, unknown> = {};
    try {
      const raw = targetPayload?.payload;
      recordPayload = typeof raw === 'string' ? JSON.parse(raw) : (raw || {});
    } catch {
      recordPayload = {};
    }

    // 4. Send to each device, tracking failures for token cleanup
    const sendPromises = tokens.map(async ({ device_token: token, user_id: tokenUserId, id: tokenRowId, sound: tokenSound, last_sound_at: lastSoundAt }) => {
      // Ringing rows ring as before. Everything else follows the person's level: quiet/off send
      // nothing (it is in their list), repeats and sounds within 30 s arrive silently.
      const mine = plan.get(tokenUserId);
      const action = ring ? 'ring' : !mine ? 'sound' : planPush({
        level: mine.level === 'ring' ? 'sound' : mine.level,
        recentSameType: mine.recentSameType,
        lastSoundAt: lastSoundAt ?? null,
        now: Date.now(),
      });
      if (action === 'skip') return { success: true, skipped: true, error: undefined, tokenRowId, tokenUserId };
      const silent = action === 'silent';
      const shownTitle = groupedTitle(title || 'New Notification', silent ? (mine?.recentSameType ?? 0) : 0);
      // Per-device tone, stored as "notification2.mp3". A phone may still hold one that was removed.
      const saved = String(tokenSound || '').replace(/\.mp3$/i, '');
      const androidSound = TONES.includes(saved) ? saved : 'notification1';
      const apnsSound = `${androidSound}.mp3`;

      const message = ring
        ? ringMessage(token, {
            id: notificationId,
            title: title || 'Alert',
            body: messageText || '',
            actionTarget: targetPayload?.action_target || 'none',
            type: type || '',
            businessId: businessId || '',
            scheduleId: type === 'Schedule Reminder' ? String(recordPayload.schedule_id || '') : '',
            occurrence: type === 'Schedule Reminder' ? String(recordPayload.shift_date || '') : '',
            startTime: type === 'Schedule Reminder' ? String(recordPayload.start_time || '') : '',
          })
        : {
            token,
            notification: {
              title: shownTitle,
              body: messageText || "You have a new message.",
            },
            // `sound` is what Android 7 and older use: the bundled raw resource name.
            // iOS uses the sound filename in the app bundle.
            android: {
              notification: {
                // Silent ones use the "quiet" channel (no sound). A build without it falls
                // back to the manifest's default channel, so the alert still arrives.
                ...(silent ? {} : { sound: androidSound }),
                // Android 8+ takes the sound from the channel. A build without this channel
                // falls back to the manifest's "default" one.
                channel_id: silent ? 'quiet' : `tone_${androidSound}`,
                // A newer alert of the same type replaces the older one in the tray.
                tag: type || undefined,
                // The milk-glass status-bar icon and the app's amber.
                icon: 'ic_stat_denso',
                color: '#F59E0B',
              },
            },
            apns: {
              payload: {
                aps: {
                  ...(silent ? {} : { sound: apnsSound }),
                  'thread-id': type || 'general',
                },
              },
            },
            data: {
              type: type || 'info',
              notification_id: notificationId || '',
              priority: targetPayload?.priority || 'medium',
              action_type: targetPayload?.action_type || 'navigate',
              action_target: targetPayload?.action_target || 'none',
            },
          };

      const result = await sendFcm(access, message);
      if (!result.ok && result.staleToken) {
        // FCM no longer knows this token (app uninstalled or data cleared).
        console.warn(`[send-fcm] PUSH_SEND removing stale token row ${tokenRowId}`);
        await supabaseClient.from('device_fcm_tokens').delete().eq('id', tokenRowId);
      }
      if (!result.ok) console.error(`[send-fcm] PUSH_SEND failed for token row ${tokenRowId}: ${result.error}`);
      if (result.ok && action === 'sound') {
        await supabaseClient.from('device_fcm_tokens')
          .update({ last_sound_at: new Date().toISOString() }).eq('id', tokenRowId);
      }
      return { success: result.ok, skipped: false, error: result.error, tokenRowId, tokenUserId };
    });

    const results = await Promise.all(sendPromises);
    const successfulSends = results.filter((r) => r.success && !r.skipped).length;
    // Every phone skipped (quiet/off): it is in the list, which is where it belongs.
    const allSkipped = results.length > 0 && results.every((r) => r.skipped);
    console.log(`[send-fcm] PUSH_SEND type=${type} ring=${ring} accepted=${successfulSends}/${results.length}`);

    // 8. ACTUALIZE DELIVERY: update the notification's delivery status
    //    pending -> sent (FCM accepted) with sent_at timestamp
    if (notificationId) {
      await supabaseClient
        .from('notifications')
        .update({
          // "delivered" here means FCM accepted it for at least one phone.
          status: successfulSends > 0 || allSkipped ? 'delivered' : 'failed',
          sent_at: new Date().toISOString(),
          delivered_at: successfulSends > 0 ? new Date().toISOString() : undefined,
        })
        .eq('id', notificationId);
    }

    return new Response(
      JSON.stringify({
        success: true,
        sent: successfulSends,
        failed: results.length - successfulSends,
        // Row ids and errors only: device tokens never leave the server.
        results: results.map(({ success, error, tokenRowId }) => ({ success, error, tokenRowId })),
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error: any) {
    console.error("[send-fcm] FATAL ERROR:", error.message);
    return new Response(JSON.stringify({ error: 'Failed to send notification.' }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
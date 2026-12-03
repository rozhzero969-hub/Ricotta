# Ricotta Assistant WhatsApp supplier orders (draft)

The tested code in this PR prepares an offline preview, not a delivery. It is not connected to chat, cron, Supabase data, or WhatsApp. The current test sender and manual WhatsApp queue do not change.

## On-demand order

When the authenticated owner types an exact, explicit send command in Ricotta Assistant's direct composer, use a dedicated server route, not the model's tool calls, repeated chat text, stored memories, reminders, or supplier replies. Bind the command to the currently displayed draft and revision. If local synchronization is pending, versions differ, or any item or unit has changed, stop without sending. Do not add inferred quantities, reinterpret a manual order as a schedule, or fall through to the test sender. Once enabled and authorized, a matching, already reviewed order need not open WhatsApp or require an additional WhatsApp tap.

## Scheduled order

Use a separate schedule type alongside the existing review-only routines. Keep each new schedule off until the owner enables it for one opted-in supplier, at specific Erbil days and times, with fixed item IDs, units, and quantities that they approved. Show the next run and make Pause prominent. Changes to the recipient, template, timing or quantities require another approval. Missed runs should skip rather than send late; the preview permits only a small clock window, with a stable per-supplier occurrence key across repeated ticks. Don't turn existing draft-only schedules on. Don't silently switch a schedule to recommended quantities or live stock-based replenishment.

## Requirements before allowing live sending

- Verify the sender in Meta's WhatsApp Business Platform. If the operator wants to reuse a regular personal number, check the desired Business app/Cloud API onboarding before moving the number; don't automate regular WhatsApp Web. Never import unrelated conversations.
- Record supplier opt-in tied to the exact normalized number. Respect opt-outs; a changed number is not automatically approved. Register and verify an approved order template and its language. Production configuration and supplier pilot approval are separate from the existing test-number secrets.
- Use a global server flag, off by default, and service-role-only persistence. Check the server flag, authority, schedule revision, consent, approved template, and catalog again immediately before the durable claim. Give users a visible per-trigger audit trail.
- Claim dispatches transactionally before calling Meta. A stable preview key is not a substitute for a database unique claim. Design duplicate detection across manual and scheduled sends targeting the same purchase; a new browser session or schedule revision must not bypass the duplicate guard.
- Never automatically retry an uncertain provider response. Use the provider message ID and authenticated delivery webhooks to distinguish accepted, delivered and failed. Report uncertain or skipped sends to the operator, and don't clear the order or write normal History merely because a link opened or a preview was generated.
- Test both paths with fake transport and concurrently repeated ticks before a pilot. The GitHub Pages build alone won't deploy a Supabase migration, Edge Function or runtime sender config.

Official references: [WhatsApp Business Messaging Policy](https://business.whatsapp.com/policy) and [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview).

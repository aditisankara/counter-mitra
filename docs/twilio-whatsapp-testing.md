# Twilio WhatsApp nudges: status and test guide

## Current status

**Built, and off until the Twilio settings below are added.** Every evening the server
compares mandi rates with what they were when the owner set each price
(`server/alerts`). When one has risen enough it sends a phone notification, a WhatsApp
message, or both. The owner turns these on in **Owner → Settings → Price alerts**,
which also has **Send a test alert**.

- The Node server keeps alert settings in `data/alerts.json` (set `ALERTS_FILE` to move
  it). The Cloudflare Worker keeps them in KV and runs from a cron trigger.
- Only numbers listed in `TWILIO_WHATSAPP_TO` are ever messaged (separate several with
  commas). The site is public, so without this a stranger could message anyone.
- Each rise is sent once, and again only if the rate climbs by as much again. A message
  that fails is tried again the next evening.
- Automated tests use a fake Twilio. No real message has been sent yet.

## Credentials

Keep these values in the backend `.env` file only. Never expose them through a
`VITE_` variable or commit them to Git.

```dotenv
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_WHATSAPP_FROM=whatsapp:+14155238886
TWILIO_WHATSAPP_TO=whatsapp:+91xxxxxxxxxx
```

- `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` come from the Twilio Console.
- `TWILIO_WHATSAPP_FROM` is the Sandbox sender while testing. Confirm the number
  shown in your own Twilio Console instead of assuming the example is permanent.
- `TWILIO_WHATSAPP_TO` is the owner's WhatsApp number in E.164 format, prefixed
  with `whatsapp:`.
- Production, business-initiated nudges will also need an approved WhatsApp
  sender and an approved Content Template SID, set as `TWILIO_WHATSAPP_CONTENT_SID`. The
  template needs two variables: `{{1}}` is the headline and `{{2}}` the details.

For a hackathon demo, an Account SID plus Auth Token is the simplest setup. A
restricted Twilio API key is preferable for a production deployment.

## Prepare the Twilio test recipient

1. Create or sign in to a Twilio account.
2. Open **Try WhatsApp** and activate the WhatsApp testing environment/Sandbox.
3. From the owner's phone, scan Twilio's QR code or send the displayed
   `join <sandbox-code>` message to the displayed Sandbox number.
4. Wait for Twilio's confirmation reply.
5. Copy `.env.example` to `.env`, then add the four variables above.

Only phone numbers that joined your Sandbox can receive Sandbox messages. A
Sandbox membership may expire, so rejoin if a previously working demo starts
returning recipient errors.

## Test procedure

### 1. Configuration check

Start the app:

```powershell
npm run dev:all
```

Check `http://localhost:8787/api/health`. The implemented version should report
WhatsApp as configured without returning any credential values.

Expected result: `engines.whatsapp.configured` is `true`.

### 2. Safe test-message check

Use the implementation's test-send action or backend test endpoint to send a
fixed message to `TWILIO_WHATSAPP_TO`.

Expected result:

- the phone receives exactly one WhatsApp message;
- the backend returns a Twilio Message SID and a queued/sent status;
- no Account SID, token, or full phone number appears in browser logs;
- repeated clicks are deduplicated or rate-limited.

### 3. Real nudge check

1. Configure the owner's mandi state in Owner mode.
2. Seed or fetch a mandi-price increase above the configured nudge threshold.
3. Run the nudge evaluation/send action.
4. Confirm that Owner mode still shows the local alert.
5. Confirm that WhatsApp receives one concise alert containing the item name,
   movement percentage, data date, and a prompt to review—not an automatic
   retail-price change.
6. Run the evaluator again without changing the source data.

Expected result: the second run does not send a duplicate. Dismissing the local
nudge should not silently send or delete a WhatsApp message.

### 4. Failure checks

Verify each of these before the demo:

| Test | Expected behavior |
|---|---|
| Missing Twilio credentials | App starts; WhatsApp sending is disabled with a clear server-side reason. |
| Recipient has not joined Sandbox | Send fails visibly; local Owner-mode nudge still works. |
| Twilio timeout or outage | Request times out; nudge is retained for retry and is not marked delivered. |
| Same nudge evaluated twice | At most one WhatsApp message is sent for the same item and source-price event. |
| Token entered in a browser variable | Test must fail review; secrets must remain backend-only. |

## WhatsApp rule that affects nudges

An owner message to the Sandbox opens a 24-hour customer-service window. Within
that window, free-form replies are allowed. A proactive nudge sent outside that
window generally needs an approved WhatsApp content template; it cannot be sent
as arbitrary free-form text. With `TWILIO_WHATSAPP_CONTENT_SID` set, the template is
used; without it, a plain message is sent, which only works inside the window.

Twilio's official references:

- [WhatsApp quickstart](https://www.twilio.com/docs/whatsapp/quickstart)
- [Test with the WhatsApp Sandbox](https://www.twilio.com/docs/whatsapp/sandbox)
- [WhatsApp customer-service window](https://www.twilio.com/docs/whatsapp/key-concepts)

## Still missing

- delivery receipts from Twilio (a message counts as sent when Twilio accepts it);
- retrying sooner than the next evening;
- letting any owner confirm their own number, instead of the server's list.

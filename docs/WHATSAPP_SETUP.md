# WhatsApp Business Cloud API setup (Mart)

Follow these steps **before** turning on invoice / marketing messages in Mart. You keep chatting on the **WhatsApp Business phone app** (coexistence) while the server sends templates via Cloud API.

Expected time: 1–7 days (mostly business verification + template review).

## 1. Meta Business portfolio

1. Open [business.facebook.com](https://business.facebook.com) with a personal Facebook account.
2. Create a **Business portfolio** using your shop’s legal / trading name.
3. Start **Business verification** (Settings → Business info → Verification). Upload address / GST / bank docs as requested.
4. Until verification finishes you can test with Meta’s test numbers; production volume needs a verified business.

## 2. WhatsApp Business Account + coexistence

1. In Business Manager → **Accounts → WhatsApp accounts**, create or open your **WhatsApp Business Account (WABA)**.
2. Go to [developers.facebook.com](https://developers.facebook.com) → **My Apps** → **Create App** → type **Business**.
3. Add the **WhatsApp** product to the app.
4. Open **WhatsApp → API Setup** and start **phone number** onboarding.
5. Choose the path that **keeps WhatsApp Business app on the phone** (**coexistence / companion**). Do **not** pick “API-only / migrate away from the app” unless you intend to stop using the phone app.
6. Complete the OTP on the handset that already has WhatsApp Business for your shop number.
7. Copy and save:
   - **Phone number ID**
   - **WhatsApp Business Account ID**
   - Temporary access token (dev only)

Confirm that customer chats still appear in the Business app after onboarding.

## 3. Permanent System User token

Temporary tokens expire. For production:

1. Business Settings → **Users → System users** → create an **Admin** system user.
2. Assign assets: your **WhatsApp account** and the **Meta app**.
3. Generate a token with:
   - `whatsapp_business_messaging`
   - `whatsapp_business_management`
4. Put the token only in server secrets (never in POS, git, or the admin browser).

Mart env vars (see `central-backend/.env.example`):

```bash
WHATSAPP_ACCESS_TOKEN=...
WHATSAPP_PHONE_NUMBER_ID=...
WHATSAPP_WABA_ID=...
WHATSAPP_WEBHOOK_VERIFY_TOKEN=pick-a-long-random-string
WHATSAPP_APP_SECRET=from-meta-app-settings
WHATSAPP_DEFAULT_COUNTRY_CODE=91
```

## 4. Message templates

In **WhatsApp Manager → Message templates**, create and submit:

| Name (example) | Category | Use in Mart |
|----------------|----------|-------------|
| `invoice_receipt` | **Utility** | Auto bill after sale |
| `festival_offer` | **Marketing** | Broadcast to opted-in customers |

Suggested Utility body (variables `{{1}}`…`{{4}}`):

> Hi {{1}}, thanks for shopping at {{2}}. Invoice {{3}}, amount Rs {{4}}. Reply if you need help.

Suggested Marketing body:

> Hi {{1}}, {{2}} wishes you Happy {{3}}! Offer: {{4}}. Reply STOP to opt out.

Tips:

- Use your real shop name; avoid ALL CAPS and misleading discounts.
- One template per language (English / Hindi / Marathi as needed).
- Do **not** use Utility templates for festive ads — Meta can restrict the number.
- Wait until status is **Approved** before enabling features in Mart.

## 5. Webhook (delivery + STOP)

In the Meta app → WhatsApp → **Configuration**:

1. Callback URL: `https://<your-api-host>/api/v1/whatsapp/webhook`
2. Verify token: same as `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
3. Subscribe to **messages** (includes status updates)

Mart uses inbound text containing `STOP` / `UNSUBSCRIBE` / `CANCEL` to clear customer WhatsApp opt-in.

## 6. Opt-in at the counter

For marketing / festive “send to all”, customers must opt in.

- At POS / Customers: check **WhatsApp bills & offers**.
- Mart stores `whatsappOptIn` on the customer and only broadcasts to opted-in mobiles.
- Honor STOP replies automatically.

## 7. Go-live checklist

1. [ ] Business verification submitted / approved  
2. [ ] Coexistence active; phone app still works  
3. [ ] System User token in server env  
4. [ ] Utility + Marketing templates **Approved**  
5. [ ] Webhook verified (green in Meta)  
6. [ ] Manual test send from Meta API Setup to your phone  
7. [ ] In Mart Admin → WhatsApp: enable invoice template name + shop display name  
8. [ ] Send a test direct message, then a tiny broadcast to yourself  

## 8. Quality and cost

- Meta charges per **conversation** (category and country based).
- New numbers have low daily limits; quality rating rises with good engagement.
- Blocks / spam reports lower quality and can pause marketing.
- Start with invoice Utility only; run festive blasts after you have real opt-ins and High quality.

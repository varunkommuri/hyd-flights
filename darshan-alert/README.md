# Ram Mandir darshan slot alert

A browser script for https://online.srjbtkshetra.org. It checks darshan and aarti slots from your own logged-in tab and alerts your phone when one has room for your group. You do the booking. It never handles your OTP and never books.

## Set up
1. On a computer, install the [Tampermonkey](https://www.tampermonkey.net/) browser extension. In Chrome, also turn on "Allow User Scripts" in the extension's details.
2. In Tampermonkey, choose **Create a new script**, replace everything with the contents of `darshan-alert.user.js`, and save.
3. Open the booking site. A **Darshan slot alert** box appears at the bottom right.
4. **Phone push:** install the **ntfy** app and subscribe to the topic shown in the box. Anyone who knows the topic can read the alerts, so keep it private.
5. **WhatsApp (optional):** get a personal API key from [CallMeBot](https://www.callmebot.com/blog/free-api-whatsapp-messages/), then enter your number and the key. This is a free third-party service that sees your number and the alert text.
6. Press **Send test** and check your phone.
7. Log in to the site, set dates, people and types, and press **Start watching**.

## Limits
- It only watches while the computer is awake, the tab is open and you are logged in.
- The site logs you out after about 15 minutes without activity. The script does not get around this. It alerts you to log in again, then carries on by itself.
- The one-time reminder is delivered by ntfy, so it works with the computer off.
- The site says Tatkal darshan is available daily from 6:00 AM, and Tatkal aarti opens 12 hours before the aarti.
- If the site changes, checks fail and you get a "has a problem" alert after three failures.

Settings are stored in Tampermonkey, not in this repository.

Tests: `node --test darshan-alert/darshan-alert.test.cjs`

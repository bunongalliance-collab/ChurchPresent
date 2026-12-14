# ChurchPresent Live Stream Setup Guide (Windows)

This guide sets up one Windows computer to stream church services to Facebook Live from the ChurchPresent Recorder.

**Status:** The installer has not been tested yet. Test it on one computer before giving it to anyone else.

---

## What you need

- A Windows computer with internet access
- The folder with these files:
  - `Start-Relay.bat`
  - `setup-windows.ps1`
- Three values (collected in Part 1 below):
  1. Supabase Project URL
  2. Supabase anon public key
  3. The web address of the church app
- A Facebook stream key for each computer (Part 2 below)
- An account that is a church admin in the app

---

## Part 1: Shared values (already filled in)

The Supabase URL, the anon public key and the app address are already in `setup-windows.ps1`. Nothing to type here.

Only change them if the Supabase project or the app's web address changes. The file has three lines near the top:

- `$SupabaseUrl` is the Supabase Project URL.
- `$SupabaseAnonKey` is the anon public key. Never use the service_role key here.
- `$AllowedOrigins` is the app address, with no trailing slash, then `,http://localhost:5174`.

---

## Part 2: Get a Facebook stream key (for each computer)

1. Open the church's Facebook Page.
2. Click **Create** or **Live**, then choose the option to go live with streaming software. (Facebook's menu names change from time to time. Look for **Streaming software** or **Live Producer**.)
3. Copy the **Stream key**. Keep it private.

The stream key goes into the app, not into the script (see Part 4).

---

## Part 3: Install and start on a new computer

1. Copy the folder (`Start-Relay.bat` and `setup-windows.ps1`) to the computer.
2. Double-click **Start-Relay.bat**.
3. If Windows asks for permission, click **Yes**. The script will install these if they are missing:
   - Git
   - Node.js (LTS)
   - ffmpeg
4. The script downloads the ChurchPresent code into `C:\Users\<you>\ChurchPresent`.
5. It writes the Supabase values to `relay\.env`.
6. It installs the relay's packages and starts it.
7. Wait for the message **"Relay starting. Keep this window open during the service."**

Leave this window open during the service. Closing it stops the relay.

If the script stops with an error:
- Read the message in red.
- Restart the computer, then double-click `Start-Relay.bat` again.
- If it still fails, send the red error message.

---

## Part 4: Connect the app to the relay (for each computer)

1. Open the church app address in a browser on that computer.
2. Sign in with an admin account.
3. Go to the **Recorder** page.
4. In the **Facebook live** box, paste the stream key from Part 2.
5. Save it.
6. Check the sermon title box (optional). It names the recording file only. It does not go to Facebook.
7. Click **Go live**.
8. Check the Page name in the confirm step, then click the confirm button.

When the stream is live, a red **LIVE** badge with a timer appears.

To stop, press **Stop** in the Recorder. The stream ends.

---

## Part 5: Rules and limits

- Only signed-in church admins can go live. Other users see a message.
- The stream key must be entered on each computer. It is not shared between computers.
- The Facebook post title, viewer count and share link are not included yet. Set the title on Facebook by hand.
- The relay must be running before going live. If it is closed, the app says so and keeps recording locally.
- The computer must stay on, awake and connected to the internet during the service.

---

## Part 6: Quick checklist

- [ ] Facebook stream key ready for this computer
- [ ] `Start-Relay.bat` double-clicked; "Relay starting" is showing
- [ ] Signed in as admin in the app
- [ ] Stream key pasted in the Facebook live box
- [ ] Test stream done before the service

---

## Troubleshooting

| Problem | What to do |
|---|---|
| Script says a value must be filled in | The shared values were changed or cleared. Restore the three values in the first lines of `setup-windows.ps1`. |
| "did not install. Restart this computer" | Restart, then double-click `Start-Relay.bat` again. |
| App says "Sign in to go live" | Sign in to the app first. |
| App says "Only church admins can go live" | The account is not an admin. Ask the church admin to add it. |
| App says the relay is not running | Keep `Start-Relay.bat` open and running. |
| Stream key rejected | Copy a new stream key from Facebook and paste it again. |

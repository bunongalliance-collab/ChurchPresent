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

### The easy way: the zip from the app

1. On the Live page, open **Settings > Live stream setup** and download the Windows setup.
2. Right-click the zip and choose **Extract All**. It can't start from inside the zip.
3. Open the new **ChurchLive** folder and double-click **Start-Relay.bat**.
4. Keep the window open. It is working when it says **"Relay listening"**.

Nothing else needs installing. The steps below are the other way, with the installer script.

### The installer script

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

## Part 5: Post recordings to the Facebook Page

After Stop, a church admin taps **Post to Facebook** once. The helper program on this computer makes a smaller copy, uploads it and shows the progress on the Live page. The saved recording is never changed.

**Status:** These Facebook steps follow Meta's guide but have not been tried yet. Do them once with a short test video.

### Connect the Page (once for each church and computer)

The person doing this needs full control of the Page.

1. Go to developers.facebook.com and create an app of the **Business** type for the church. Choose the business portfolio that holds the Page.
2. In the app, add the use case **Manage everything on your Page**, with the permissions `pages_show_list`, `pages_read_engagement` and `pages_manage_posts`.
3. Switch the app to **Live**. In Development mode, only people with a role on the app can see the videos it posts.
4. In Business settings, open **System users** and add one. Assign it the app, and the Page with permission to create content.
5. Click **Generate token**. Choose the app, the longest expiry offered, and the three permissions above. Copy the key. Treat it like a password.
6. On the Live page, open **Settings > Post recordings**, paste the key and click **Connect Page**. The Page's name appears.
7. Record one minute, press Stop and tap **Post to Facebook**. Ask someone with no role on the app to check that they can see the video, then delete it on Facebook.

### Good to know

- Double-click the newest `Start-Relay.bat` first. A helper from before December 2026 can't post recordings.
- Keep the computer awake until the row says **Posted**. The page itself can be closed.
- If the internet drops or the computer restarts, the upload continues once the helper runs again.
- You can record again while a video uploads. Making the smaller copy waits until the recording stops, and everything waits while the church is live.
- Facebook takes videos up to 4 hours. It may mute music it recognises.
- Copies being uploaded are kept in the `posts` folder beside the saved settings, and removed after posting.
- To post a recording later, open **Settings > Post recordings**, click **Post a saved recording** and pick the file.
- To switch it off, click **Disconnect Page** in Settings.

### Let the AI on this computer draft the post (optional)

After Stop, Ollama can write a title and a short invitation. The app adds a list of the service with times. You read and change it, and nothing is posted until you press **Post**. The words never leave this computer before that.

1. Install Ollama from ollama.com and open it. Its icon stays beside the clock.
2. Download one model in Ollama. `qwen3.5:4b` is a good start for a computer with 8 GB of memory or more; it takes about 3 GB.
3. On the Live page, open **Settings > Post recordings** and pick it under **AI that writes the draft**. Without a pick, the newest model is used.
4. To go back to posting with one tap, pick **Off** there.

- It writes only after Stop. A recording or a live stream stops it at once and frees the memory.
- If Ollama is closed, the box still opens with the title and the list, and you type the rest.
- The first draft after opening Ollama can take a minute or more. After 3 minutes it gives up: pick a smaller model.
- Always read the draft. The AI can choose words you would not.

---

## Part 6: Get the computer ready by itself (the Sunday agent)

On the days you choose, Sunday at first, the helper opens the Live page. The page starts today's service, fills the projector, and checks the camera and sound. You press **Record**, and later Stop.

**Status:** Not tried on a church computer yet. Rehearse once before a real Sunday, with the projector, camera and mixer on.

### Set it up once

1. In Windows display settings choose **Extend these displays**, not Duplicate.
2. Put the **ChurchLive** folder where it will stay, then double-click **Install-Sunday.bat** in it. Say **Yes** when Windows asks. It does two things:
   - the helper starts when you sign in to Windows;
   - Chrome lets the church app (and no other site) open its windows, place them on the projector and fill it without a click.
3. Close Chrome completely and open it again. Chrome now says it is **managed by your organization**. That comes from those permissions.
4. Open NauBrah Live, sign in as a church admin, allow the camera and microphone, and choose them in Settings.
5. In **Settings > Sunday agent** turn on **Get this computer ready by itself**. Choose the days, the time, the slate, the recordings folder and the projector. If Chrome asks about the folder, choose **Allow on every visit**.

### Each service

1. Make the program for that date on the Program page. The agent finds it by today's date. With none for today, it uses the program open on this computer's Program page and says so in the list.
2. Turn on the computer, projector, camera and mixer, and sign in to Windows. From the set time, Chrome opens by itself. A computer turned on later opens it at sign-in, up to 4 hours after the set time.
3. Read the list on the Live page. When it says **Ready to record**, press **Record** when the service begins.

- A day that is not chosen, or it did not open? Open the Live page and press **Get ready**.
- No second screen? The slides run in a window behind the Presenter, and the recording and lower third work as usual. They move to the projector if you turn it on later.
- Chrome refuses the Downloads, Documents and Desktop folders themselves for recordings. Make a new folder inside one and choose that.
- Projector not filled? Click the projector screen once. That click does not move the slides.
- A warning never stops you from recording.
- To try it now, choose today and a time a few minutes ahead, and leave the helper running. **Opens next** under the time shows the day and time it will open.
- Only Sundays shown in Settings, with no days to pick? The helper is older: download the Windows setup again.
- Moved the ChurchLive folder? Double-click **Install-Sunday.bat** again.
- To switch it off, use the switch in Settings. **Remove-Sunday.bat** also takes away the start at sign-in and Chrome's permissions.

---

## Part 7: Control the slides from a phone with no internet

Phones and other computers on the church's Wi-Fi can move the slides even when the internet is down. The church computer gives them the remote's page itself.

**Status:** Not tried on a church computer or a real phone yet. Rehearse once before a real Sunday.

### Set it up once

1. Put the **ChurchLive** folder where it will stay, then double-click **Install-Remote.bat** in it. Say **Yes** when Windows asks. It does three things:
   - Windows lets devices on the same network reach the remote's page (port 8788), and nothing else on this computer;
   - Chrome lets the church app (and no other site) connect to the helper;
   - the helper starts when you sign in to Windows.
2. If the helper's window is not open, double-click **Start-Relay.bat**.
3. Close Chrome completely and open it again. Open the church app once with internet, so the computer keeps a copy of it.

### Each service

1. Open the slides and the Presenter view. Press **Phone remote**. If it offers **Connect**, press it once.
2. Connect the phone to the same Wi-Fi and scan the code. On a computer, type the address shown there, then the pairing code.
3. The phone says **Connected on this Wi-Fi**. On another computer, choose **Open the Presenter view** for the full view. It needs no sign-in.

- The phone says the Wi-Fi has no internet? Choose to stay connected.
- The page does not open? The phone must not be on the guest Wi-Fi. Some Wi-Fi keeps devices apart: use another router, or a phone's hotspot for both.
- The code on the computer shows the internet address? The helper is not running: double-click **Start-Relay.bat**.
- If the church has internet, the remote uses both ways at once. When one stops, the other goes on.
- Anyone with the pairing code on the same Wi-Fi can move the slides. Press **New code** to send old phones away.
- Moved the ChurchLive folder? Double-click **Install-Remote.bat** again.
- To switch it off, double-click **Remove-Remote.bat**. The remote by internet still works.

---

## Part 8: Rules and limits

- Only signed-in church admins can go live. Other users see a message.
- The stream key must be entered on each computer. It is not shared between computers.
- The Facebook post title, viewer count and share link are not included yet. Set the title on Facebook by hand.
- The relay must be running before going live. If it is closed, the app says so and keeps recording locally.
- The computer must stay on, awake and connected to the internet during the service.

---

## Part 8: Quick checklist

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
| "The helper cannot start: some of its files are not here" | Right-click the zip, choose **Extract All**, and start it from the new folder. |
| "Windows did not let node.exe run" | Use 64-bit Windows 10 or newer, and allow node.exe in the antivirus. |
| App says the relay is not running | Keep `Start-Relay.bat` open and running. |
| Stream key rejected | Copy a new stream key from Facebook and paste it again. |

# Facebook sign-in and posting verses to a Facebook Page

People sign in with Facebook, pick their church's Facebook Page once, then tap **Share to Facebook** on a verse
(Nau Brah Ndu Ngơi, or a passage slide on the Scripture page). The verse posts to the Page right away, without
opening Facebook.

You set this up **once**. Nobody else has to do anything except sign in.

> **Now (December 2026): sign-in only.** Meta won't put the Page permissions on a Facebook Login app, and a
> Business app's login needs the church to pass Meta's business verification first. So the app uses a Facebook
> Login app ("Church Tools") for sign-in, `FB_PAGE_POSTING` in `app/src/lib/facebook.ts` is `false`, sign-in asks
> only for the public profile and email, and Share to Facebook copies the verse and opens Facebook's share box.
> To bring Page posting back: verify the church as a business, use an app with the Page permissions, and set
> `FB_PAGE_POSTING` to `true`. Privacy policy and data deletion page: `/privacy.html` (`app/public/privacy.html`).

## What each person needs

- A Facebook account that is an **admin or editor of the church's Facebook Page** (Facebook calls this "Facebook
  access with full control" or "task access" with content). A follower can't post to a Page through any app.
- People who manage no Page still get a button that opens Facebook's own share box, with the verse copied so they
  can paste it.
- Facebook doesn't let apps post to personal profiles (since 2018) or to Groups (since 2024), so the app doesn't try.

## 1. Run the database file

In the Supabase SQL editor, run `supabase/facebook-pages.sql`. It adds three tables that only the server can read
(the Page tokens never reach a browser).

## 2. Create the Facebook app

1. Go to [developers.facebook.com](https://developers.facebook.com) and log in with the Facebook account that will
   own the app (yours, or the church's).
2. **My Apps > Create App.** Name it (for example "Church Tools").
3. When it asks for **use cases**, add both:
   - **Authenticate and request data from users with Facebook Login**
   - **Manage everything on your Page**
4. When it asks for a **business portfolio**, pick the church's if it has one, or skip.
5. Open **Use cases > Authentication and account creation > Customize**. Make sure `public_profile` and `email`
   show **Ready for testing** (click **Add** next to `email` if it's missing). Supabase needs the email.
6. Open **Use cases > Manage everything on your Page > Customize**. `pages_show_list` and `business_management` are
   already there. Click **Add** next to:
   - `pages_manage_posts` (post as the Page)
   - `pages_read_engagement` (Facebook requires it with `pages_manage_posts`)
7. Open **Facebook Login > Settings** (or **Use cases > Authentication > Settings**). Under **Valid OAuth Redirect
   URIs**, paste the callback address from Supabase (step 3 below shows where to copy it). It looks like
   `https://<your-project>.supabase.co/auth/v1/callback`. Save.
8. Open **App settings > Basic**. Copy the **App ID**, and click **Show** next to **App Secret** and copy it. While
   you're here, fill in **Privacy Policy URL**, **App icon** and **Category**; Facebook needs them before review.

## 3. Turn on Facebook in Supabase

1. Supabase dashboard > **Authentication > Sign In / Providers > Facebook**.
2. Copy the **Callback URL** shown there into Facebook (step 2.7).
3. Turn Facebook **on**, paste the **App ID** as Client ID and the **App Secret** as Client Secret. Save.
4. **Authentication > URL Configuration > Redirect URLs**: add your site with `/**` on the end, for example
   `https://your-site.vercel.app/**` (and `http://localhost:5173/**` for testing on a computer).
5. Optional, for people who already have an email account in the app and want to connect Facebook to it:
   **Authentication > Sign In / Providers > Allow manual linking: on**. Without it they can sign out and choose
   **Continue with Facebook** instead.

## 4. Give the app's server the keys

Vercel > the project > **Settings > Environment Variables**. Add these for Production (and Preview if you test there):

| Name | Value |
| --- | --- |
| `FB_APP_ID` | the App ID |
| `FB_APP_SECRET` | the App Secret |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase > Project Settings > API keys > `service_role` (already set if the install counts work) |

Never put these in a `VITE_` variable: those are sent to the browser. Redeploy after adding them.

For testing on a computer (`npm run dev`), put the same three lines in `app/.env.local`.

## 5. Test it (before Facebook approves the app)

While the app is in **Development** mode, only people with a role on the Facebook app can sign in and post.

1. Facebook app > **App roles > Roles > Add People**. Add each tester as **Tester** (or Developer). They accept the
   invite at developers.facebook.com.
2. A tester opens the app, chooses **Continue with Facebook**, and allows the Pages on Facebook's screen
   (tick the church Page when Facebook asks which Pages).
3. Select a verse, tap **Share to Facebook**, pick the Page, tap **Post to …**. "Posted to …" appears with a link
   to the post.

## 6. Open it to everyone (App Review)

1. Facebook app > **Review > App Review > Edit**. Request `pages_show_list`, `pages_manage_posts`,
   `pages_read_engagement` and `business_management`.
2. Facebook usually asks for **Business verification** for these permissions: upload the church's documents under
   **Business verification**.
3. For each permission, say how it's used ("A church member who manages the church's Page posts a Bible verse to
   it from our app"), and record a short screen video: sign in with Facebook, pick the Page, post a verse, show the
   post on the Page.
4. Add reviewer instructions with a test login for the app.
5. Submit. When it's approved, switch the app to **Live** (**Publish**). Anyone who manages a Page can then use it.

## How it works (for whoever maintains the app)

- Sign-in: `supabase.auth.signInWithOAuth({ provider: "facebook", scopes })` (`app/src/lib/facebook.ts`). Right after
  Facebook sends the person back, the session holds Facebook's user token (`provider_token`). The app sends it once
  to `POST /api/facebook` (`app/api/facebook.js`, logic in `app/api/_facebook-core.js`).
- The server checks the token was made for this Facebook app (`/debug_token`), swaps it for a long-lived token,
  reads the Pages the person can post to (`/me/accounts`, task `CREATE_CONTENT`) and stores each Page's token in
  `facebook_pages`. Page tokens made from a long-lived user token don't expire unless the person changes their
  password, loses their Page role or removes the app.
- Posting: `POST /{page-id}/feed` with `message` (and `link` for the Bible reader), signed with `appsecret_proof`.
  At most 30 posts a day per person.
- Graph API version: `v26.0` (`GRAPH_VERSION` in `_facebook-core.js`; override with the `FB_GRAPH_VERSION`
  environment variable). Facebook keeps each version about two years.
- If Facebook says the token has expired, the app shows **Connect Facebook** again.

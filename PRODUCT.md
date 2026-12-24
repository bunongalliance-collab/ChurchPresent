# Product

<!-- impeccable:product-schema 1 -->

<!-- Written 22 December 2026 from CLAUDE.md, the Home page and the code. Lines marked (inferred) have not been confirmed by the owner. -->

## Platform

web

## Users

- **The worship team (primary):** volunteers and leaders at a church who prepare the Sunday service during the week, on a laptop or a phone, and run the slides during it. (inferred: primary user)
- **The congregation:** people who open the hymn book, the published service, the prayer form and the Bunong Bible on their own phones, without an account.
- **Pastors:** members marked Pastor, who read and answer prayer requests and see their Sunday.
- **Church admins and the church owner:** people who manage members, roles, join codes and what is published.

## Product Purpose

NauBrah prepares and runs a church service. The team fills in the program once; the slides, the printed brochure and the phone version come from it. Success is a service that is ready before the first song, with every word readable on the projector. (inferred: success measure)

## Positioning

Three connected apps for a Bunong-speaking church: one for singing (Nau Mpro), one for reading (Nau Brah Ndu Ngơi, the Bunong Bible) and one for the team (NauBrah). One program feeds the projector, the printout and the congregation's phones.

## Operating Context

- Preparing: choose songs and readings, write the Order of Worship, check the slides, print the program PDF.
- During the service: a computer drives the projector, a phone can act as the remote, and the Recorder or OBS shows the lower third.
- After publishing: the congregation opens today's service in Nau Mpro, often from a QR code.
- Work is shared inside one church. Each church sees only its own work, except the hymn book, which everyone shares.

## Capabilities and Constraints

- React, TypeScript and Vite in `app/`; Supabase for data and sign-in; deployed on Vercel from `main`.
- Migrations are files in `supabase/`. The owner runs them; tools never run SQL.
- Slide layout rules are fixed in `CLAUDE.md` ("Lyric slide rules" and "Slide fill rule"): fixed size, no shrinking to fit, no clipped, split or missing words. Every word, accent and diacritic is kept.
- Slides must handle Bunong, Vietnamese and English text, including tall stacked accents.
- Nau Mpro and the Bible reader work in English and Vietnamese, install on a phone, and keep opened content for offline use. The team app is in English.
- Nau Mpro asks for no account. Prayer requests can be sent without signing in.
- Prayer requests marked "Only the pastors" and items marked "Only me" are private and must never look public.
- Posting to a Facebook Page is switched off until the church passes Meta business verification.
- Undecided: whether the app will be offered beyond the churches that use it now.

## Brand Commitments

- Names: **NauBrah** (the site and the team app; "Church Tools" in older notes), **Nau Mpro** (hymn book), **Nau Brah Ndu Ngơi** (Bunong Bible). Spell the Bunong names with their marks.
- Home church: Montagnard Bunong Alliance Church, Charlotte, NC.
- Voice: short, plain sentences that say what a control does. Names in the program start with capitals.

## Evidence on Hand

- 520 hymns and the 66 books of the Bunong Bible (as stated on the Home page).
- Page demos in `app/public/demo` and photo backgrounds in `app/public/backgrounds`.
- There are no testimonials, usage figures or awards. Do not invent any.

## Product Principles

(inferred from the rules in `CLAUDE.md`)

1. **Every word reaches the wall.** Readability from the back row comes before a tidy layout.
2. **Enter it once.** The program feeds slides, print and phones; do not ask for the same thing twice.
3. **A new volunteer can run it.** The next step is visible and named in plain words.
4. **No account for the congregation.** Singing, reading and asking for prayer stay open.
5. **Private stays private.** Who can see something is clear where it is written.

## Accessibility & Inclusion

- Text contrast of at least 4.5:1 in light and dark, a label on every field, keyboard access, visible focus, and reduced motion respected. (inferred: WCAG 2.2 AA as the target)
- Phone use is common: fields use 16px text and controls are sized for fingers.
- Interface words in the congregation's apps are always in both English and Vietnamese.

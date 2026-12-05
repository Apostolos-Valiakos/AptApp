# One Android app for clients and staff

Status: **steps 1–3 built** (Dec 2026); steps 4–8 to do. Branch: **`ai-assistant`**.

Until now the Android app (Capacitor, `com.purespaexperience.app`) held only the client portal and signed staff out, pointing them to the web. It becomes one app: every role logs in there and lands on its own screens, the same as on the web. The phone design (design B, [MOBILE_PLAN.md](MOBILE_PLAN.md)) is already built for every role.

## Decisions

- **One app, one name and icon:** «Pure Spa Experience», one store listing.
- **Where a login lands:** a client on the portal, a therapist on «Η μέρα μου», front desk and admins on the calendar, the owner on the platform's shops. Nobody can open another role's pages: the server refuses them, and the app's router (the web's, `router/index.ts`) sends them home.
- **One shop per login, as before:** someone who works in two shops logs out and in again.
- **Staff notifications, in the app:** staff get notifications too (step 6), each kind switched off from their profile, as clients switch theirs off from the portal's Profile.
- **The server the app talks to:** `VITE_API_BASE_URL` (`client/.env.portal`). Test builds against the local dev server set it on the command line and allow plain http only in that build, never in the committed config.

## Steps

1. **One entry, the web's router.** *Built.* `portal/main.ts` (the app's entry) uses `createAppRouter` from `router/index.ts`, which the web also uses; in the app (`native`), "/" and any unknown address go to the login's home (`homeFor`). The secure login and fingerprint unlock follow every role's login; the staff screens' offline queue and swipe-to-close sheets start too. The portal-only router (`portal/router.ts`) and the login page's «the app is for clients» notice are gone. Tests: APP1–APP2 rewritten, SI on the shared router.
2. **Staff screens downloaded only when needed.** *Built.* The staff frame (`Layout.vue`, with the live-update connection, chat and the offline banner), the public home view and the password gate (`SensitiveGate.vue`) are loaded on demand, and the login and sign-up pages sit outside the frame (APP5). A client's phone loads 800 KB at start (740 KB when the app was the portal alone, 917 KB after step 1); the whole app is 5.8 MB (2.9 MB before).
3. **Pure's look for every role.** *Built.* The app keeps Pure's colours for every role: the theme store (`stores/themes.ts`, `keepsPureLook`) never paints the shop's colour in the app build, though Settings still saves it for the web (PT6). Checked in Chrome on the app build: the staff pages at tablet width (800 and 1280 wide) use the computer layouts in Pure's colours, phones the design B shell, the portal its centred column.
4. **Offline for staff in the app.** No web service worker in the app (the files are inside it); the offline queue (IndexedDB) works in Android's WebView: test a booking made with the connection off, replayed when it's back.
5. **The status bar, the back button and deep links for staff pages:** Android's back button through the staff pages and their dialogs; App Links stay `/portal/*`.
6. **Staff notifications in the app.** Which events (a new, moved or cancelled booking on a therapist's day; the waitlist for front desk) and the switches on the staff profile; the server sends them to the staff member's devices (`push_devices`), like the clients' shop announcements.
7. **Tests and a check on a phone:** requirement tests for each role's landing and for the notifications' switches; an install on a phone against the local server with `test.client`, `test.frontdesk` and `test.staff`.
8. **Docs:** CLAUDE.md, [MOBILE_PLAN.md](MOBILE_PLAN.md) and this file's status.

# Phone redesign: plan

Status: **steps M and 0–11 built** (Nov 2026); the Android APK not built yet. Branch: **`ai-assistant`**.

**As built, where it differs from the steps below:**
- **Font:** the app's own Manrope instead of Inter (already loaded; no new package).
- **Status colours:** "paid" #467050 and "waiting" #935d1a, darker than first drawn, so their text passes the 4.5:1 contrast test.
- **Third tab:** «Ταμείο» (the daily report) for the front desk, «Αναλυτικά» for admins, since admins can't open the daily report.
- **Column cards:** still show the name and the service but not the time (an existing requirement: their place says it). At 7–8 columns, only the service.
- **The booking window:** restyled on phones with CSS only (`assets/phone.css`). Its behaviour and tests are unchanged.
- **Staff in the booking panel:** «Όλα τα στοιχεία» opens the booking window read-only, as a tap did before.
- **Removed:** the old phone day strip (`SchedulerDayStrip.vue`). The calendar's phone header has the week.
- **Lists (step 6):**
  - the Clients page has search only: the server has no filter for debts, members or birthdays;
  - Services on a phone are one list: category order, names and colours are set on a computer;
  - Expenses has the phone list in its daily section.
- **Older pages (steps 7 and 9):** a style layer gives them the B look on phones (`.ph-main` in `assets/phone.css`) rather than new layouts. That covers the totals pages (charts kept as cards, as decided), the profile with its folding cards, the staff schedule and the QR scanner.
- **Dialogs (step 8):** every dialog on a phone is a sheet up to 92% of the screen that scrolls inside, closed by dragging its header down. The client profile fills the screen. Forms aren't marked one by one.
- **Profile (step 9):** a therapist's phone has no «Περισσότερα» tab, so the profile page also has the language and «Αποσύνδεση».
- **Portal (step 11):**
  - the frame is B (dark header with the PURE wordmark, cream sheet, floating tabs, a centred column on a computer);
  - its screens keep their layout with B colours and type (`portal/theme/portal.css`);
  - it's always light, and the Appearance setting is gone;
  - the language is on Profile only;
  - rewritten requirement tests: PS4 (no rail), PT2 (always light), PF3/PF4 (no appearance).
- **Also fixed:** the client portal on the web took the shop's colour (blue in the dev data) over its bronze; the login answer no longer carries the password hash.
Mock-ups (not part of the app), made in Nov 2026: the login
(`staff-login-mockup.html`), the phone design system (`phone-design.html`) and
the comparison of the three approaches (`design-compare.html`). Ask for a copy
if they're needed again.

**Design B everywhere on phones**, for staff and clients: the look of the new
login, with a dark brand header, content on a cream sheet that overlaps it,
rounded cards, a tab bar at the bottom and bottom sheets instead of centred
dialogs. One login for everyone; after it, each role lands on its own pages
(§1). The staff app on computers and tablets (768px and wider) stays as it is.
The client portal on a computer shows the same B screens in a centred column.

## 1. The owner's decisions (Nov 2026)

| Question | Decision |
|---|---|
| Approach | **B (dark brand header) for every screen**, chosen over A (today's app) and C (the portal's style on ai-assistant) in the comparison, screen by screen and overall (Nov 2026). |
| Which screens | **Every phone screen**: all staff roles (staff, front desk, admin, owner) **and the client portal** (Home, Bookings, Book, Wallet and pass, Profile, their sheets). |
| After login | One login for everyone, then by role: client → portal Αρχική; staff → Η μέρα μου; front desk and admin → Ημερολόγιο; owner → Καταστήματα. |
| Login | The new login on **every phone**, staff and clients alike, so its wording is neutral («Σύνδεση», not «Είσοδος προσωπικού»). It has a remembered username, an EL/EN switch, a greeting by time of day and the «Αρχική» link (hidden in the Android app). The style is the full-bleed brand, with the form in a bottom sheet. |
| Calendar | Three views behind a switch: **Λίστα** (an agenda), **Θεραπευτές** (today's columns, restyled) and **Αίθουσες** (room columns). The phone remembers the last one. |
| Staff in the list view | **Their own day** («Η μέρα μου») with a summary. Staff chips show a colleague's day or everyone's. The column views always show everyone. |
| Many columns | Pinch chooses **3–8 columns across** (remembered), and you swipe sideways for the rest. At 7–8 columns, cards show the colour and a shortened service name. The existing "working today" filter still drops staff with nothing that day. |
| Week / month on phones | **Day only.** Phones show one day at a time; week and month stay on computers. A date picker still jumps to any day. |
| Colours | **Always Pure's colours**, for staff and clients, exactly as the mock-ups (the portal on ai-assistant already does this). Per-shop colours can come later. |
| Dark mode | **Light only.** The portal's Appearance setting (light / dark) is removed; B is already dark at the top. |
| Client portal on a computer | **The B screens in a centred, phone-width column**, the dark header across the top. C's left menu and side panel go. |
| Branch | **Directly on `ai-assistant`**, after merging `pure_changes` into it (step M). |
| Rollout | **Replace directly.** Each step replaces the old phone layout when it's merged; there's no switch back. |
| Android app | On ai-assistant the Android app was **the client portal only** (Capacitor 8, `com.purespaexperience.app`); it is becoming one app for clients and staff ([ONE_APP_PLAN.md](ONE_APP_PLAN.md)). No APK per step: the build must keep working (safe areas, no «Αρχική» link), and a new APK is made once the portal steps are done. |

## 2. What's there today (analysis)

### 2.1 Shell and navigation
- `components/Layout.vue` (687 lines) contains, for every staff page:
  - the gradient top bar (48px, `h-12`), which on phones has a hamburger opening a dropdown of every page;
  - language and logout buttons;
  - the impersonation banner and the offline banner (both `sticky top-12`);
  - the offline panel;
  - the Ctrl+1 / Ctrl+8 shortcuts.
- Pages with `meta.bare` (login) skip the bar.
- `FloatingChat.vue` floats over everything. A CSS rule already hides it on phones while a dialog is open (`assets/tailwind.css`).
- `App.vue` holds the one `<Toast />`. Each screen has its own `<ConfirmDialog />` (CB1 in `tests/spec/confirmBoxes.spec.ts`).
- The client portal (`components/ClientLayout.vue`) already has a bottom tab bar with `env(safe-area-inset-bottom)`, a pattern to reuse.

### 2.2 Theme and colours
- PrimeVue 4 Aura preset with `palette("#8B6F4E")` (`main.ts`). At start, `stores/themes.ts` writes each shop's `primary_color` into the `--p-primary-*` CSS variables.
- Shops have **no logo field** (Settings → Branding is the colour only). The PURE wordmark (`assets/brand/pure-word.png`) is Pure's own. Other shops will show their name in the serif font.
- Dark mode is wired (`.my-app-dark`) but nothing turns it on. Phones stay light, as in the mock-up.
- Fonts: `@fontsource/noto-serif-display` is installed (the login uses it). **Inter isn't**; it will be added as `@fontsource/inter` (self-hosted, so it works offline).

### 2.3 Phone code paths
- 14 files check `isPhone`:
  - most use `composables/useIsPhone.ts` (below 768px);
  - the calendar keeps its own copy in `views/scheduler/useSchedulerPhone.ts` and `useCalendarOptions.ts` (resize handler). Both will use one source.
- Already phone-specific:
  - Products show cards;
  - Clients, Staff and Gift cards hide columns and use a short paginator;
  - Staff schedule has a day view;
  - the booking dialog is full screen;
  - 12 settings cards fold (`v-phone-section`);
  - inputs are 16px.

### 2.4 Calendar
- **FullCalendar 6:** `resourceTimeGridDay` with week and month views. Rows are always 15 minutes, and zoom only changes the row height (`useSchedulerZoom.ts`, which fits the shop's hours to a phone screen until the user zooms).
- **Fit staff:** "fit staff" (`fitStaff`, `dayMinWidth: 0`) squeezes every column onto the screen.
- **Which columns show:** "Show all staff" (`scheduler.showAllStaff`) brings back staff on leave or without bookings. The Staff / Rooms switch is `calendarMode`.
- **Phone extras:**
  - a compact toolbar and a week strip that swipes by week (`useSchedulerPhone.ts`);
  - long-press drag after 350ms;
  - no hover card on phones;
  - staff can't go before today (C10).
- **Rules the redesign must keep:**
  - staff can't change anything (C9);
  - the paid lock: only admins drag a paid booking;
  - leave and breaks are blocked (C12);
  - overtime questions (OT2);
  - capacity places as separate cards (SA);
  - the waitlist button (WS6);
  - offline changes drawn on top (`offline/overlay.ts`);
  - live updates (`appointments-changed`).
- **Dev data:**
  - 19 active staff, 2 of them shared places (sauna, hammam), and 2 rooms;
  - over the last 120 days, a day had a median of **11 columns** with bookings (90% of days 14 or fewer, the busiest 16);
  - users: 1 admin, 2 front desk, 2 staff. So the phone design mostly serves the front desk and the admin.

### 2.5 Dialogs and lists
- `<Dialog>` appears 39 times in 38 files. The booking dialog and the service picker already pad for the phone's bottom bar (`env(safe-area-inset-bottom)`).
- 27 files use `DataTable`. Clients are paged on the server (about 2,400 rows).

### 2.6 Tests that describe today's phone behaviour
- `tests/spec/schedulerView.spec.ts`:
  - "the phone's day view" (5 tests: leave switch, week switch, card text);
  - "the hover card" (no hover card at 390px).
- `tests/spec/staffSchedule.spec.ts` (phone day view).
- Tests switch to a phone with `vi.stubGlobal("innerWidth", 390)`. There are 38 spec files in all.
- Where a requirement changes (for example the week view on phones), its test changes, and the commit says so (CLAUDE.md, Testing conventions).

### 2.7 Ctrl+1 / Ctrl+8 on phones
Phones have no keyboard, so they can't toggle these. They follow the shop-wide state set from a computer (it's broadcast), and every new phone screen must honour it. Nothing new is needed unless the owner wants a toggle on phones (§9).

## 3. Design system

### 3.1 Colours (Pure's, fixed)
`client/src/utils/phoneTokens.ts` holds the palette, written as CSS variables
once at start (staff and portal alike). The shop's colour setting no longer
changes the phone screens.

| Token | Use | Value |
|---|---|---|
| `--ph-dark` | header | #241c17 |
| `--ph-ink` | text, main buttons | #2a211b |
| `--ph-cream` | page background | #f6f1ea |
| `--ph-card` | cards, sheets | #fffdf9 |
| `--ph-line` | borders | #eadfd2 |
| `--ph-muted` | secondary text | #8f7462 |
| `--ph-accent` | dots, the selected day | #b9906f |
| ok / warn / bad | paid, waiting, owed / the time now | #467050 / #935d1a / #a8443a |

A unit test checks the contrast of text on cream and card (at least 4.5:1) and
of cream on the header (at least 7:1).

### 3.2 Type, sizes and shapes
- **Fonts:** Noto Serif Display Light for page titles and greetings; Inter for everything else.
- **Text sizes:** body 14px, inputs 16px, labels 11px in capitals.
- **Shapes and sizes:**
  - cards have 18–20px corners and sheets 28–30px;
  - buttons are fully rounded and 52–56px tall;
  - tap targets are at least 44px;
  - side margins are 16px;
  - the tab bar floats 22px above the bottom edge, with safe-area padding.
- **Safe areas:** `viewport-fit=cover` goes in `index.html`, and the header and tab bar pad with `env(safe-area-inset-*)`.

### 3.3 Building blocks (`client/src/components/phone/`)
| Component | What it is |
|---|---|
| `PhoneHeader.vue` | Dark header: wordmark (or shop name), slots for the right-hand buttons, an eyebrow line, a serif title, and an optional slot under the title (week strip). |
| `PhoneSheet.vue` | The cream content area overlapping the header. |
| `PhoneTabBar.vue` | The floating tab bar; tabs depend on the role (§4.2). |
| `PhoneFab.vue` | The round + button above the tab bar. |
| `PhoneBottomSheet.vue` | A bottom sheet with a handle; swipe down or tap outside to close; `v-model:visible`, as the dialogs. |
| `PhoneList.vue` / `PhoneListItem.vue` | A rounded list with avatar or icon, two lines, a right-hand value and a chevron. |
| `PhoneSearch.vue`, `PhoneChips.vue`, `PhoneSegmented.vue` | Search box, filter chips, two- or three-way switch. |
| `PhoneStat.vue` | A total tile (a dark variant for the big number). |
| `PhoneFormPage.vue` | A full-screen form: Άκυρο / title / Αποθήκευση at the top, a big save button at the bottom. |

Styles live in `assets/phone.css`, all inside `@media (max-width: 767px)`, with
classes prefixed `ph-`, so a computer never changes.

### 3.4 Dialogs on phones, without touching all 39
- **Short dialogs:** one CSS rule in `phone.css` turns every PrimeVue `.p-dialog` on a phone into a bottom sheet (bottom-anchored, rounded top, a handle, at most 90dvh, scrolling inside). This covers confirmations, payment method, refund and price change, among others.
- **Long forms:** they opt in with a `phone-page` class to become full screen instead. Candidates: the booking dialog, the client profile, and the staff, service and product editors.
- **Swipe down to close:** a small `usePhoneSheetSwipe` composable adds it to both.
- **Per screen:** each step then only tunes the dialogs on its own screens.

## 4. Steps

Each step:
- is one commit, without the co-authored line, after `npm run typecheck`, the unit and spec suites and the affected server tests pass;
- is checked in Chrome at 390×844 and 360×780 against a throwaway database (puppeteer-core, as `scripts/test_image_browser.cjs`);
- adds its requirement IDs (PH*) to `test-report.html`;
- adds every new string in both `el.ts` and `en.ts`.

### Step M. Bring the branches together (M)
- Merge `pure_changes` into `ai-assistant`, as was done twice before. Both changed 11 of the same files: `.gitignore`, the el/en texts, `profileView.vue`, `package.json`, `bookings.js`, `account.js`, `appointments.js` and `server.js`, plus the old portal screens `ClientAppointmentsView` / `ClientHomeView`.
- The variation line on a client's past visits (pure_changes) moves to the new portal's booking list and booking sheet. The old portal screens were replaced there.
- Gender at sign-up (pure_changes) is checked against the new portal's sign-up.
- Typecheck, unit, spec and server tests; the portal and the staff app checked in the browser; then the merge commit.

### Step 0. Foundations (S)
- `utils/phoneTokens.ts` writes the fixed palette (§3.1). A unit test checks the contrast rule.
- `assets/phone.css`, `@fontsource/inter`, and `viewport-fit=cover`.
- One phone check: `useIsPhone` everywhere, the calendar's own copy removed.
- The dialog rule (§3.4) **is not switched on yet**; it comes with step 8. Until then each step opts in its own dialogs.
- Tests: PH0 (the palette's contrast; nothing changes at 1024px).

### Step 1. Login on every phone (S)
- `LoginView.vue` gets a phone layout:
  - the brand header with the wordmark;
  - a bottom sheet with an eyebrow, the time-of-day greeting, username, password (show/hide) and the remember switch;
  - the button.
  Computers keep the current card.
- **Remember username:** on by default, saved in `localStorage` (never the password). Next time the form shows «Καλημέρα, Μαρία» (the remembered username; the name comes from the last login on this device), a «Αλλαγή» button, and only the password field.
- **Errors** appear inside the sheet with a red border on the fields, instead of a toast. The error codes are as today (`LOGIN_ERRORS`).
- **Keyboard:** while it's open, the header shrinks to a band (`visualViewport`).
- **«Αρχική»** is hidden in the Android app (`Capacitor.isNativePlatform()`).
- **Language:** the EL/EN switch on the screen keeps today's `?lang=` and `pure-lang` handling.
- `SignupView` gets the same look (the gender picker sits in the sheet).
- Tests: PH1.1–PH1.6 (remembered and forgotten username, password never stored, inline error per code, greeting by hour, «Αρχική» hidden in the app, signup with gender). The existing login and password tests keep passing.

### Step 2. Shell: header, tab bar, Περισσότερα (M)
- On phones, `Layout.vue` drops the top bar and the hamburger. Each screen draws a `PhoneHeader`, and the layout adds the `PhoneTabBar`.

| Role | Tabs |
|---|---|
| staff | Η μέρα μου (calendar) · Προφίλ |
| frontdesk, admin, super_admin | Ημερολόγιο · Πελάτες · Ταμείο (daily report) · Περισσότερα |
| owner | Καταστήματα · Αιτήματα demo · Περισσότερα |

- **After login** each role lands on its first tab (client → portal Αρχική, owner → Καταστήματα), as `LoginView` and the router's guard do today; the guard keeps each role on its own pages.
- **«Περισσότερα»** is a new route, `/app/more`, phones only (a computer is sent to the calendar). It lists the menu's pages grouped and filtered by role, from the same list as `Layout.vue`'s `navItems`, so the two can't drift apart.
- **Banners:**
  - the offline and impersonation banners become a slim coloured line under the header, with the same texts and the same panel on tap;
  - the offline panel opens as a bottom sheet.
- **Chat:** the chat button moves above the tab bar.
- **Toasts:** they sit below the safe area at the top.
- **Pages not redone yet** get the new header and tab bar around their current content, so navigation is the same everywhere from this step on.
- Tests: PH2.1–PH2.5 (tabs per role, Περισσότερα per role and identical to the menu, a staff login can't reach other pages, offline line and panel, nothing changes at 1024px).

### Step 3. Calendar: header, switch, list view (L)
- **Header:**
  - the date as the eyebrow, and the title: «Καλημέρα, Μαρία» for staff, «Το πρόγραμμα» for others;
  - the week strip (from `useSchedulerPhone`; swipe changes the week; staff can't pick days before today);
  - tapping the date opens a month sheet to jump to any day (day view only).
- **Switch:** Λίστα / Θεραπευτές / Αίθουσες. Αίθουσες only shows when the shop has active rooms, as today. The choice is kept on the device, next to `calendarMode`.
- **List view:** a new `views/scheduler/SchedulerAgenda.vue`, built from the same data the columns use (`useCalendarData`, so leave, overlay and status filter stay identical).
  - **Rows:**
    - booking cards (time, length, service, client, room, status or payment pill);
    - the gaps between a therapist's bookings within their working hours;
    - breaks;
    - the red line for the time now;
    - cancelled and no-show bookings, following the existing status filter.
  - **Staff:** chips (Εγώ · each colleague · Όλοι), and a summary of bookings, hours booked and working hours.
  - **Front desk:** chips for each staff member and the sauna, plus the + button and the waitlist button (WS6), the latter hidden by Ctrl+1 as today.
  - **Shared places:** sauna and hammam bookings show as one card per time with «3/5».
- **Tapping:**
  - a card opens the booking sheet (step 5; until then the booking dialog);
  - a gap opens a new booking at that time for that therapist (front desk).
- **Offline:** waiting changes show on the cards, as on the grid (`overlay.ts`).
- **Phones lose week and month:** the toolbar's buttons for them go, and so does fit staff (step 4 replaces it).
- **Changed requirements:** "the phone's day view" tests 4 (week switch on phones) and 5 (card text) are rewritten, and the commit says so.
- Tests: PH3.1–PH3.10 (own day for staff with chips, everyone for front desk, gaps and breaks from working hours, the time-now line only today, the status filter, offline overlay, live update, a tap on a gap opens a booking with the right time and staff, staff can't open a gap, the view kept on the device).

### Step 4. Calendar: the column views restyled, pinch 3–8 (L)
- FullCalendar stays. The day view is restyled for phones in `scheduler.css`:
  - **column headers:** a coloured avatar, first name and number of bookings; «Εσύ» on a staff member's own column;
  - **cards:** rounded with a coloured edge;
  - **off-hours and breaks:** hatched;
  - **hour labels:** in the gutter;
  - **the time now:** a red line.
- **Pinch:** two fingers choose 3–8 columns across. `dayMinWidth` = (screen − gutter) ÷ n. The choice is kept on the device and replaces fit staff on phones. Swiping sideways scrolls the columns; the time gutter stays in place.
- **Pinch vs zoom:** a vertical pinch still zooms the row height (`useSchedulerZoom`), so the direction of the pinch decides which one changes.
- **Card text by width:**

  | Columns across | Card shows |
  |---|---|
  | 3–4 | service, client, time and payment |
  | 5–6 | service and client |
  | 7–8 | colour and a shortened service name |

  The details are always one tap away.
- **Moving bookings:** long-press drag stays for front desk and admins, with every rule in §2.4. It must not fight the sideways swipe; FullCalendar's long press already separates the two.
- Tests: PH4.1–PH4.6 (columns across from the saved choice, the width rule, the card text per width, «Εσύ», staff still can't drag (C9 at 390px), drag still refuses a paid booking for front desk). The existing C/MV/RV/SA tests run at 390px too, where they apply.

### Step 5. Booking sheet and the booking dialog on phones (L)
- **The sheet:** a tap on a booking (list or columns) opens `BookingSheet.vue`, a bottom sheet with:
  - the time and date, the service as the title;
  - the client (avatar, phone and visit number; the phone only for front desk);
  - therapist, room, length, price and paid (price and paid only for front desk, and hidden by Ctrl+1 / Ctrl+8 as today);
  - notes;
  - the paid lock.
- **Actions:**
  - staff only see «Μόνο προβολή»;
  - front desk get «Αλλαγή» (the full booking dialog), «Πληρωμή» (the dialog on its payment tab), the client (quick profile), and «Επανάληψη» / «Διαγραφή» in a ⋯ menu, following the same rules as the dialog.
- **The booking dialog** keeps its logic (`components/booking/dialog/`) but takes the new look on phones: header, tabs as a segmented switch, 54px fields, and the footer above the safe area.
- Tests: PH5.1–PH5.6 (what staff see, no phone or money for staff, Ctrl+1 hides cash, the actions open the right tab, the paid lock text, a sheet opened offline shows the queued state).

### Step 6. List pages (L)
- On phones, Clients, Staff, Services, Products, Gift cards, Packages, Membership tiers and Expenses (and, for the owner, Shops and Demo requests) get:
  - the header with a count;
  - a search box and filter chips (each page's existing filters);
  - a `PhoneList` instead of the `DataTable`;
  - the + button.
- **Long lists:** Clients load the next page as you scroll (the server already pages) instead of the paginator.
- **Row actions:** the ⋯ menu becomes a bottom sheet of actions. The edit dialogs become `PhoneFormPage`s.
- **Exports:** Excel exports stay in a ⋯ menu in the header.
- Tests: PH6.1–PH6.n, per page: search, filters, + opens the form, row tap opens the profile or editor, scrolling loads the next page of clients, Ctrl+1 hides cash amounts. Existing page tests keep passing at 1024px.

### Step 7. Totals pages (M)
- Daily report, Analytics (Financials), Bonus, Membership report and Product usage get:
  - a big dark total;
  - 2-across tiles;
  - lists of movements;
  - charts as cards;
  - tabs as scrolling chips.
- Sensitive pages keep `SensitiveGate` (password retyped), restyled as a sheet.
- Ctrl+1 / Ctrl+8 hide the cash or card amounts on every tile and list.
- Tests: PH7.1–PH7.n (tiles match today's totals for the same data, Ctrl+1 / Ctrl+8, the password gate on phones).

### Step 8. Every remaining dialog (M)
- **The rule from §3.4 goes on**, so every PrimeVue dialog on a phone becomes a bottom sheet.
- **Long forms are marked `phone-page`:**
  - client profile;
  - staff, service, product, package and tier editors;
  - supplier and expense dialogs;
  - repeat booking;
  - sell gift card or package.
- **The `ConfirmDialog`s** become bottom action sheets.
- **Date pickers** open as sheets (`touchUI`).
- **A sweep** over the 39 dialogs at 390px checks that nothing is cut off and that the buttons sit above the safe area.
- Tests: PH8.1 (each dialog has a visible save or close at 390×780) as one browser script over every dialog, and PH8.2 (CB1 still holds). The Windows path bug in CB1 is fixed in the same commit.

### Step 9. Profile, settings, staff schedule, QR (M)
- **Profile:** avatar card, «Η εβδομάδα μου» (staff), account list (personal details, password, EL/EN) and sign-out.
- **Settings cards:** they become rows that open a full page each, replacing `v-phone-section`.
- **Staff schedule** (`StaffScheduleView`): its phone day view gets the agenda look.
- **QR scanner:** full-screen camera with the new header.
- Tests: PH9.1–PH9.n; the `staffSchedule.spec` phone tests are updated where their requirement changes.

### Step 10. Clean-up (S)
- **Old phone code removed:**
  - the hamburger menu;
  - the toolbar's phone branch;
  - fit staff, week and month on phones;
  - the old phone CSS in `tailwind.css` that the new styles replace.
- **Docs:** CLAUDE.md (architecture: the phone shell and components) and this file's status.
- Mutation testing (`npm run test:mutation`) runs on the agenda's gap calculation.

### Step 11. The client portal in B (L)
- **Shell:** `PortalShell` gets the B header (wordmark, the bell for Activity) and the floating tab bar: Αρχική · Ραντεβού · Κράτηση · Πορτοφόλι · Προφίλ. It reuses step 0's palette and step 2's components.
- **Αρχική:** a greeting, the Up Next card (dark, with Επιβεβαίωση / Οδηγίες), Ξανά τα ίδια and the package rings.
- **Ραντεβού:** Επερχόμενα / Ιστορικό, with the variation line.
- **Κράτηση** (the three steps), **Πορτοφόλι** (pass, membership, packages) and **Προφίλ**:
  - the B look;
  - the Appearance setting (dark mode) removed;
  - every sheet (booking details, success, cancel) as a B bottom sheet.
- **On a computer:** the same screens in a centred column, with the dark header across the top. C's rail and side panel are removed.
- **Kept as they are:** what the portal does (assistant, offline cache, notifications, native features), and its requirement tests, with only the look-related ones updated and named in the commit.
- **Android:** the APK is built and checked once this step is done.
- Tests: the portal's existing spec files at 390px and 1280px; PH11.1–PH11.n for the tab bar, the centred column and the removed appearance setting.

## 5. Order and size

| Step | Size | Depends on |
|---|---|---|
| M Merge into ai-assistant | M | none |
| 0 Foundations | S | M |
| 1 Login | S | 0 |
| 2 Shell | M | 0 |
| 3 Calendar list | L | 2 |
| 4 Calendar columns | L | 2 (3 for the switch) |
| 5 Booking sheet | L | 3, 4 |
| 6 Lists | L | 2 |
| 7 Totals | M | 2 |
| 8 Dialogs | M | 5, 6 |
| 9 Profile / settings / schedule / QR | M | 2 |
| 10 Clean-up | S | 1–9 |
| 11 Client portal in B | L | 0, 1, 2 |

**Two orders:**
- **Steps 1–5 first** make the calendar (the screen phones use most) complete early.
- **Steps 6, 7, 9 and 11 can run in any order** after step 2.

**Replace directly:** with no switch back, each merged step is the only phone layout. Between steps, some pages will have the new header and tab bar around old content (from step 2 until their own step).

## 6. Risks and how each is handled

| Risk | Handling |
|---|---|
| Pinch, sideways swipe, week-strip swipe and long-press drag fight each other | Pinch only on the grid; the strip's swipe only on the strip; drag only after the 350ms long press (as today). Tested on a real phone before step 4 is committed. |
| 16 columns are slow on a phone | Columns only for staff working that day (existing filter); cards keep plain HTML (`eventContent`); measure on a mid-range Android before step 4 is committed. |
| The dialog rule changes a computer | Everything in `phone.css` sits inside `@media (max-width: 767px)`; each step's tests also run at 1024px. |
| Tests tied to today's phone DOM | Phone tests use `data-testid`s from the new components; changed requirements are rewritten and named in the commit. |
| iPhone keyboard and 100vh | `100dvh` and `visualViewport` (the login already needs this); tested in Safari's responsive mode and on a real iPhone if one is available. |
| Offline mode | The agenda reads the same data as the grid, overlay included; the step 3 tests cover a queued change. |
| Replace directly with no way back | Each step is checked in the browser at two phone sizes against a copy of the data before it's committed; `deploy_image.sh` keeps its rollback if a deploy fails health checks. |
| Android build (the portal) | `viewport-fit=cover` and safe-area padding keep it correct; built and checked after step 11. |

## 7. Not changing
- The staff app on computers and tablets (768px and wider).
- The server: no API changes are expected. The agenda, the sheet and the lists use existing endpoints. If a step finds it needs one (for example a summary count), it's raised first.
- Business rules: permissions, the paid lock, capacity, working hours, waitlist and offline queue.

## 8. Questions to settle at each step
1. **Step 1:** where does the name in «Καλημέρα, Μαρία» come from? The login answer has the username; staff have a name in `staff`. Show the staff name when there is one, else the username.
2. **Step 3:** should gaps shorter than 15′ be hidden? And should cancelled bookings show in the list, or only through the status filter?
3. **Step 4:** which columns should the pinch start at the first time: 3, or "as many as fit at 100px"?
4. **Step 5:** should the booking sheet show the client's phone as a call button for the front desk?
5. **Step 6:** which list pages does the front desk actually use on a phone? Those go first.
6. **Step 7:** keep charts on phones, or tiles and lists only?
7. **Later:** a way to toggle Ctrl+1 / Ctrl+8 from a phone (a hidden gesture or a profile switch)?
8. **Step 11:** the Android app's status bar takes the header's dark colour (the status-bar plugin is already on ai-assistant).

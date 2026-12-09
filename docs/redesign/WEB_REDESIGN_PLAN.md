# Computer redesign: plan

Status: **steps 0–9b done** (Dec 2026). Branch: **`ai-assistant`**.
Mock-up: `docs/redesign/web-redesign-mockup.html` (open it in a browser; option B, side navigation).

The staff app on computers and tablets (768px and wider) takes the phone's
design B (`docs/mobile/MOBILE_PLAN.md`), in **each shop's own colour**. Phones,
the client portal and the Android app stay exactly as they are.

## 1. The owner's decisions (Dec 2026)

| Topic | Decision |
|---|---|
| Colour | **Option B.** The header and side menu are a very dark shade of the shop's colour. The page background is B's neutral cream. Buttons, the selected menu item, links and focus use the shop's colour itself. |
| Light colours | Darkened automatically wherever text sits on them, until the text reads at 4.5:1. Settings says which darker shade is used. |
| Navigation | **Top bar by default, for both designs** (changed Dec 2026, was side). The admin can switch the whole shop to a side menu in Settings → Εμφάνιση; one setting applies to the new design and to «Κλασικό» alike. |
| Classic side menu | In «Κλασικό» the side menu is today's top bar look (the gradient in the shop's colour, the same links and icons) as a column on the left; the rest of the page stays classic. It collapses exactly like the new one. |
| Side menu (both designs) | Collapsible to icons only, with the page name on hover. Each user's choice is remembered on that computer. It starts collapsed on medium widths (768–1280px). |
| Bottom of the side menu | The user's avatar and name, the notifications bell, the language and «Αποσύνδεση». |
| Banners | Offline and impersonation: a slim coloured strip across the top of the page area, right of the menu, with the same texts and panel. |
| Fonts | Manrope (the app's font, as on phones). Page titles and big numbers in Noto Serif Display Light. |
| Calendar | **Every detail stays, colours included:** the three line weights (quarter, bold half hour, hour), hour labels on their lines, zoom row height, square cards, the completed / unpaid / cancelled edges, overtime stripes and the hours line, off-hours texture, offline dashed / refused cards, the drag-time pill, same-client highlight, the minimum card height and narrow sauna cards. Only the frame around the calendar changes. |
| Calendar toolbar | The status filter (Όλα / Ενεργά / Ακυρωμένα) becomes one dropdown «Όλα ▾». The mock-up's «Νέο ραντεβού» button is **not** added: it doesn't exist today. |
| Settings → Εμφάνιση | Colour, the top/side choice, the darker-shade note and a live preview. |
| Scope | Every staff page and dialog, the login and sign-up on a computer, and the owner's platform pages. |
| Rollout | **All at once:** every step is built on the branch, and the app is deployed only when everything is done. |
| Classic or new | Each user chooses on their profile with a switch: the new design or «Κλασικό» (today's look). **Classic by default.** Saved on the user's account, so it follows them to every computer. Computers only: phones stay as they are whatever the choice. |
| Unchanged | Phones (Pure's fixed colours), the client portal, the Android app. `shops.secondary_color` stays unused, as today. |

## 2. What's there today

- **Shell:** `components/Layout.vue` draws a top bar from the shop colour (`--p-primary-*` gradient), with links that shrink to fit (`fitNavLinks`), a hamburger under 768px, and the banners under the bar. The menu's items come from `composables/useNavItems.ts` (21 items, filtered by role), shared with the phones' «Περισσότερα».
- **Colour:** `stores/themes.ts` writes the shop's `primary_color` into `--p-primary-*` with PrimeVue's `palette()`. Phones and the portal ignore it (`keepsPureLook`, `utils/phoneTokens.ts`). The Branding card (`views/settings/BrandingCard.vue`) saves it through `PUT /api/v1/shop/theme` (admins).
- **Pages:** 22 views and the cards in `views/settings/`. About 60 components use `--p-primary-*` directly, mostly through Tailwind classes such as `bg-[var(--p-primary-100)]`.
- **Calendar look:** `views/scheduler/scheduler.css`. Phone-only rules are under `.ph-cal` and must not change.

## 3. Design system (computers)

### 3.1 Colours from the shop's colour
`utils/webTokens.ts` turns one shop colour into the B tokens. Unit-tested, like `phoneTokens.ts`:

| Token | Use | From |
|---|---|---|
| `--w-hdr` | side menu / top bar | the shop's hue, very dark (≈11% lightness) |
| `--w-hdr-glow` | the header's corner glow | the same hue, ≈26% |
| `--w-hdr-ink` | text on the header | the hue, ≈96% (at least 7:1 on `--w-hdr`) |
| `--w-bg` / `--w-card` / `--w-line` | page, cards, borders | B's cream #f6f1ea / #fffdf9 / #eadfd2 |
| `--w-ink` / `--w-muted` | text | #2a211b / #8f7462 |
| `--w-acc` | buttons, selection, links | the shop's colour, darkened until 4.5:1 on white, `--w-bg` and `--w-card` |
| ok / warn / bad | paid, waiting, owed | as on phones |

PrimeVue's `--p-primary-*` palette is built from `--w-acc` (not the raw colour), so every PrimeVue button and focus ring follows the same rule.

### 3.2 Shapes
B's rounded cards (18px) and pill buttons, as on the mock-up. Calendar cards stay square.

## 4. Steps

Each step:
- is one commit, without the co-authored line, and is shown to the owner before it's made;
- is made after `npm run typecheck`, the unit and spec suites and the affected server tests pass;
- is checked in Chrome at 1440×900 and 1024×768 against a throwaway database (puppeteer-core, as `scripts/test_image_browser.cjs`), with the dev blue and a light colour;
- is checked at 390×844 to confirm the phones haven't changed;
- adds every new string in both `el.ts` and `en.ts`;
- adds its requirement tests (WD*).

### Step 0. Foundations (S)
- `utils/webTokens.ts` (§3.1), written as CSS variables at start for computers only. `stores/themes.ts` feeds the darkened colour into PrimeVue.
  - Done as a `<style id="w-tokens">` under `@media (min-width: 768px)` and `:root.w-design` (the class is on only for users who chose the new design; `setWebDesign` in `stores/themes.ts`): phones keep the raw colour on the root's own style, as before. A client's portal removes it; the Android app never writes it. Before login and for the owner it holds Pure's brown.
  - Pure's brown `#8B6F4E` reads at 4.17:1 on the cream, so in the new design on computers its accent is a shade darker. Classic users see no change.
- Noto Serif Display is already loaded for phones; computers use it from here.
- Tests: WD0 (contrast for dark, mid and light colours; phones and portal untouched).

### Step 1. The shop's layout setting and each user's design switch (M) — done
- Migration `0033_web_design.sql`: `users.ui_design` (`classic` | `new`, default `classic`) and `shops.nav_layout` (`top` | `side`, default `top`, for both designs).
- Server: `GET` / `PUT /api/v1/profile/design` (every signed-in user but clients; the owner too), `GET /api/v1/profile` carries `ui_design`, the login answer carries it (`u.*`). `GET /api/v1/shop` returns `nav_layout`; `PUT /api/v1/shop/theme` takes `primaryColor` and/or `navLayout`, for admin, super admin and front desk (as the colour).
- Client: `stores/themes.ts` keeps `design` and `navLayout`. The saved login's choice is used at start, then the server's (so a change on another computer arrives). The root's `w-design` class is on while the design is `new` (never in a client's portal or the Android app); every computer-design rule is also limited to 768px and wider, so phones ignore it.
- Profile → Λογαριασμός: a new first card «Η εμφάνισή μου» with the switch (Νέα / Κλασική), computers only.
- Profile → Κατάστημα: the colour card is now «Εμφάνιση καταστήματος», with the menu (Επάνω / Στο πλάι), the darker-shade note (only when the colour is darkened, with the shade) and a live preview of both designs in the colour being picked, with the menu where the setting puts it.
- Every later step draws its new look only under `w-design`; classic keeps today's layouts and must not change, except the classic side menu (step 2). Each step's checks run with both.
- Tests: `tests/server/webDesign.test.mjs` (in `npm test`), `tests/spec/webDesign.spec.ts` (WD1).

### Step 2. Shell (L) — done
Decisions (Dec 2026):
- **Side menu, both designs** (`components/shell/SideMenu.vue`, `composables/useSideMenu.ts`):
  - top: the PURE wordmark for Pure (and the owner), another shop's name in serif in the new design; today's small logo in classic; the collapse button next to it;
  - the pages under group titles (Κατάστημα, Πωλήσεις, Αναφορές, Πλατφόρμα, as «Περισσότερα»), so a page can move up into its group (front desk: «Πακέτα Επισκέψεων» and «Σαρωτής QR» come before the reports); collapsed, thin lines instead of titles;
  - PrimeIcons, as today;
  - collapsed: icons only, the name in a dark label in the menu's colour on hover;
  - open from 1280px, collapsed below, until the user clicks; then their choice is kept on that computer for that user at every width;
  - bottom: avatar, name (the staff member's, else the username) and role, then the bell, the language and signing out as icons; collapsed, the avatar and the bell only. Same in classic, in today's colours.
- **Top bar:** classic exactly as today; the new design in B's dark bar with today's arrangement (links that shrink to fit, language, bell, avatar, «Αποσύνδεση»), the open page lit in the shop's colour.
- **Page:** in the new design a cream sheet over the dark frame (rounded top-left beside the side menu, rounded top corners under the top bar). Classic pages unchanged.
- **Banners:** in the page area; beside the side menu they stick at its top.
- Styles: `assets/web.css` (under `.w-design`, 768px and up).
- Tests: `tests/spec/webShell.spec.ts` (WD2).

### Step 3. Calendar (L) — done
Decisions (Dec 2026):
- «Κλασική» keeps today's toolbar exactly, the three status buttons included.
- New design: the toolbar on the cream page; the date in large serif with today's wording («Τετάρτη 9 Δεκ 2026», week and month titles as today); round ‹ › buttons and a «Σήμερα» pill; the status filter as one dropdown «Όλα ▾»; pill segments for the view, zoom and staff/rooms; round icon buttons; the waitlist as a pill with its name («Λίστα αναμονής») and the number; «Αναζήτηση» in the shop's colour. Every control stays.
- The grid fills the page edge to edge, as today; column heads as today; nothing in the grid changes (pinned by `tests/booking/calendarLook.test.ts`). Week and month views share the toolbar.
- How: the toolbar marks its parts with `data-w`, styled only under `.w-design` in `assets/web.css`; `composables/useWebDesign.ts` says whether a screen is in the new design.
- Tests: WD3 in `tests/spec/schedulerView.spec.ts` and `tests/booking/calendarLook.test.ts`.

### Step 4. Booking dialog and all other dialogs (L) — done
Decisions (Dec 2026):
- «Κλασική» keeps today's dialog exactly.
- Header: today's text («Επεξεργασία Ραντεβού», the date and status badges) with the title in serif; pill tabs; the delete button stays bottom-left.
- Footer as in the mock-up: when this booking still owes, «Πληρωμή 32,00 €» is the filled button and «Αποθήκευση» outlined; once paid, «Πληρωμή» is outlined.
- Two new cards: «Σύνολο» (total, paid, remaining) at the bottom of the booking tab, and «Υπόλοιπο ραντεβού» in the client side panel. Both count this booking only and honour Ctrl+1 / Ctrl+8; front desk and admins only, like the prices. Credit the client holds is shown under the remainder («καλύπτεται από πίστωση 15,00 €»); «Πληρωμή» then names only what the credit leaves to collect, and is outlined when the credit covers it all.
- Client side panel: a compact row (avatar, name, phone) instead of the large header; client notes, booking notes, recent bookings and other debts as today.
- Every field restyled (cream page, white cards, 12px inputs); the note for each service («Σημείωση για αυτή την υπηρεσία») stays.
- Layout weighed against three alternatives in the mock-up («Ραντεβού · 3 προτάσεις»: tabs, one page with a till, three columns); the owner kept this one, made more compact: less padding in each service card and less space between the booking tab's sections (the boxes keep their size).
- Every other dialog and side panel (the waitlist included) gets the look through shared `.w-design .p-dialog` / `.p-drawer` rules: 22px corners, serif titles, cream content, pill buttons. Behaviour unchanged; phones keep their sheets.
- Tests: the existing booking dialog tests pass; WD4 in `tests/spec/webBookingDialog.spec.ts`.

### Step 5. List pages (L) — done
Πελάτες, Προσωπικό, Υπηρεσίες, Προϊόντα, Δωροκάρτες, Πακέτα, Συνδρομές, Έξοδα. Decisions (Dec 2026):
- «Κλασική» and phones unchanged.
- Header as in the mock-up: on the cream page, no white box and no icon; a small uppercase count above the serif title; pages with a description keep it under the title (the five without a count get one: «24 προϊόντα»). Main action a filled pill in the shop's colour, the others outlined pills.
- Tables: one white card (18px corners), quiet uppercase column heads, hairline rows, a soft hover; columns, search and paging as today (round page numbers, the current one in ink). Υπηρεσίες keeps its draggable groups, each a card.
- Row icons (e-mail, edit, delete) grey, the shop's colour on hover, red for delete; only in the actions column, so a row's other buttons (stock +/−) keep their colour.
- No new filters (the clients page has none today).
- Filled green buttons (save with ✓, create account, payment's «Επόμενο») take the shop's colour everywhere in the new design; green stays for "paid / done" badges.
- How: `data-w` hooks (`list-head`, `list-icon`, `list-titles`, `list-title`, `list-count`, `list-desc`, `list-plain`, `list-group`, `row-actions`), styled under `.w-design` in `assets/web.css`.
- Tests: WD5 in `tests/spec/webLists.spec.ts`; `tests/booking/calendarLook.test.ts` checks every `web.css` rule is under `.w-design`.
- Seen while checking, not changed (it predates the redesign): Δωροκάρτες shows the «Πελάτης» column twice.

### Step 6. Money and reports (L) — done
Αναλυτικά / Financials, the daily report, bonus, product usage and the membership report:
- B tiles with serif numbers;
- charts in the shop colour.

The Ctrl+1 / Ctrl+8 rules are unchanged.
- Tests: WD6; the existing exports and money tests keep passing.
Decisions (Dec 2026):
- Charts in the shop's colour (older bars lighter, as in the mock-up); several series: the shop's colour first, then fixed muted companions that read on the cream page; cash and card keep their own colours.
- The figures at the top as the mock-up's tiles: white cards, a small uppercase label, the amount large in serif, a small line under it where the page has one; debts in red.
- Αναλυτικά gets period chips (new, new design only): Σήμερα · Εβδομάδα · Μήνας · Έτος, each the whole calendar period (week Monday–Sunday), loading at once; «Επιλογή» opens the Από / Έως fields. «Κλασική» keeps today's bar.
- Report tables as the list pages (one white card, quiet heads, hairline rows); totals rows bold with a line above.
- Αναλυτικά keeps every tile it has (payments, expenses, net, collected today, debts, retention, cancellations), each still opening its details; the chosen dates sit above the title. The daily report and the membership report draw their figures as the same tiles.
- How: `data-w` hooks (`kpi-tile`, `kpi-label`, `kpi-value`, `kpi-note`, `kpi-icon`, `report-card`, `report-title`, `report-tabs`, `filter-bar`, `period-chips`) styled in `assets/web.css`; chart colours from `utils/chartColours.ts` (a canvas can't read CSS variables); the chips' periods in `utils/periods.ts`.
- Tests: WD6 in `tests/spec/webAnalytics.spec.ts` and `tests/booking/periods.test.ts`.
- Seen while checking, not changed (it predates the redesign): in «Κλασική» the staff chart's «Ραντεβού» bars and the payments line are drawn black, because they're given `var(--p-primary-color)`, which a canvas can't read.

### Step 7. Settings, profile and the rest (M) — done
Settings cards, profile, staff schedule, QR scanner, «Περισσότερα»'s computer redirect.
- Decided (Dec 2026): settings keep today's layout (groups on the left, cards on the right) in the mock-up's look: the title on the page, the groups in a white card with the shop colour's soft tint on the chosen one, white cards with serif titles.
- **One save at the top, in both designs, on computers:** «Αποθήκευση αλλαγών» next to the title, kept in sight while the page scrolls, on only when something changed, with «N κάρτες έχουν αλλαγές». It covers the form cards (personal details, the shop's contact details, the reply email, the calendar settings, online bookings with their rules, the AI assistant's switch) and the shop's colour and menu position (shown at once only in the card's preview). Only the changed cards are sent; a refused card keeps its changes and says why on the card while the others are saved; leaving the page with changes asks first (and the browser asks before a reload). Phones keep each card's own button and instant switches. The password, rooms, discount codes, messages, contests, logging everyone out, the design switch, notifications and the AI documents keep saving on their own.
- How: `composables/useSettingsSave.ts` (the page provides the hub, each card joins with `useSaveSlot`), `views/settings/CardSaveError.vue`, `themeStore.saveTheme`.
- The staff schedule and the QR scanner get the lists' header (count/week above the serif title, no icon box) and plain white cards; the schedule grid is unchanged. «Περισσότερα» already sends a computer to the calendar (PH2.3).
- Tests: WD7 in `tests/spec/webSettings.spec.ts`; SP2 in `settingsPage.spec.ts` now runs at a phone's width and WD1's menu-position test saves through the top save (requirements changed).
- Seen while checking, not changed (it predates the redesign): in the calendar settings card the «Εμφάνιση Σαββατοκύριακου» row is squeezed and its switch overlaps the reminder field at 1440px (both designs); the AI assistant card throws a script error when the AI service is off.

### Step 8. Login and sign-up on a computer (M) — done
- Decided (Dec 2026): everyone gets the same computer login (no design or shop is known before signing in), always PURE in Pure's brown and beige, as a centred card (today's, which was already in that look). No greeting or remembered username on a computer; refusals stay toasts. New: EL · EN at the top right. Sign-up from an invitation gets the same card (wordmark, serif title, Pure's fields, segmented gender choice, pill button), its fields and checks unchanged.
- How: the card's styles moved from `LoginView.vue` to `assets/pureLogin.css`, shared by `SignupView.vue`.
- Tests: WD8 in `tests/spec/webLogin.spec.ts`; the login tests (C1–C7, PH1) keep passing (C6 now finds the eye inside the form, as the language buttons come first).

### Step 9. Owner platform pages (M) — done
Καταστήματα, Αιτήματα demo and the shop pages, in B. The owner has no shop, so they use Pure's default brown and beige (§5, 5).
- Decided (Dec 2026): the same as the list pages (the count above the serif title, «N καταστήματα» / «N αιτήματα», no icon box, the table in one white card, grey row icons, the delete red on hover); the owner's menu stays on top; no colour dot per shop.
- Tests: WD9 in `tests/spec/webOwner.spec.ts`.

### Step 9b. The phone's own switch between the new and the classic look (M) — done
Decided (Dec 2026), after the user asked for a switch on the phone:
- On a phone, «Κλασική» is the look of the `pure_changes` branch (the computer pages shrunk down, the menu in the shop colour's top bar behind ☰, dialogs centred) and «Νέα» is today's phone design (dark header, tab bar, cream sheet, list view, booking sheet, bottom-sheet dialogs).
- **A separate choice from the computer's**, kept on the account; phones start on the new phone design, so no one's phone changes until they switch.
- Made by turning the phone design off for those who chose classic (the computer pages and the old top bar on the phone), not by copying `pure_changes`' screens: every feature and fix since stays; the phone-only extras (list view, pinch columns, booking sheet) aren't there in classic.
- Covers staff pages in the phone's browser only: not the Android app, not the clients' portal.
- Also decided: the switch is on the phone's settings page only («Η εμφάνισή μου», the computer shows only its own), it applies at once, and classic reaches it from ☰ → «Προφίλ» (a link added to the ☰ menu). The pieces of `pure_changes` that the phone design had removed come back for classic phones: the calendar's compact toolbar with its ⋮ menu, the day strip (`SchedulerDayStrip.vue`) and Προϊόντα's cards; a tapped booking opens the full dialog. A phone always has the top bar (the shop's side menu is for computers).
- How: `users.ui_phone_design` (migration 0034, `'new'` by default) through `GET`/`PUT /api/v1/profile/design` (`phone_design`); `themeStore.phoneDesign` / `phoneClassic` / `savePhoneDesign`; the root's `ph-classic` class (`main.ts`) turns `assets/phone.css` off (every rule in its phone blocks starts at `:root:not(.ph-classic)`); screens choose the phone design with `composables/usePhoneDesign.ts` (the calendar: `phoneDesign` in its context), while `useIsPhone` stays for what any narrow screen needs.
- Tests: WD9b in `tests/spec/phoneClassic.spec.ts` and `tests/server/webDesign.test.mjs` (which now starts the copied data from the defaults: the dev data held someone's own choices).

### Step 10. Whole-app check and deploy (S)
- Every page at 1440×900, 1280×800 and 1024×768 with three shop colours (blue, Pure's brown, a light yellow), and the phones once more.
- Full test runs.
- The new complete `test-report.html` (§5, 4).
- Then the owner decides on the deploy.

## 5. Questions

Answered (Dec 2026):
1. **Bottom of the side menu (step 2):** the bell, language and «Αποσύνδεση» are icons next to the avatar. Collapsed, only the avatar and the bell show; the language and logout show when the menu is expanded.
2. **Calendar column heads (step 3):** keep today's.
3. **Top layout's menu (step 2):** keep today's shrink-to-fit links.
4. **Requirement IDs:** a new, complete `test-report.html` listing every requirement ID in the repo's tests (requirement and test file), made in step 10 once all WD tests exist.
5. **The owner's pages (step 9), and before login:** Pure's default brown and beige (`#8B6F4E`, the app's default colour).
6. **Hover names on the collapsed menu (step 2):** a dark label in the menu's own colour, with light text.

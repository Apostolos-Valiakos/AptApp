// Phones (design B, docs/mobile/MOBILE_PLAN.md steps 3–4): the calendar as a
// list (one day's bookings in time order) or as columns (therapists or rooms),
// one day at a time. The list reads the same bookings the columns show
// (calendarEvents: the status filter, the cash / card filters and changes
// waiting offline are already applied), so the two never disagree.
import { computed, ref, watch, onMounted, onUnmounted } from "vue";
import { buildAgenda, atTime } from "../../utils/agenda";
import { getWorkingRangesForDate, toLocalDateStr } from "../../utils/staffAvailability";
import { greetingKey, greetingName } from "../../utils/rememberedLogin";
import { useNewFromLink } from "../../composables/useNewFromLink";
import { phoneColumns, setPhoneColumns, phoneColumnWidth, pinchColumns, MIN_COLUMNS, MAX_COLUMNS } from "./phoneColumns";

export type PhoneView = "list" | "staff" | "rooms";
// Folding the header: after this much scrolling, when the page has more to
// scroll than folding frees (the header, the view switch, the avatars), and
// in this long (the CSS transitions in scheduler.css).
const FOLD_AFTER_PX = 24;
const FOLD_FREES_PX = 260;
const FOLD_MS = 200;
const VIEW_KEY = "scheduler.phoneView";

// ctx: every other part of the calendar (context.ts); this one comes last.
// isPhone here is the phone design (not on a phone set to the classic look).
export const usePhoneCalendar = (ctx: Record<string, any>) => {
  const {
    phoneDesign: isPhone, isStaffRole, authStore, calendarStore, calendarEvents, breakBlockEvents, viewDate, currentView, calendarApi,
    hasRooms, setCalendarMode, calendarMode, shopSlotMinTime, shopSlotMaxTime, selectedAppointment, dialogVisible,
    openNewBooking, t, fullCalendar, phoneSheetEvent, quickProfileClientId, quickProfileVisible,
  } = ctx;

  // --- Which view: kept on the device; at first, therapists get their list,
  // everyone else the columns (as before).
  const readView = (): PhoneView | null => {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      return v === "list" || v === "staff" || v === "rooms" ? v : null;
    } catch {
      return null;
    }
  };
  const phoneView = ref<PhoneView>(readView() ?? (isStaffRole.value ? "list" : calendarMode.value === "rooms" ? "rooms" : "staff"));
  const setPhoneView = (v: PhoneView) => {
    phoneView.value = v;
    if (v !== "list") setCalendarMode(v === "rooms" ? "rooms" : "staff");
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
    // The columns were hidden: FullCalendar measures again once shown.
    if (v !== "list") requestAnimationFrame(() => calendarApi.value?.updateSize());
  };
  // No rooms (any more): the rooms view falls back to the therapists.
  watch(hasRooms, (has) => {
    if (!has && phoneView.value === "rooms") phoneView.value = "staff";
  });

  // --- Scrolled down, more of the calendar: the header folds to a slim bar
  // (the date, the week strip in one row, ⋮), the view switch hides and the
  // column heads keep only the names. Back in full only at the very top.
  const headerCompact = ref(false);
  const lastScrollTop = new WeakMap<Element, number>();
  const onSheetScroll = (event: Event) => {
    const el = event.target;
    if (!(el instanceof HTMLElement)) return;
    const top = el.scrollTop;
    const before = lastScrollTop.get(el) ?? 0;
    lastScrollTop.set(el, top);
    if (top === before) return; // sideways, through the columns
    if (top <= 0) headerCompact.value = false;
    // Only where there's more to scroll than folding frees: otherwise the
    // taller box would bring the scroll back to the top and unfold it again.
    else if (top > FOLD_AFTER_PX && el.scrollHeight - el.clientHeight > FOLD_FREES_PX) headerCompact.value = true;
  };
  // FullCalendar measures its box again once the fold has finished moving.
  watch(headerCompact, () => setTimeout(() => calendarApi.value?.updateSize(), FOLD_MS + 20));

  // The page itself never scrolls under the calendar, only the list or the
  // columns do: otherwise a swipe could carry the header's buttons off screen.
  const lockPage = (on: boolean) => document.documentElement.classList.toggle("ph-cal-lock", on);
  watch(isPhone, (on) => lockPage(!!on), { immediate: true });
  onMounted(() => {
    if (isPhone.value && window.scrollY) window.scrollTo(0, 0);
  });
  onUnmounted(() => lockPage(false));

  // --- Phones show one day at a time (no week or month).
  const keepDayView = () => {
    if (isPhone.value && currentView.value !== "resourceTimeGridDay") {
      calendarApi.value?.changeView("resourceTimeGridDay");
      currentView.value = "resourceTimeGridDay";
    }
  };
  watch([isPhone, currentView, fullCalendar], keepDayView);

  // --- Whose list: a therapist starts on their own day; others on everyone.
  const ownStaffId = computed(() => {
    const u: any = authStore.user || {};
    return u.staff_id ?? u.staffId ?? null;
  });
  const staffChip = ref<string>(isStaffRole.value && ownStaffId.value ? String(ownStaffId.value) : "all");

  const dayKey = computed(() => toLocalDateStr(viewDate.value));
  const onTheDay = (start: any) => !!start && toLocalDateStr(new Date(start)) === dayKey.value;

  // The day's booking lines, as cards.
  const dayCards = computed(() =>
    (calendarEvents.value as any[])
      .filter((e) => e.extendedProps?.isServiceEvent && onTheDay(e.start))
      .map((e) => ({
        id: String(e.id),
        start: new Date(e.start),
        end: new Date(e.end || e.start),
        staffId: e.extendedProps.staff_id != null ? String(e.extendedProps.staff_id) : null,
        // Cancelled / no-show: shown, but its time is free again.
        free: ["cancelled", "no-show", "no_show"].includes(e.extendedProps.fullAppointment?.status),
        event: e,
      })),
  );
  const dayBreaks = computed(() =>
    (breakBlockEvents.value as any[])
      .filter((e) => onTheDay(e.start))
      .map((e) => ({ id: String(e.id), start: new Date(e.start), end: new Date(e.end), staffId: e.extendedProps?.staffId != null ? String(e.extendedProps.staffId) : null, event: e })),
  );

  // The chips: everyone, then the therapists with something that day (their
  // own first for a therapist), in the calendar's staff order.
  const staffChips = computed(() => {
    const withCards = new Set(dayCards.value.map((c) => c.staffId));
    const own = ownStaffId.value != null ? String(ownStaffId.value) : null;
    const people = (calendarStore.resources as any[])
      .filter((r) => withCards.has(String(r.id)) || String(r.id) === own)
      .map((r) => ({ id: String(r.id), name: String(r.name || r.title || "").split(" ")[0] || "—", color: r.color || r.eventColor || null, own: String(r.id) === own }));
    people.sort((a, b) => Number(b.own) - Number(a.own));
    return people;
  });

  const shownStaffId = computed(() => (staffChip.value === "all" ? null : staffChip.value));
  const shownStaff = computed(() => (calendarStore.resources as any[]).find((r) => String(r.id) === shownStaffId.value) || null);

  // One therapist shown: their working hours that day (their own, or the
  // shop's hours when they don't keep any), for the gaps and the summary.
  const workingRanges = computed(() => {
    const staff = shownStaff.value;
    if (!staff) return null;
    const day = viewDate.value;
    if (!staff.working_hours_enabled) {
      return [{ start: atTime(day, shopSlotMinTime.value), end: atTime(day, shopSlotMaxTime.value) }];
    }
    const ranges = getWorkingRangesForDate(calendarStore.workingHours, staff.id, day);
    return ranges ? ranges.map((r) => ({ start: atTime(day, r.start), end: atTime(day, r.end) })) : [];
  });

  // The time now, kept current while the page is open.
  const now = ref(new Date());
  let tick: ReturnType<typeof setInterval> | null = null;
  onMounted(() => (tick = setInterval(() => (now.value = new Date()), 60000)));
  onUnmounted(() => tick && clearInterval(tick));

  const agendaRows = computed(() =>
    buildAgenda({
      day: viewDate.value,
      cards: dayCards.value.filter((c) => !shownStaffId.value || c.staffId === shownStaffId.value),
      breaks: dayBreaks.value.filter((b) => !shownStaffId.value || b.staffId === shownStaffId.value),
      ranges: workingRanges.value,
      now: now.value,
    }),
  );

  // One therapist: how many bookings, the time booked, their hours.
  const agendaSummary = computed(() => {
    if (!shownStaffId.value) return null;
    const cards = agendaRows.value.filter((r) => r.kind === "card" && !(r as any).item.free) as any[];
    const minutes = cards.reduce((sum, r) => sum + Math.round((r.end.getTime() - r.start.getTime()) / 60000), 0);
    const ranges = workingRanges.value || [];
    const hhmm = (d: Date) => d.toTimeString().slice(0, 5);
    return {
      bookings: cards.length,
      minutes,
      hours: ranges.length ? `${hhmm(ranges[0].start)}–${hhmm(ranges[ranges.length - 1].end)}` : null,
    };
  });

  // The header's title: a therapist is greeted by name; others see the day.
  const phoneTitle = computed(() => {
    if (!isStaffRole.value) return t("scheduler.phone.title");
    const own = (calendarStore.resources as any[]).find((r) => String(r.id) === String(ownStaffId.value));
    const name = greetingName(own?.name);
    const key = greetingKey(now.value.getHours());
    return name ? t(`login.greeting.${key}Name`, { name }) : t(`login.greeting.${key}`);
  });

  // A tap on a card opens the booking; on a gap (front desk), a new booking
  // there; the + button, a new booking at the next quarter hour.
  const openCard = (event: any) => {
    const p = event.extendedProps || {};
    if (p.fullAppointment) {
      phoneSheetEvent.value = event;
    } else if (p.isTimeOffBlock) {
      selectedAppointment.value = { time_off_id: p.timeOffId, staff_id: p.staffId, start_time: event.start, end_time: event.end, reason: p.reason };
      dialogVisible.value = true;
    }
  };
  const staffName = (id: string | null) => (calendarStore.resources as any[]).find((r) => String(r.id) === String(id))?.name || "";
  const openGap = async (start: Date, end: Date) => {
    if (isStaffRole.value || !shownStaffId.value) return;
    const until = new Date(Math.min(end.getTime(), start.getTime() + 60 * 60000));
    await openNewBooking(start, until, shownStaffId.value, staffName(shownStaffId.value));
  };
  const newBookingNow = async () => {
    if (isStaffRole.value) return;
    const start = new Date(viewDate.value);
    const n = new Date();
    if (toLocalDateStr(n) === dayKey.value) start.setHours(n.getHours(), Math.ceil(n.getMinutes() / 15) * 15, 0, 0);
    else start.setHours(Number(String(shopSlotMinTime.value).slice(0, 2)) || 9, 0, 0, 0);
    await openNewBooking(start, new Date(start.getTime() + 60 * 60000), shownStaffId.value, staffName(shownStaffId.value));
  };
  // The tab bar's + (on the calendar, or a new booking from another page):
  // once FullCalendar is there, which writes the booking's times.
  useNewFromLink(() => {
    if (calendarApi.value) return newBookingNow();
    const stop = watch(calendarApi, (api) => {
      if (!api) return;
      stop();
      newBookingNow();
    });
  });

  // --- Columns across (step 4): the chosen number sets each column's width;
  // a sideways pinch on the grid changes it, as do − / + in the ⋮ menu.
  const applyColumns = () => {
    if (isPhone.value) calendarApi.value?.setOption("dayMinWidth", phoneColumnWidth(window.innerWidth));
  };
  watch([phoneColumns, isPhone, fullCalendar], applyColumns);
  let pinchStart: { dx: number; dy: number } | null = null;
  const spread = (e: TouchEvent) => ({ dx: e.touches[0].clientX - e.touches[1].clientX, dy: e.touches[0].clientY - e.touches[1].clientY });
  const onGridTouchStart = (e: TouchEvent) => {
    pinchStart = e.touches.length === 2 ? spread(e) : null;
  };
  const onGridTouchMove = (e: TouchEvent) => {
    if (!pinchStart || e.touches.length !== 2) return;
    const n = pinchColumns(pinchStart, spread(e));
    if (n !== null && n !== phoneColumns.value) {
      setPhoneColumns(n);
      pinchStart = spread(e);
    }
  };
  const onGridTouchEnd = () => {
    pinchStart = null;
  };

  // The booking sheet's buttons: the booking dialog (on its payment tab for
  // «Πληρωμή»), or the client's quick profile.
  const closeSheet = () => (phoneSheetEvent.value = null);
  const sheetEdit = (appt: any) => {
    closeSheet();
    selectedAppointment.value = appt;
    dialogVisible.value = true;
  };
  const sheetPay = (appt: any) => {
    closeSheet();
    selectedAppointment.value = { ...appt, _openTab: "Payment" };
    dialogVisible.value = true;
  };
  const sheetClient = (appt: any) => {
    closeSheet();
    quickProfileClientId.value = appt.client_id;
    quickProfileVisible.value = true;
  };

  return {
    closeSheet, sheetEdit, sheetPay, sheetClient,
    phoneColumns, setPhoneColumns, MIN_COLUMNS, MAX_COLUMNS, onGridTouchStart, onGridTouchMove, onGridTouchEnd,
    headerCompact, onSheetScroll,
    phoneView, setPhoneView, staffChip, staffChips, shownStaffId, agendaRows, agendaSummary, phoneTitle, openCard, openGap, newBookingNow, ownStaffId,
  };
};

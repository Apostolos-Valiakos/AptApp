// The week and month views (Dec 2026): a dropdown picks whose calendar they
// show (a staff member, the sauna or hammam, a room) or «Όλο το προσωπικό».
// One person: the week as seven day columns of their bookings, the month as
// their bookings by day. Everyone: the week as a summary grid (staff by day,
// SchedulerWeekSummary.vue) and the month as one line per day; a click opens
// that day. The day view is unchanged. A therapist (role staff) only ever
// sees their own. The choice is remembered on this device.
import { computed, ref, watch } from "vue";
import type { useSchedulerCore } from "./useSchedulerCore";
import type { useSchedulerPhone } from "./useSchedulerPhone";
import type { useDockedCalendar } from "./useDockedCalendar";
import type { useCalendarData } from "./useCalendarData";
import { FOCUS_ALL, ROOM_FOCUS, daySummaries, lineMatchesFocus, weekSummary } from "../../utils/calendarFocus";
import { placesOf } from "../../utils/capacity";
import { toLocalDateStr } from "../../utils/staffAvailability";

export const FOCUS_KEY = "scheduler.focus";
export const WEEK_VIEW = "timeGridWeek";
export const MONTH_VIEW = "dayGridMonth";
export const DAY_VIEW = "resourceTimeGridDay";

const readFocus = () => {
  try {
    return localStorage.getItem(FOCUS_KEY) || FOCUS_ALL;
  } catch {
    return FOCUS_ALL;
  }
};

export const useCalendarFocus = (
  ctx: ReturnType<typeof useSchedulerCore> & ReturnType<typeof useSchedulerPhone> & ReturnType<typeof useDockedCalendar> & ReturnType<typeof useCalendarData>,
) => {
  const {
    authStore, calendarStore, isStaffRole, currentView, currentStart, currentEnd, fullCalendar, t,
    hasRooms, calendarResources, calendarEvents, timeOffBackgroundEvents, breakBlockEvents, workingHoursBackgroundEvents,
  } = ctx;

  const saved = ref(readFocus());
  // A therapist sees only their own calendar, whatever was saved.
  const focus = computed(() => (isStaffRole.value && authStore.user?.staff_id ? String(authStore.user.staff_id) : saved.value));
  const setFocus = (value: string) => {
    saved.value = value || FOCUS_ALL;
    try {
      localStorage.setItem(FOCUS_KEY, saved.value);
    } catch {
      // Private mode: kept for this visit only.
    }
  };

  const inWeek = computed(() => currentView.value === WEEK_VIEW);
  const inMonth = computed(() => currentView.value === MONTH_VIEW);
  const focusViews = computed(() => inWeek.value || inMonth.value);
  const everyone = computed(() => focus.value === FOCUS_ALL);

  // The dropdown: everyone, then the staff, the shared places and the rooms.
  const focusOptions = computed(() => {
    const active = (calendarStore.resources || []).filter((r: any) => r.is_active);
    const staff = active.filter((r: any) => placesOf(r) <= 1);
    const places = active.filter((r: any) => placesOf(r) > 1);
    const rooms = hasRooms.value ? (calendarStore.rooms || []).filter((r: any) => r.is_active) : [];
    const group = (label: string, items: { label: string; value: string }[]) => (items.length ? [{ label, items }] : []);
    return [
      { label: t("scheduler.focus.everyoneGroup"), items: [{ label: t("scheduler.focus.everyone"), value: FOCUS_ALL }] },
      ...group(t("scheduler.focus.staff"), staff.map((r: any) => ({ label: r.name, value: String(r.id) }))),
      ...group(t("scheduler.focus.places"), places.map((r: any) => ({ label: r.name, value: String(r.id) }))),
      ...group(t("scheduler.focus.rooms"), rooms.map((r: any) => ({ label: r.name, value: `${ROOM_FOCUS}${r.id}` }))),
    ];
  });
  // Someone saved who's gone (left, or a room turned off): everyone again.
  watch(focusOptions, (groups) => {
    if (isStaffRole.value || saved.value === FOCUS_ALL) return;
    const known = groups.some((g) => g.items.some((o) => o.value === saved.value));
    if (known === false && (calendarStore.resources || []).length) setFocus(FOCUS_ALL);
  });
  const focusLabel = computed(() => focusOptions.value.flatMap((g) => g.items).find((o) => o.value === focus.value)?.label || "");

  // The shown days (the end is the day after the last one).
  const shownDays = computed(() => {
    const days: string[] = [];
    if (!currentStart.value || !currentEnd.value) return days;
    const last = toLocalDateStr(currentEnd.value);
    const d = new Date(`${toLocalDateStr(currentStart.value)}T12:00:00`);
    while (toLocalDateStr(d) < last && days.length < 42) {
      days.push(toLocalDateStr(d));
      d.setDate(d.getDate() + 1);
    }
    return days;
  });

  // Everyone in the week: the grid instead of the calendar.
  const showWeekSummary = computed(() => inWeek.value && everyone.value);
  const weekRows = computed(() => (showWeekSummary.value ? weekSummary(calendarStore.events || [], calendarResources.value, shownDays.value) : []));

  // Everyone in the month: one clickable line per day with bookings.
  const monthSummaryEvents = computed(() =>
    daySummaries(calendarStore.events || [], shownDays.value)
      .filter((d) => d.bookings > 0)
      .map((d) => ({
        id: `day-summary-${d.date}`,
        start: d.date,
        allDay: true,
        title: t("scheduler.focus.daySummary", { bookings: d.bookings, staff: d.staff }),
        classNames: ["fc-day-summary"],
        // FullCalendar colours a card's text itself (white by default).
        backgroundColor: "var(--p-primary-50)",
        borderColor: "var(--p-primary-200)",
        textColor: "#1f2937",
        editable: false,
        extendedProps: { daySummary: d.date },
      })),
  );

  const lineOf = (e: any) => e.extendedProps?.fullAppointment?.services?.[e.extendedProps?.serviceIndex];
  // What the calendar draws: the day view as before; the week and month, the
  // chosen person's bookings and blocks, or for everyone the month's lines.
  const shownEvents = computed(() => {
    if (!focusViews.value) {
      return [...calendarEvents.value, ...timeOffBackgroundEvents.value, ...breakBlockEvents.value, ...workingHoursBackgroundEvents.value];
    }
    if (everyone.value) return inMonth.value ? monthSummaryEvents.value : [];
    const mine = calendarEvents.value.filter((e: any) => lineMatchesFocus(lineOf(e), focus.value));
    // Their leave and blocks, in the week only (the month lists bookings).
    const theirs = (list: any[]) => list.filter((e: any) => String(e.resourceId || e.extendedProps?.staffId || "") === focus.value);
    return inWeek.value ? [...mine, ...theirs(timeOffBackgroundEvents.value), ...theirs(breakBlockEvents.value)] : mine;
  });

  // A new booking from an empty slot of one person's week: on them.
  const focusStaffId = computed(() => (focusViews.value && !everyone.value && !focus.value.startsWith(ROOM_FOCUS) ? focus.value : null));
  const focusRoomId = computed(() => (focusViews.value && focus.value.startsWith(ROOM_FOCUS) ? focus.value.slice(ROOM_FOCUS.length) : null));

  /** Opens one day in the day view (a summary cell or line was clicked). */
  const openDay = (date: string) => {
    const api = fullCalendar.value?.getApi?.();
    if (!api) return;
    api.changeView(DAY_VIEW, date);
    currentView.value = DAY_VIEW;
  };

  return {
    focus, setFocus, focusOptions, focusLabel, focusViews, showWeekSummary, weekRows, shownDays, shownEvents,
    focusStaffId, focusRoomId, openDay,
  };
};

// Staff notifications (server/domain/staffNotifications.js, docs/mobile/
// ONE_APP_PLAN.md step 6): what a booking's change means for whom, and the
// waitlist announced once per freed time.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const { bookingEvents, announceBookableWaitlist, kindsFor, setNotifier } = createRequire(import.meta.url)("../../server/domain/staffNotifications.js");

const line = (staff_id: string, start: string, service = "Holistic") => ({ staff_id, start: new Date(start).toISOString(), service });
const booking = (lines: any[], status = "confirmed") => ({ shop_id: "s1", status, client: "Ελένη Π", lines });
const kinds = (events: any[]) => events.map((e) => [e.kind, e.staffIds?.join(",") || (e.desk ? "desk" : "")]);

describe("which kinds each role can get", () => {
  it("therapists: their bookings moved or cancelled, their client arrived; desk: online bookings, waitlist, chat", () => {
    expect(kindsFor("staff")).toEqual(["booking_moved", "booking_cancelled", "client_arrived"]);
    expect(kindsFor("frontdesk")).toEqual(["online_booking", "waitlist_bookable", "chat_message"]);
    expect(kindsFor("admin")).toEqual(kindsFor("frontdesk"));
    expect(kindsFor("client")).toEqual([]);
  });
});

describe("a booking's change", () => {
  const at11 = booking([line("anna", "2031-03-10T11:00:00+02:00")]);

  it("a new booking made by the shop: nobody (not one of the therapists' kinds)", () => {
    expect(bookingEvents(null, at11)).toEqual([]);
  });

  it("moved to another time: its therapist", () => {
    const events = bookingEvents(at11, booking([line("anna", "2031-03-10T12:00:00+02:00")]));
    expect(kinds(events)).toEqual([["booking_moved", "anna"]]);
    expect(events[0].body).toContain("→");
  });

  it("moved to another therapist: both hear, one as cancelled for them, the other as new", () => {
    const events = bookingEvents(at11, booking([line("maria", "2031-03-10T11:00:00+02:00")]));
    expect(kinds(events)).toEqual([["booking_cancelled", "anna"], ["booking_moved", "maria"]]);
  });

  it("cancelled, or deleted: its therapists", () => {
    expect(kinds(bookingEvents(at11, booking(at11.lines, "cancelled")))).toEqual([["booking_cancelled", "anna"]]);
    expect(kinds(bookingEvents(at11, null))).toEqual([["booking_cancelled", "anna"]]);
  });

  it("nothing about who or when changed (notes, a payment): nobody", () => {
    expect(bookingEvents(at11, booking(at11.lines))).toEqual([]);
  });

  it("by the client online: the front desk too", () => {
    expect(kinds(bookingEvents(null, at11, { byClient: true }))).toEqual([["online_booking", "desk"]]);
    expect(kinds(bookingEvents(at11, booking(at11.lines, "cancelled"), { byClient: true }))).toEqual([
      ["booking_cancelled", "anna"],
      ["online_booking", "desk"],
    ]);
    expect(kinds(bookingEvents(at11, booking([line("anna", "2031-03-10T12:00:00+02:00")]), { byClient: true }))).toEqual([
      ["booking_moved", "anna"],
      ["online_booking", "desk"],
    ]);
  });

  it("an already cancelled booking changed again: nobody", () => {
    expect(bookingEvents(booking(at11.lines, "cancelled"), booking(at11.lines, "cancelled"))).toEqual([]);
  });
});

describe("the waitlist, announced once per freed time", () => {
  // A fake database: the entries' marks, and the notification rows written.
  const fakeDb = () => {
    const marked = new Set<string>();
    const sent: string[] = [];
    return {
      marked,
      sent,
      query: async (text: string, params: any[]) => {
        if (text.startsWith("UPDATE waitlist_entries SET bookable_notified_at = NULL")) {
          for (const id of [...marked]) if (!params[1].includes(id)) marked.delete(id);
          return { rows: [] };
        }
        if (text.includes("SET bookable_notified_at = NOW()")) {
          const fresh = params[1].filter((id: string) => !marked.has(id));
          fresh.forEach((id: string) => marked.add(id));
          return { rows: fresh.map((id: string) => ({ id })) };
        }
        if (text.startsWith("SELECT id FROM users WHERE shop_id")) return { rows: [{ id: "desk1" }] };
        if (text.startsWith("SELECT id FROM users")) return { rows: [{ id: "desk1" }] };
        if (text.startsWith("INSERT INTO staff_notifications")) {
          sent.push(params[4]);
          return { rows: [] };
        }
        return { rows: [] };
      },
    };
  };

  it("bookable entries are announced once; one that stops being bookable can be announced again later", async () => {
    setNotifier({ emit: () => {}, send: async () => 0 });
    const db = fakeDb();
    let bookable = ["e1", "e2"];
    const entries = async () => bookable;
    expect(await announceBookableWaitlist("s1", entries, db)).toBe(2);
    expect(db.sent[0]).toContain("2 πελάτες");
    expect(await announceBookableWaitlist("s1", entries, db)).toBe(0); // the same ones: not again
    bookable = ["e2"];
    expect(await announceBookableWaitlist("s1", entries, db)).toBe(0);
    bookable = ["e1", "e2"]; // e1 bookable again after it wasn't
    expect(await announceBookableWaitlist("s1", entries, db)).toBe(1);
    expect(db.sent.at(-1)).toContain("Ένας πελάτης");
  });
});

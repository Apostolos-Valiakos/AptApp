// Staff notifications (docs/mobile/ONE_APP_PLAN.md step 6): the list behind
// the bell on staff pages, and which kinds this login has switched off (on
// the profile). The server sends them; a live event (stores/chat.ts,
// "staff-notifications-changed") reloads the list.
import { defineStore } from "pinia";
import { api } from "../api/http";

export type StaffNotification = { id: string; type: string; title: string; body: string; url: string | null; read_at: string | null; created_at: string };

export const useStaffNotificationsStore = defineStore("staffNotifications", {
  state: () => ({
    items: [] as StaffNotification[],
    unread: 0,
    loaded: false,
    // The kinds this login can get and the ones switched off.
    kinds: [] as string[],
    off: [] as string[],
  }),
  actions: {
    async load() {
      try {
        const data = await api.get("/api/v1/staff-notifications");
        this.items = data?.items || [];
        this.unread = Number(data?.unread_count || 0);
        this.loaded = true;
      } catch {
        // Offline or refused: the bell keeps what it had.
      }
    },
    async read(item: StaffNotification) {
      if (item.read_at) return;
      item.read_at = new Date().toISOString();
      this.unread = Math.max(0, this.unread - 1);
      await api.put(`/api/v1/staff-notifications/${item.id}/read`).catch(() => {});
    },
    async readAll() {
      const now = new Date().toISOString();
      for (const item of this.items) item.read_at ||= now;
      this.unread = 0;
      await api.put("/api/v1/staff-notifications/read-all").catch(() => {});
    },
    async loadSettings() {
      const data = await api.get("/api/v1/staff-notifications/settings");
      this.kinds = data?.kinds || [];
      this.off = data?.off || [];
    },
    /** Switches one kind on or off; back as it was if it can't be saved. */
    async setKind(kind: string, on: boolean) {
      const before = [...this.off];
      this.off = on ? this.off.filter((k) => k !== kind) : [...new Set([...this.off, kind])];
      try {
        await api.put("/api/v1/staff-notifications/settings", { off: this.off });
      } catch (err) {
        this.off = before;
        throw err;
      }
    },
  },
});

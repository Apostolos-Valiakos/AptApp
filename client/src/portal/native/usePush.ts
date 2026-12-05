// Shop announcements on the phone through Firebase Cloud Messaging
// (docs/redesign/ANDROID_HANDOFF.md §1): wired in, but off until the owner
// adds the keys. The portal build sets VITE_FCM_ENABLED when
// android/app/google-services.json is there (vite.config.mjs); without it the
// app never registers, since Android stops an app that asks for a push token
// with no Firebase set up.
//
// - Register: after the notification permission is granted (asked after the
//   first booking, see useReminders), the token goes to POST /portal/push-device.
// - A tap opens the notification's page (`url`, e.g. /portal/bookings/<id>).
// - Logout removes the token from the server (unregister).
// Reminders don't come this way: the phone schedules those itself.
// Staff logins in the same app (docs/mobile/ONE_APP_PLAN.md step 6) register
// their phone for their own notifications, at the staff address.
import { PushNotifications } from "@capacitor/push-notifications";
import type { Router } from "vue-router";
import { api } from "../../api/http";
import { useAuthStore } from "../../stores/auth";
import { isNative, quietly } from "./platform";

/** Where this login's phone is registered: a client's, or a staff login's. */
export const pushDeviceUrl = () =>
  useAuthStore().isClient ? "/api/v1/portal/push-device" : "/api/v1/staff-notifications/push-device";

const TOKEN_KEY = "portal.pushToken";
let listening = false;

/** Whether this build has Firebase (google-services.json was there when it was built). */
export const fcmConfigured = () => String(import.meta.env.VITE_FCM_ENABLED || "") === "true";

const savedToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};
const saveToken = (token: string | null) => {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
};

export const usePush = () => {
  const available = isNative() && fcmConfigured();

  /** Registers this phone for announcements (only with the permission already granted). */
  const register = async (router: Router) => {
    if (!available) return;
    const permission = await quietly(() => PushNotifications.checkPermissions());
    if (permission?.receive !== "granted") return;
    if (!listening) {
      listening = true;
      await quietly(() =>
        PushNotifications.addListener("registration", async ({ value }) => {
          saveToken(value);
          await api.post(pushDeviceUrl(), { token: value, platform: "android" }).catch(() => {});
        }),
      );
      await quietly(() =>
        PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
          const url = notification.data?.url;
          if (typeof url === "string" && (url.startsWith("/portal") || url.startsWith("/app"))) router.push(url);
        }),
      );
    }
    await quietly(() => PushNotifications.register());
  };

  /** Takes this phone off the client's devices (logout). */
  const unregister = async () => {
    const token = savedToken();
    saveToken(null);
    if (!available) return;
    if (token) await api.request("DELETE", pushDeviceUrl(), { token }).catch(() => {});
    await quietly(() => PushNotifications.unregister());
  };

  /** Asks for the phone's permission (a staff login turning it on from the profile), then registers. */
  const enable = async (router: Router) => {
    if (!available) return false;
    const asked = await quietly(() => PushNotifications.requestPermissions());
    if (asked?.receive !== "granted") return false;
    await register(router);
    return true;
  };

  /** Whether the phone allows notifications for the app. */
  const allowed = async () => (available ? (await quietly(() => PushNotifications.checkPermissions()))?.receive === "granted" : false);

  return { available, register, unregister, enable, allowed };
};

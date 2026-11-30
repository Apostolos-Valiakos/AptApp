// The staff app's pages, who sees each one, and how phones show them: the
// computer's top bar, the phone's tab bar and its «Περισσότερα» page all read
// this one list, so they can't disagree (docs/mobile/MOBILE_PLAN.md step 2).
// What a role may open is still decided by the router's guard and the server;
// this only decides what's offered.
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useAuthStore } from "../stores/auth";

export type NavGroup = "shop" | "sales" | "reports" | "platform";
export type NavItem = {
  label: string;
  path: string;
  icon: string;
  /** Where «Περισσότερα» lists it on a phone. */
  group: NavGroup;
  ownerOnly?: boolean;
  frontdeskOnly?: boolean;
  financialsOnly?: boolean;
  platformOnly?: boolean;
  hideFromStaff?: boolean;
  hideFromAdmin?: boolean;
  clientOnly?: boolean;
};
export type PhoneTab = { key: string; label: string; path: string; icon: string };

export const useNavItems = () => {
  const { t } = useI18n();
  const authStore = useAuthStore();

  const navItems = computed<NavItem[]>(() => [
    { label: t("nav.calendar"), path: "/app/scheduler", icon: "pi pi-calendar", group: "shop" },
    { label: t("nav.staff"), path: "/app/staff", ownerOnly: true, icon: "pi pi-users", group: "shop" },
    { label: t("nav.services"), path: "/app/services", ownerOnly: true, icon: "pi pi-wrench", group: "shop" },
    { label: t("nav.clients"), path: "/app/clients", ownerOnly: true, icon: "pi pi-address-book", group: "shop" },
    { label: t("nav.products"), path: "/app/products", ownerOnly: true, icon: "pi pi-box", group: "shop" },
    { label: t("nav.giftCards"), path: "/app/gift-cards", ownerOnly: true, icon: "pi pi-ticket", group: "sales" },
    { label: t("nav.membershipTiers"), path: "/app/membership-tiers", ownerOnly: true, icon: "pi pi-id-card", group: "sales" },
    { label: t("nav.dailyReport"), path: "/app/daily-report", ownerOnly: true, frontdeskOnly: true, icon: "pi pi-wallet", group: "reports" },
    { label: t("nav.expenses"), path: "/app/expenses", ownerOnly: true, frontdeskOnly: true, icon: "pi pi-receipt", group: "reports" },
    { label: t("nav.packages"), path: "/app/packages", ownerOnly: true, icon: "pi pi-clone", group: "sales" },
    { label: t("nav.qrScanner"), path: "/app/qr-scanner", hideFromStaff: true, hideFromAdmin: true, icon: "pi pi-qrcode", group: "sales" },
    { label: t("nav.analytics"), path: "/app/financials", financialsOnly: true, icon: "pi pi-chart-bar", group: "reports" },
    { label: t("nav.platform"), path: "/app/platform/shops", platformOnly: true, icon: "pi pi-building", group: "platform" },
    { label: t("nav.demoRequests"), path: "/app/platform/demo-requests", platformOnly: true, icon: "pi pi-inbox", group: "platform" },
    { label: t("nav.myPortal"), path: "/portal/home", clientOnly: true, icon: "pi pi-home", group: "shop" },
  ]);

  const visibleNavItems = computed(() => {
    if (!authStore.isAuthenticated) return [];
    return navItems.value.filter((item) => {
      if (authStore.isClient) return !!item.clientOnly;
      if (item.clientOnly) return false;
      if (item.ownerOnly && !authStore.isShopAdmin) return false;
      if (item.financialsOnly && !authStore.isAnalyticsAllowed) return false;
      if (item.frontdeskOnly && authStore.user?.role !== "frontdesk") return false;
      if (item.hideFromAdmin && authStore.isAnalyticsAllowed) return false;
      if (item.platformOnly && !authStore.isOwner) return false;
      if (item.hideFromStaff && authStore.isStaff) return false;
      return true;
    });
  });

  // The phone's tab bar, by role. Staff: their day and their profile. The
  // owner: the platform's two pages. Everyone else: the calendar, clients,
  // the money page they can open (the daily report for the front desk, the
  // analytics for admins) and «Περισσότερα».
  const MORE: PhoneTab = { key: "more", label: t("nav.more"), path: "/app/more", icon: "pi pi-th-large" };
  const phoneTabs = computed<PhoneTab[]>(() => {
    if (!authStore.isAuthenticated || authStore.isClient) return [];
    const shown = (path: string) => visibleNavItems.value.find((i) => i.path === path);
    const tab = (key: string, path: string, label?: string): PhoneTab | null => {
      const item = shown(path);
      return item ? { key, label: label ?? item.label, path: item.path, icon: item.icon } : null;
    };
    if (authStore.isStaff) {
      return [
        { key: "day", label: t("nav.myDay"), path: "/app/scheduler", icon: "pi pi-calendar" },
        { key: "profile", label: t("nav.profile"), path: "/app/profile", icon: "pi pi-user" },
      ];
    }
    if (authStore.isOwner) {
      return [tab("shops", "/app/platform/shops"), tab("demo", "/app/platform/demo-requests"), { ...MORE, label: t("nav.more") }].filter(Boolean) as PhoneTab[];
    }
    const money = tab("money", "/app/daily-report", t("nav.till")) || tab("money", "/app/financials");
    return [tab("calendar", "/app/scheduler"), tab("clients", "/app/clients"), money, { ...MORE, label: t("nav.more") }].filter(Boolean) as PhoneTab[];
  });

  // «Περισσότερα»: every page the role can open that isn't a tab, by group.
  const moreGroups = computed(() => {
    const tabPaths = new Set(phoneTabs.value.map((tab) => tab.path));
    const order: NavGroup[] = ["shop", "sales", "reports", "platform"];
    return order
      .map((group) => ({ group, label: t(`nav.groups.${group}`), items: visibleNavItems.value.filter((i) => i.group === group && !tabPaths.has(i.path)) }))
      .filter((g) => g.items.length);
  });

  return { navItems, visibleNavItems, phoneTabs, moreGroups };
};

import { createRouter, createWebHistory, type RouterHistory } from "vue-router";
import { defineAsyncComponent, defineComponent, h } from "vue";
import { useAuthStore } from "../stores/auth";
import { useThemeStore } from "../stores/themes";
import { portalRoute } from "../portal/portalRoute";

// Views: the login stays eager (first paint), the rest are lazy-loaded chunks.
// The staff frame (Layout: the menu, live updates, chat, the offline banner)
// is one too, so a client's phone (the Android app) never downloads it: the
// login and sign-up pages sit outside it.
const Layout = () => import("../components/Layout.vue");
const IndexView = () => import("../views/IndexView.vue");
// The password gate only matters to admins: downloaded with the page it guards.
const SensitiveGate = defineAsyncComponent(() => import("../components/SensitiveGate.vue"));
import LoginView from "../views/LoginView.vue";
const SchedulerView = () => import("../views/SchedulerView.vue");
const StaffView = () => import("../views/StaffView.vue");
const StaffScheduleView = () => import("../views/StaffScheduleView.vue");
const ClientsView = () => import("../views/ClientsView.vue");
const ServicesView = () => import("../views/ServicesView.vue");
const ProductsView = () => import("../views/ProductsView.vue");
const GiftCardsView = () => import("../views/GiftCardsView.vue");
// Opens only after the password is retyped, every time; the page itself (and
// its requests) doesn't start before that.
const sensitive = (load: () => Promise<any>) => {
  const Page = defineAsyncComponent(load);
  return defineComponent({ render: () => h(SensitiveGate, null, { default: () => h(Page) }) });
};
const FinancialsView = sensitive(() => import("../components/FinancialsView.vue"));
const profileView = () => import("../views/profileView.vue");
const MoreView = () => import("../views/MoreView.vue");
import { PHONE_MAX_WIDTH } from "../composables/useIsPhone";
const SignupView = () => import("../views/SignupView.vue");
const ShopsView = () => import("../views/ShopsView.vue");
const MembershipTiersView = () => import("../views/MembershipTiersView.vue");
const DailyReportView = () => import("../views/DailyReportView.vue");
const PackageTypesView = () => import("../views/PackageTypesView.vue");
const ExpensesView = () => import("../views/ExpensesView.vue");
const MembershipReportView = sensitive(() => import("../views/MembershipReportView.vue"));
const QrScannerView = () => import("../views/QrScannerView.vue");
const DemoRequestsView = () => import("../views/DemoRequestsView.vue");
const ProductUsageView = sensitive(() => import("../views/ProductUsageView.vue"));
const BonusReportView = sensitive(() => import("../views/BonusReportView.vue"));

const routes = [
  { path: "/login", name: "login", component: LoginView, meta: { bare: true } },
  { path: "/signup", name: "Signup", component: SignupView },
  {
    path: "/",
    component: Layout, // Το Layout αγκαλιάζει τα πάντα
    children: [
      {
        path: "", // Αυτό είναι το "/"
        name: "home",
        component: IndexView,
      },
      {
        path: "app", // Εσωτερικές σελίδες
        meta: { requiresAuth: true },
        children: [
          { path: "scheduler", component: SchedulerView, meta: { phoneOwnHeader: true } },
          { path: "staff", component: StaffView },
          // Pages outside the menu name themselves in the phone header (phoneTitle,
          // an i18n key) and may light the tab they are opened from (phoneTab).
          { path: "staff-schedule", component: StaffScheduleView, meta: { phoneTitle: "staffSchedule.title" } },
          { path: "clients", component: ClientsView },
          { path: "services", component: ServicesView },
          { path: "products", component: ProductsView },
          {
            path: "product-usage",
            component: ProductUsageView,
            meta: { requiresAnalytics: true, phoneTitle: "productUsage.title" },
          },
          { path: "gift-cards", component: GiftCardsView },
          {
            path: "financials",
            component: FinancialsView,
            meta: { requiresAnalytics: true },
          },
          {
            path: "membership-tiers",
            component: MembershipTiersView,
            meta: { requiresShopAdmin: true },
          },
          { path: "daily-report", component: DailyReportView },
          {
            path: "expenses",
            component: ExpensesView,
            meta: { requiresShopAdmin: true },
          },
          {
            path: "packages",
            component: PackageTypesView,
            meta: { requiresShopAdmin: true },
          },
          {
            path: "membership-report",
            component: MembershipReportView,
            meta: { requiresAnalytics: true, phoneTitle: "membershipReport.title", phoneTab: "/app/financials" },
          },
          {
            path: "bonus-report",
            component: BonusReportView,
            meta: { requiresAnalytics: true, phoneTitle: "bonus.title", phoneTab: "/app/financials" },
          },
          { path: "qr-scanner", component: QrScannerView },
          {
            path: "platform/shops",
            component: ShopsView,
            meta: { requiresOwner: true },
          },
          {
            path: "platform/demo-requests",
            component: DemoRequestsView,
            meta: { requiresOwner: true },
          },
          { path: "profile", component: profileView },
          // Phones only: every page that isn't a tab (design B, MOBILE_PLAN step 2).
          { path: "more", component: MoreView, meta: { phoneOnly: true } },
        ],
      },
    ],
  },
  // The client portal: the same routes as the Android app (portal/portalRoute.ts).
  portalRoute,
  // Redirects για να μη σπάνε τα παλιά links - ΠΡΟΣΟΧΗ ΣΤΑ "/"
  { path: "/scheduler", redirect: "/app/scheduler" },
  { path: "/staff", redirect: "/app/staff" },
  { path: "/clients", redirect: "/app/clients" },
  { path: "/services", redirect: "/app/services" },
  { path: "/products", redirect: "/app/products" },
  { path: "/financials", redirect: "/app/financials" },
  { path: "/profile", redirect: "/app/profile" },
];

// The only pages of the staff app a plain "staff" login may open.
const STAFF_PAGES = ["/app/scheduler", "/app/profile"];

// The Android app (`npm run build:portal`, docs/mobile/ONE_APP_PLAN.md) is
// this same app: every role logs in there and lands on its own screens.
export const NATIVE_APP = import.meta.env.MODE === "portal";

/** Where a login lands: the portal for a client, the platform for the owner, else the calendar. */
export const homeFor = (auth: ReturnType<typeof useAuthStore>) =>
  !auth.isAuthenticated ? "/login" : auth.isClient ? "/portal/home" : auth.isOwner ? "/app/platform/shops" : "/app/scheduler";

// `history`: the browser's in the app; tests pass a memory history. `native`:
// the Android app, which has no public home page at "/" and no server behind
// its addresses: "/" and any unknown address go to the login's own home.
export const createAppRouter = (history: RouterHistory = createWebHistory(), { native = NATIVE_APP } = {}) => {
  const router = createRouter({
    history,
    routes: native ? [...routes, { path: "/:rest(.*)*", redirect: "/" }] : routes,
  });

  router.beforeEach((to, from, next) => {
    const authStore = useAuthStore();

    if (native && to.path === "/") return next(homeFor(authStore));

    // The public home page at "/" is a separate static site (landing/, served
    // by the server), so going there from inside the app (logo, logout) is a
    // full page load. Only for in-app navigation: when the server itself hands
    // "/" to the app (landing not built, or the Vite dev server), IndexView
    // shows instead, with no reload loop.
    // In development the page runs on its own server (VITE_LANDING_URL, see
    // client/.env.development), so "/" always goes there.
    const landingUrl = import.meta.env.VITE_LANDING_URL as string | undefined;
    if (to.path === "/" && (landingUrl || from.matched.length > 0)) {
      window.location.assign(landingUrl || "/");
      return next(false);
    }

    if (to.meta.requiresAuth && !authStore.isAuthenticated) {
      return next("/login");
    }

    if (to.path === "/login" && authStore.isAuthenticated) {
      if (authStore.isClient) return next("/portal/home");
      return next(authStore.isOwner ? "/app/platform/shops" : "/app/scheduler");
    }

    if (to.path.startsWith("/app") && authStore.isClient) {
      return next("/portal/home");
    }

    if (authStore.isStaff && to.path.startsWith("/app") && !STAFF_PAGES.includes(to.path)) {
      return next("/app/scheduler");
    }

    if (to.meta.requiresAnalytics && !authStore.isAnalyticsAllowed) {
      return next("/app/scheduler");
    }

    if (to.meta.requiresShopAdmin && !authStore.isShopAdmin) {
      return next("/app/scheduler");
    }

    if (to.meta.requiresOwner && !authStore.isOwner) {
      return next("/app/scheduler");
    }

    // A computer, and a phone set to the classic look, have the top bar's menu instead.
    if (to.meta.phoneOnly && (window.innerWidth >= PHONE_MAX_WIDTH || useThemeStore().phoneClassic)) {
      return next(authStore.isOwner ? "/app/platform/shops" : "/app/scheduler");
    }

    if (
      to.path.startsWith("/portal") &&
      !authStore.isClient &&
      authStore.isAuthenticated
    ) {
      return next("/app/scheduler");
    }

    next();
  });

  return router;
};

const router = createAppRouter();
export default router;

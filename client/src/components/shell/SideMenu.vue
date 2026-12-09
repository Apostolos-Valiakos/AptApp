<template>
  <!-- The side menu (docs/redesign/WEB_REDESIGN_PLAN.md step 2), when the shop
       puts its menu on the side. The new design draws it dark in the shop's
       hue; «Κλασική» in today's bar colours. Collapsible to icons, with the
       page's name in a dark label on hover. -->
  <aside
    class="side-menu"
    :class="[design === 'new' ? 'sm-new' : 'sm-classic', collapsed ? 'sm-collapsed' : '']"
    data-testid="side-menu"
    :data-collapsed="collapsed ? 'true' : 'false'"
  >
    <div class="sm-brand">
      <template v-if="!collapsed">
        <router-link :to="home" class="sm-brand-link" data-testid="side-menu-brand">
          <template v-if="design === 'new'">
            <span v-if="pureBrand" class="sm-word" role="img" aria-label="Pure"></span>
            <span v-else class="sm-shop-name">{{ shopName }}</span>
          </template>
          <span v-else class="sm-logo"><img src="../../../static/logo for photos-02.png" alt="" /></span>
        </router-link>
      </template>
      <button
        type="button"
        class="sm-icon-btn"
        :aria-label="collapsed ? t('nav.expandMenu') : t('nav.collapseMenu')"
        :aria-expanded="!collapsed"
        data-testid="side-menu-toggle"
        @click="toggle"
        @mouseenter="showLabel($event, collapsed ? t('nav.expandMenu') : t('nav.collapseMenu'))"
        @mouseleave="hideLabel"
      >
        <i :class="collapsed ? 'pi pi-angle-double-right' : 'pi pi-angle-double-left'"></i>
      </button>
    </div>

    <nav class="sm-nav" :aria-label="t('nav.menu')">
      <template v-for="(g, n) in groups" :key="g.group">
        <div v-if="collapsed && n > 0" class="sm-sep"></div>
        <div v-if="!collapsed" class="sm-group-title" :class="n === 0 ? 'mt-0' : ''">{{ t(`nav.groups.${g.group}`) }}</div>
        <router-link
          v-for="item in g.items"
          :key="item.path"
          :to="item.path"
          class="sm-link"
          active-class="sm-on"
          :data-testid="`side-menu-link-${item.path}`"
          @mouseenter="collapsed && showLabel($event, item.label)"
          @mouseleave="hideLabel"
          @click="hideLabel"
        >
          <i :class="item.icon"></i>
          <span v-if="!collapsed" class="truncate">{{ item.label }}</span>
          <span v-else class="sr-only">{{ item.label }}</span>
        </router-link>
      </template>
    </nav>

    <!-- The user: avatar, name and role, then the bell, the language and
         signing out as icons. Collapsed: the avatar and the bell only. -->
    <div class="sm-foot" data-testid="side-menu-foot">
      <router-link
        to="/app/profile"
        class="sm-me"
        data-testid="side-menu-profile"
        @mouseenter="collapsed && showLabel($event, displayName)"
        @mouseleave="hideLabel"
      >
        <span class="sm-avatar">{{ initials }}</span>
        <span v-if="!collapsed" class="min-w-0">
          <b class="block truncate" data-testid="side-menu-name">{{ displayName }}</b>
          <small class="block truncate" data-testid="side-menu-role">{{ roleLabel }}</small>
        </span>
      </router-link>
      <div class="sm-tools">
        <StaffNotificationBell />
        <template v-if="!collapsed">
          <button
            type="button"
            class="sm-icon-btn"
            :aria-label="t('nav.language')"
            data-testid="side-menu-language"
            @click="toggleLocale"
            @mouseenter="showLabel($event, locale === 'el' ? 'English' : 'Ελληνικά')"
            @mouseleave="hideLabel"
          >
            <span class="text-[11px] font-bold">{{ locale === "el" ? "EN" : "EL" }}</span>
          </button>
          <button
            type="button"
            class="sm-icon-btn"
            :aria-label="t('nav.logout')"
            data-testid="logout"
            @click="emit('logout')"
            @mouseenter="showLabel($event, t('nav.logout'))"
            @mouseleave="hideLabel"
          >
            <i class="pi pi-sign-out"></i>
          </button>
        </template>
      </div>
    </div>

    <Teleport to="body">
      <div
        v-if="label"
        class="sm-label"
        :class="design === 'new' ? 'sm-label-new' : 'sm-label-classic'"
        :style="{ top: `${label.top}px`, left: `${label.left}px` }"
        role="tooltip"
        data-testid="side-menu-label"
      >
        {{ label.text }}
      </div>
    </Teleport>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useAuthStore } from "../../stores/auth";
import { useNavItems, type NavGroup, type NavItem } from "../../composables/useNavItems";
import { useLocaleToggle } from "../../composables/useLocaleToggle";
import { useSideMenu } from "../../composables/useSideMenu";
import StaffNotificationBell from "../StaffNotificationBell.vue";

defineProps<{ design: "new" | "classic" }>();
const emit = defineEmits<{ logout: [] }>();

const { t, locale } = useI18n();
const auth = useAuthStore();
const { visibleNavItems } = useNavItems();
const toggleLocale = useLocaleToggle();
const { collapsed, toggle } = useSideMenu();

const home = computed(() => (auth.isOwner ? "/app/platform/shops" : "/app/scheduler"));
const shopName = computed(() => auth.user?.shopName || auth.user?.shop_name || "");
// Pure's own wordmark for Pure (and the platform's owner); any other shop's
// name in serif.
const pureBrand = computed(() => !shopName.value || /^pure\b/i.test(shopName.value.trim()));
const displayName = computed(() => auth.user?.display_name || auth.user?.username || "");
const initials = computed(() =>
  displayName.value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w: string) => w.charAt(0).toUpperCase())
    .join(""),
);
const roleLabel = computed(() => (auth.user?.role ? t(`nav.roles.${auth.user.role}`) : ""));

// The items by the groups the phone's «Περισσότερα» uses, in menu order.
const groups = computed(() => {
  const out: { group: NavGroup; items: NavItem[] }[] = [];
  for (const item of visibleNavItems.value) {
    const same = out.find((g) => g.group === item.group);
    if (same) same.items.push(item);
    else out.push({ group: item.group, items: [item] });
  }
  return out;
});

// The hover label: drawn on the page's body, so the menu's own scrolling
// never cuts it.
const label = ref<{ text: string; top: number; left: number } | null>(null);
const showLabel = (event: MouseEvent, text: string) => {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  label.value = { text, top: box.top + box.height / 2, left: box.right + 10 };
};
const hideLabel = () => (label.value = null);
</script>

<style scoped>
.side-menu {
  position: sticky;
  top: 0;
  height: 100vh;
  width: 240px;
  flex: none;
  display: flex;
  flex-direction: column;
  padding: 16px 12px 14px;
  color: var(--sm-ink);
  background: var(--sm-bg);
  transition: width 0.15s ease;
  z-index: 50;
}
.sm-collapsed {
  width: 68px;
  padding-left: 10px;
  padding-right: 10px;
}
.sm-new {
  --sm-bg: radial-gradient(140% 50% at 0% 0%, var(--w-hdr-glow) 0%, transparent 60%), var(--w-hdr);
  --sm-ink: var(--w-hdr-ink);
  --sm-dim: var(--w-hdr-ink-dim);
  --sm-line: var(--w-hdr-line);
  --sm-on-bg: var(--w-acc);
  --sm-on-ink: #ffffff;
  --sm-hover: rgba(255, 255, 255, 0.07);
  --sm-avatar-bg: var(--w-hdr-ink);
  --sm-avatar-ink: var(--w-hdr);
}
.sm-classic {
  --sm-bg: linear-gradient(180deg, var(--p-primary-color), var(--p-primary-600));
  --sm-ink: #ffffff;
  --sm-dim: rgba(255, 255, 255, 0.9);
  --sm-line: rgba(255, 255, 255, 0.2);
  --sm-on-bg: rgba(255, 255, 255, 0.25);
  --sm-on-ink: #ffffff;
  --sm-hover: rgba(255, 255, 255, 0.1);
  --sm-avatar-bg: var(--p-primary-100);
  --sm-avatar-ink: var(--p-primary-600);
}
.sm-brand {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 4px 18px 8px;
}
.sm-collapsed .sm-brand {
  justify-content: center;
  padding: 4px 0 14px;
}
.sm-brand-link {
  display: flex;
  align-items: center;
  min-width: 0;
}
.sm-word {
  display: inline-block;
  width: 74px;
  aspect-ratio: 600 / 209;
  background-color: var(--sm-ink);
  -webkit-mask: url("../../assets/brand/pure-word.png") center / contain no-repeat;
  mask: url("../../assets/brand/pure-word.png") center / contain no-repeat;
}
.sm-shop-name {
  font-family: "Noto Serif Display", Georgia, serif;
  font-weight: 300;
  font-size: 22px;
  line-height: 1.1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sm-logo {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
}
.sm-icon-btn {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--sm-dim);
  transition: background 0.15s, color 0.15s;
}
.sm-icon-btn:hover {
  color: var(--sm-ink);
  background: var(--sm-hover);
}
.sm-nav {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  scrollbar-width: none;
}
.sm-group-title {
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--sm-dim);
  opacity: 0.75;
  padding: 14px 12px 6px;
}
.sm-group-title.mt-0 {
  padding-top: 0;
}
.sm-sep {
  height: 1px;
  background: var(--sm-line);
  margin: 8px 6px;
}
.sm-link {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 12px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--sm-dim);
  white-space: nowrap;
  transition: background 0.15s, color 0.15s;
}
.sm-link i {
  font-size: 15px;
  width: 18px;
  text-align: center;
  flex: none;
}
.sm-collapsed .sm-link {
  justify-content: center;
  padding: 10px 0;
}
.sm-link:hover {
  color: var(--sm-ink);
  background: var(--sm-hover);
}
.sm-link.sm-on {
  background: var(--sm-on-bg);
  color: var(--sm-on-ink);
}
.sm-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 12px 2px 0;
  margin-top: 8px;
  border-top: 1px solid var(--sm-line);
}
.sm-collapsed .sm-foot {
  flex-direction: column;
  padding: 12px 0 0;
}
.sm-me {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 1;
  min-width: 0;
  color: var(--sm-ink);
}
.sm-collapsed .sm-me {
  flex: none;
}
.sm-me small {
  color: var(--sm-dim);
  font-size: 11px;
}
.sm-me b {
  font-size: 13px;
  font-weight: 700;
}
.sm-avatar {
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  background: var(--sm-avatar-bg);
  color: var(--sm-avatar-ink);
}
.sm-tools {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
}
.sm-collapsed .sm-tools {
  flex-direction: column;
}
</style>

<style>
/* The hover label sits on the page's body (Teleport), outside the scoped
   styles. Dark like the menu, light text. */
.sm-label {
  position: fixed;
  transform: translateY(-50%);
  z-index: 1200;
  padding: 6px 12px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  pointer-events: none;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
}
.sm-label-new {
  background: var(--w-hdr);
  color: var(--w-hdr-ink);
  border: 1px solid var(--w-hdr-line);
}
.sm-label-classic {
  background: var(--p-primary-700);
  color: #ffffff;
}
</style>

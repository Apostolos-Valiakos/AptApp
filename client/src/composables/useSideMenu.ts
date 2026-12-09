// The side menu's open / collapsed state (docs/redesign/WEB_REDESIGN_PLAN.md
// step 2). Until a user clicks the collapse button, the width decides:
// collapsed below 1280px, open from there up. Once they click, their choice is
// kept on that computer for that user, at every width.
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useAuthStore } from "../stores/auth";

export const SIDE_MENU_WIDE = 1280;
const key = (userId: string) => `pure.sideMenu.collapsed.${userId}`;

export const useSideMenu = () => {
  const auth = useAuthStore();
  const width = ref(typeof window !== "undefined" ? window.innerWidth : SIDE_MENU_WIDE);
  const userId = computed(() => String(auth.user?.id ?? auth.user?.user_id ?? "anon"));
  // Bumped on each click, so the computed below reads the saved value again.
  const saved = ref(0);
  const collapsed = computed(() => {
    void saved.value;
    const stored = localStorage.getItem(key(userId.value));
    if (stored === "1") return true;
    if (stored === "0") return false;
    return width.value < SIDE_MENU_WIDE;
  });
  const toggle = () => {
    localStorage.setItem(key(userId.value), collapsed.value ? "0" : "1");
    saved.value++;
  };
  const onResize = () => (width.value = window.innerWidth);
  onMounted(() => window.addEventListener("resize", onResize));
  onUnmounted(() => window.removeEventListener("resize", onResize));
  return { collapsed, toggle };
};

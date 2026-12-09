<template>
  <div
    class="bg-white rounded-2xl shadow-sm border border-gray-100 p-6"
    :class="failed ? 'ring-2 ring-red-300' : ''"
  >
    <div class="flex items-center gap-2 mb-4">
      <i class="pi pi-palette text-[var(--p-primary-color)]"></i>
      <h3 class="font-bold text-gray-900 text-sm">
        {{ t("profile.branding.title") }}
      </h3>
    </div>

    <div class="mb-4">
      <label class="text-xs font-semibold text-gray-500 block mb-2">{{
        t("profile.branding.quickPresets")
      }}</label>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="color in presets"
          :key="color"
          @click="saveColor(color)"
          class="w-8 h-8 rounded-full border-2 transition-transform hover:scale-110 focus:outline-none"
          :class="
            selectedColor === color
              ? 'border-gray-900 scale-110'
              : 'border-transparent'
          "
          :style="{ backgroundColor: color }"
        >
          <i
            v-if="selectedColor === color"
            class="pi pi-check text-white text-[10px] flex items-center justify-center h-full drop-shadow-md"
          ></i>
        </button>
      </div>
    </div>

    <div>
      <label class="text-xs font-semibold text-gray-500 block mb-2">{{
        t("profile.branding.customColor")
      }}</label>
      <div class="flex items-center gap-3">
        <div class="border rounded-lg p-1">
          <ColorPicker v-model="pickerColor" format="hex" />
        </div>
        <div class="flex-1 min-w-0">
          <div
            class="text-xs font-mono bg-gray-50 px-2 py-1 rounded border text-gray-600 text-center"
          >
            #{{ pickerColor }}
          </div>
        </div>
        <Button
          v-if="!joined"
          icon="pi pi-check"
          size="small"
          class="!bg-[var(--p-primary-color)] border-none w-8 h-8 !p-0"
          :disabled="!pickerColor || '#' + pickerColor === selectedColor"
          @click="saveCustomColor"
          v-tooltip="t('profile.branding.customColor')"
        />
      </div>
    </div>

    <!-- Where the shop's menu sits, for everyone, in both designs. -->
    <div class="mt-4">
      <label class="text-xs font-semibold text-gray-500 block mb-2">{{ t("profile.branding.navLayout") }}</label>
      <SelectButton
        :modelValue="shownLayout"
        :options="layoutOptions"
        optionLabel="label"
        optionValue="value"
        :allowEmpty="false"
        data-testid="nav-layout"
        @update:modelValue="saveLayout"
      />
      <p class="text-xs text-gray-500 mt-1">{{ t("profile.branding.navLayoutNote") }}</p>
    </div>

    <!-- A light colour is darkened in the new design (webTokens.ts): say which
         shade is used. -->
    <p v-if="tokens.darkened" class="text-xs text-gray-600 mt-4 flex items-center gap-2" data-testid="darker-note">
      <span class="inline-block w-4 h-4 rounded-full flex-none" :style="{ backgroundColor: tokens.acc }"></span>
      {{ t("profile.branding.darkerNote", { colour: tokens.acc }) }}
    </p>

    <!-- Live preview of the colour being chosen, in both designs, with the
         menu where the setting puts it. -->
    <div class="mt-4">
      <label class="text-xs font-semibold text-gray-500 block mb-2">{{ t("profile.branding.preview") }}</label>
      <div class="grid grid-cols-2 gap-3" data-testid="design-preview">
        <figure v-for="d in previews" :key="d.key" class="m-0">
          <div
            class="h-24 rounded-lg overflow-hidden border border-gray-200 flex"
            :class="side ? 'flex-row' : 'flex-col'"
            :style="{ backgroundColor: d.page }"
            :data-testid="`preview-${d.key}`"
          >
            <div
              class="flex-none flex gap-1 p-1.5"
              :class="side ? 'w-7 flex-col items-center' : 'h-5 items-center'"
              :style="{ background: d.menu }"
              data-testid="preview-menu"
            >
              <span v-for="i in 3" :key="i" class="w-2 h-2 rounded-full" :style="{ backgroundColor: d.menuInk, opacity: i === 1 ? 1 : 0.5 }"></span>
            </div>
            <div class="flex-1 p-2 space-y-1.5" :class="d.key === 'new' ? 'rounded-tl-lg' : ''">
              <div class="h-2 w-2/3 rounded-full" :style="{ backgroundColor: d.text }"></div>
              <div class="h-6 rounded" :style="{ backgroundColor: d.card, border: `1px solid ${d.line}` }"></div>
              <div class="h-4 w-14 rounded-full" :style="{ backgroundColor: d.button }"></div>
            </div>
          </div>
          <figcaption class="text-[11px] text-gray-500 mt-1 text-center">
            {{ d.key === "new" ? t("profile.branding.previewNew") : t("profile.branding.previewClassic") }}
          </figcaption>
        </figure>
      </div>
    </div>
    <CardSaveError :message="failed" />
  </div>
</template>

<script setup lang="ts">
// The app's main colour (a preset or any colour) and where the menu sits. On a
// computer both wait for the settings page's save, only the preview shows them
// first; on a phone they are saved as soon as they are chosen.
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import Button from "primevue/button";
import ColorPicker from "primevue/colorpicker";
import SelectButton from "primevue/selectbutton";
import { palette } from "@primeuix/themes";
import { useThemeStore, type NavLayout } from "../../stores/themes";
import { isHexColour, webTokens } from "../../utils/webTokens";
import { useNotify } from "../../composables/useNotify";
import { useSaveSlot } from "../../composables/useSettingsSave";
import CardSaveError from "./CardSaveError.vue";

const { t } = useI18n();
const themeStore = useThemeStore();

const pickerColor = ref("8B6F4E");
watch(
  () => themeStore.primaryColor,
  (c) => {
    if (c) pickerColor.value = c.replace("#", "");
  },
  { immediate: true },
);

const notify = useNotify();

// The colour being looked at: the picker's while it's a whole colour, else
// the saved one.
const shownColour = computed(() => (isHexColour(pickerColor.value) && pickerColor.value.length === 6 ? `#${pickerColor.value}` : themeStore.primaryColor));
const tokens = computed(() => webTokens(shownColour.value));
// A menu position chosen but not saved yet (computers).
const pendingLayout = ref<NavLayout | null>(null);
const shownLayout = computed(() => pendingLayout.value ?? themeStore.navLayout);
const side = computed(() => shownLayout.value === "side");
// The preset ringed: the one being looked at.
const selectedColor = computed(() => (joined.value ? shownColour.value : themeStore.primaryColor));

const colourChanged = () => shownColour.value.toLowerCase() !== (themeStore.primaryColor || "").toLowerCase();
const layoutChanged = () => pendingLayout.value !== null && pendingLayout.value !== themeStore.navLayout;
const { joined, failed } = useSaveSlot({
  id: "branding",
  label: () => t("profile.branding.title"),
  dirty: () => colourChanged() || layoutChanged(),
  save: async () => {
    const fail = () => {
      throw new Error(t("profile.branding.saveFailed"));
    };
    if (colourChanged()) await themeStore.saveTheme(shownColour.value).catch(fail);
    if (layoutChanged()) await themeStore.saveNavLayout(pendingLayout.value!).catch(fail);
    pendingLayout.value = null;
  },
});
const previews = computed(() => {
  const shades = palette(shownColour.value) as Record<string, string>;
  const t = tokens.value;
  return [
    // Today's look: the bar's gradient in the colour, a tinted page.
    { key: "classic", menu: `linear-gradient(${side.value ? "180deg" : "90deg"}, ${shownColour.value}, ${shades[600]})`, menuInk: "#ffffff", page: shades[100], text: "#374151", card: "#ffffff", line: "#f3f4f6", button: shownColour.value },
    // The new design: the dark shade of the hue, the cream page.
    { key: "new", menu: t.hdr, menuInk: t.hdrInk, page: t.bg, text: t.ink, card: t.card, line: t.line, button: t.acc },
  ];
});

const layoutOptions = computed(() => [
  { label: t("profile.branding.navTop"), value: "top" },
  { label: t("profile.branding.navSide"), value: "side" },
]);
const saveLayout = async (layout: NavLayout) => {
  if (joined.value) {
    pendingLayout.value = layout;
    return;
  }
  try {
    await themeStore.saveNavLayout(layout);
  } catch {
    notify.error(t("profile.branding.saveFailed"));
  }
};

const presets = [
  "#8B6F4E", // Warm Brown (default)
  "#D4A97A", // Gold Sand
  "#3b82f6", // Blue
  "#10b981", // Emerald
  "#8b5cf6", // Violet
  "#f59e0b", // Amber
];

const saveColor = (color: string) => {
  pickerColor.value = color.replace("#", "");
  if (!joined.value) themeStore.updateTheme(color);
};

const saveCustomColor = () => {
  themeStore.updateTheme("#" + pickerColor.value);
};
</script>

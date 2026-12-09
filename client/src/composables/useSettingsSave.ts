// One «Αποθήκευση αλλαγών» for the settings page on computers (WD7): the form
// cards stop saving on their own and wait for the page's button. The page
// provides the hub; each card joins it with useSaveSlot. On phones the hub is
// off, so every card keeps its own button and saves at once, as before.
import { computed, inject, onBeforeUnmount, provide, ref, shallowReactive, type ComputedRef, type InjectionKey, type Ref } from "vue";

export type SaveSlot = {
  id: string;
  label: () => string;
  dirty: ComputedRef<boolean>;
  /** Sends the card's changes; throws with a message when the server refuses. */
  save: () => Promise<void>;
  /** After a successful save: what is shown becomes the saved state. */
  reset: () => void;
  /** Why the last save failed, shown on the card; empty when it didn't. */
  failed: Ref<string>;
};

type Hub = {
  active: Ref<boolean>;
  register: (slot: SaveSlot) => void;
  unregister: (id: string) => void;
};

const HUB: InjectionKey<Hub> = Symbol("settings-save");

export type SaveAllResult = { saved: string[]; failed: string[] };

export function provideSettingsSave(active: Ref<boolean>) {
  // Shallow: the slots keep their own refs, read with .value.
  const slots = shallowReactive(new Map<string, SaveSlot>());
  const saving = ref(false);
  provide(HUB, {
    active,
    register: (slot) => slots.set(slot.id, slot),
    unregister: (id) => slots.delete(id),
  });

  const changed = computed(() => [...slots.values()].filter((s) => s.dirty.value));
  const dirtyCount = computed(() => (active.value ? changed.value.length : 0));

  // Every changed card is sent at once; one refused card doesn't stop the
  // others, it keeps its changes and says why on the card.
  const saveAll = async (): Promise<SaveAllResult> => {
    const todo = changed.value;
    saving.value = true;
    try {
      const results = await Promise.allSettled(todo.map((s) => s.save()));
      const out: SaveAllResult = { saved: [], failed: [] };
      results.forEach((r, i) => {
        const slot = todo[i];
        if (r.status === "fulfilled") {
          slot.failed.value = "";
          slot.reset();
          out.saved.push(slot.label());
        } else {
          slot.failed.value = (r.reason as Error)?.message || "error";
          out.failed.push(slot.label());
        }
      });
      return out;
    } finally {
      saving.value = false;
    }
  };

  return { dirtyCount, saving, saveAll };
}

type SlotOptions = {
  id: string;
  label: () => string;
  save: () => Promise<void>;
} & (
  /** What the card would save; compared with what was last loaded or saved. */
  | { snapshot: () => unknown; dirty?: never }
  /** Or the card says itself whether anything changed. */
  | { dirty: () => boolean; snapshot?: never }
);

export function useSaveSlot(options: SlotOptions) {
  const hub = inject(HUB, null);
  const joined = computed(() => !!hub?.active.value);
  const failed = ref("");

  const baseline = ref("");
  const current = () => JSON.stringify(options.snapshot?.());
  const reset = () => {
    if (options.snapshot) baseline.value = current();
  };
  reset();
  const dirty = computed(() => (options.dirty ? options.dirty() : current() !== baseline.value));

  if (hub) {
    hub.register({ id: options.id, label: options.label, dirty, save: options.save, reset, failed });
    onBeforeUnmount(() => hub.unregister(options.id));
  }
  return { joined, dirty, failed, reset };
}

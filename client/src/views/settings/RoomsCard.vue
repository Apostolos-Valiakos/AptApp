<template>
  <!-- The shop's rooms (docs/rooms/ROOMS_PLAN.md): name, how many people at
       once, colour and order. A room any booking used can't be deleted, only
       turned off, so old bookings keep its name. Admins only. -->
  <div class="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-8" data-testid="rooms-card">
    <div class="flex justify-between items-start gap-4 mb-6">
      <div>
        <h3 class="text-lg font-bold text-gray-900">{{ t("profile.rooms.title") }}</h3>
        <p class="text-sm text-gray-500">{{ t("profile.rooms.subtitle") }}</p>
      </div>
      <Button :label="t('profile.rooms.add')" icon="pi pi-plus" class="p-button-sm p-button-rounded flex-shrink-0" data-testid="room-add" @click="openNew" />
    </div>

    <div v-if="loading" class="space-y-2" aria-busy="true"><Skeleton v-for="i in 3" :key="i" height="3rem" /></div>
    <p v-else-if="!rooms.length" class="text-sm text-gray-400 text-center py-6" data-testid="rooms-empty">{{ t("profile.rooms.empty") }}</p>
    <ul v-else class="divide-y divide-gray-100 border border-gray-100 rounded-xl" data-testid="rooms-list">
      <li v-for="(room, i) in rooms" :key="room.id" class="flex items-center gap-3 px-3 py-2.5" :class="{ 'opacity-50': !room.is_active }" data-testid="room-row">
        <span class="w-3 h-3 rounded-full flex-shrink-0 border border-gray-200" :style="{ background: room.color || '#e5e7eb' }" aria-hidden="true"></span>
        <div class="flex-1 min-w-0">
          <div class="font-medium text-gray-900 truncate">{{ room.name }}</div>
          <div class="text-xs text-gray-500">
            {{ t("profile.rooms.capacity", { n: room.capacity }, room.capacity) }}<span v-if="!room.is_active"> · {{ t("profile.rooms.inactive") }}</span>
          </div>
        </div>
        <Button icon="pi pi-arrow-up" text rounded size="small" :disabled="i === 0 || saving" :aria-label="t('profile.rooms.moveUp')" @click="move(i, -1)" />
        <Button icon="pi pi-arrow-down" text rounded size="small" :disabled="i === rooms.length - 1 || saving" :aria-label="t('profile.rooms.moveDown')" @click="move(i, 1)" />
        <Button icon="pi pi-pencil" text rounded size="small" :aria-label="t('common.edit')" data-testid="room-edit" @click="openEdit(room)" />
        <Button
          v-if="!room.used"
          icon="pi pi-trash"
          text
          rounded
          size="small"
          severity="danger"
          :aria-label="t('common.delete')"
          data-testid="room-delete"
          @click="remove(room)"
        />
      </li>
    </ul>

    <Dialog v-model:visible="dialogVisible" modal :header="editing ? t('profile.rooms.editTitle') : t('profile.rooms.newTitle')" :style="{ width: '26rem', maxWidth: '94vw' }">
      <form class="space-y-4" data-testid="room-form" @submit.prevent="save">
        <label class="block space-y-1">
          <span class="text-sm font-medium text-gray-700">{{ t("profile.rooms.name") }}</span>
          <InputText v-model="form.name" class="w-full" maxlength="100" data-testid="room-name" />
        </label>
        <label class="block space-y-1">
          <span class="text-sm font-medium text-gray-700">{{ t("profile.rooms.people") }}</span>
          <InputNumber v-model="form.capacity" :min="1" :max="100" showButtons class="w-full" inputClass="w-full" data-testid="room-capacity" />
          <span class="block text-xs text-gray-400">{{ t("profile.rooms.peopleNote") }}</span>
        </label>
        <div class="flex items-center gap-3">
          <span class="text-sm font-medium text-gray-700">{{ t("profile.rooms.color") }}</span>
          <ColorPicker v-model="form.color" format="hex" />
          <Button v-if="form.color" :label="t('profile.rooms.noColor')" text size="small" @click="form.color = null" />
        </div>
        <label v-if="editing" class="flex items-center gap-3">
          <ToggleSwitch v-model="form.is_active" data-testid="room-active" />
          <span class="text-sm text-gray-700">{{ t("profile.rooms.active") }}</span>
        </label>
        <p v-if="editing && !form.is_active" class="text-xs text-gray-500">{{ t("profile.rooms.inactiveNote") }}</p>
        <div class="flex justify-end gap-2 pt-2">
          <Button :label="t('common.cancel')" text type="button" @click="dialogVisible = false" />
          <Button :label="t('common.save')" type="submit" :loading="saving" :disabled="!form.name.trim()" data-testid="room-save" />
        </div>
      </form>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, withMessage } from "../../api/http";
import { useNotify } from "../../composables/useNotify";

type Room = { id: string; name: string; capacity: number; sort_order: number; is_active: boolean; color: string | null; used: boolean };

const { t } = useI18n();
const notify = useNotify();
const rooms = ref<Room[]>([]);
const loading = ref(true);
const saving = ref(false);
const dialogVisible = ref(false);
const editing = ref<Room | null>(null);
const form = reactive<{ name: string; capacity: number; color: string | null; is_active: boolean }>({ name: "", capacity: 1, color: null, is_active: true });

const load = async () => {
  loading.value = true;
  try {
    rooms.value = await api.get("/api/v1/rooms");
  } catch {
    notify.error(t("profile.rooms.loadFailed"));
  } finally {
    loading.value = false;
  }
};

const openNew = () => {
  editing.value = null;
  Object.assign(form, { name: "", capacity: 1, color: null, is_active: true });
  dialogVisible.value = true;
};
const openEdit = (room: Room) => {
  editing.value = room;
  // The colour picker works without the "#".
  Object.assign(form, { name: room.name, capacity: room.capacity, color: room.color ? room.color.slice(1) : null, is_active: room.is_active });
  dialogVisible.value = true;
};

const save = async () => {
  saving.value = true;
  const body = { name: form.name.trim(), capacity: form.capacity || 1, color: form.color ? `#${String(form.color).replace(/^#/, "")}` : null, ...(editing.value ? { is_active: form.is_active } : {}) };
  try {
    if (editing.value) await api.put(`/api/v1/rooms/${editing.value.id}`, body).catch(withMessage(t("profile.rooms.saveFailed")));
    else await api.post("/api/v1/rooms", body).catch(withMessage(t("profile.rooms.saveFailed")));
    dialogVisible.value = false;
    notify.success(t("profile.rooms.saved"));
    await load();
  } catch (e: any) {
    notify.error(e.message);
  } finally {
    saving.value = false;
  }
};

const remove = async (room: Room) => {
  try {
    await api.del(`/api/v1/rooms/${room.id}`).catch(withMessage(t("profile.rooms.deleteFailed")));
    rooms.value = rooms.value.filter((r) => r.id !== room.id);
    notify.success(t("profile.rooms.deleted"));
  } catch (e: any) {
    notify.error(e.message);
  }
};

// Up or down one place: the two rooms swap their order.
const move = async (i: number, by: -1 | 1) => {
  const a = rooms.value[i];
  const b = rooms.value[i + by];
  if (!a || !b) return;
  saving.value = true;
  try {
    // Orders may repeat (or be missing): number the list afresh around the swap.
    const order = rooms.value.map((r) => r.id);
    [order[i], order[i + by]] = [order[i + by], order[i]];
    await Promise.all(order.map((id, n) => api.put(`/api/v1/rooms/${id}`, { sort_order: n })));
    await load();
  } catch {
    notify.error(t("profile.rooms.saveFailed"));
  } finally {
    saving.value = false;
  }
};

onMounted(load);
</script>

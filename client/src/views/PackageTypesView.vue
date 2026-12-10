<template>
  <div data-w="list-plain" :class="isPhone ? '' : 'bg-white rounded-2xl shadow-sm border border-gray-100 p-4 sm:p-6'">
    <PhoneItemList v-if="isPhone" testid="packages-phone" :items="types" :row="phoneRow" :keyOf="(p: any) => p.id" :actions="phoneActions" :addLabel="t('packages.addNew')" @open="openEdit" @add="openNew" />
    <template v-else>
    <!-- Page Header: on phones the button goes under the title. -->
    <div data-w="list-head" class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-4 sm:mb-6">
      <div class="flex items-center gap-3 min-w-0">
        <div data-w="list-icon" class="w-10 h-10 rounded-xl bg-[var(--p-primary-50)] flex items-center justify-center">
          <i class="pi pi-clone text-[var(--p-primary-600)]"></i>
        </div>
        <div data-w="list-titles">
          <h1 data-w="list-title" class="text-xl sm:text-2xl font-bold text-gray-900">{{ t("packages.title") }}</h1>
          <p v-if="newDesign" data-w="list-count" class="text-sm text-gray-500">{{ t("packages.count", types.length) }}</p>
          <p data-w="list-desc" class="text-sm text-gray-500 mt-0.5">{{ t("packages.subtitle") }}</p>
        </div>
      </div>
      <Button :label="t('packages.addNew')" icon="pi pi-plus" class="w-full sm:w-auto whitespace-nowrap" @click="openNew" />
    </div>

    <DataTable :value="types" :loading="loading" class="p-datatable-sm" :rowHover="true" responsiveLayout="scroll">
      <template #empty>
        <div class="text-center py-12 text-gray-400">{{ t("packages.empty") }}</div>
      </template>
      <Column :header="t('packages.name')">
        <template #body="{ data }">
          <span class="font-semibold">{{ data.name }}</span>
          <Tag v-if="!data.is_active" :value="t('packages.inactive')" severity="secondary" class="ml-2" />
          <!-- Phones: the other columns, under the name. -->
          <div class="md:hidden text-sm text-gray-500 mt-0.5">
            {{ data.service_name }} · {{ data.visits }} {{ t('packages.visits').toLowerCase() }} · {{ formatMoney(data.price) }}
          </div>
        </template>
      </Column>
      <Column headerClass="hidden md:table-cell" bodyClass="hidden md:table-cell" field="service_name" :header="t('packages.service')" />
      <Column :header="t('packages.visits')" headerClass="hidden md:table-cell" bodyClass="hidden md:table-cell">
        <template #body="{ data }">{{ data.visits }}</template>
      </Column>
      <Column :header="t('packages.price')" headerClass="hidden md:table-cell" bodyClass="hidden md:table-cell">
        <template #body="{ data }">{{ formatMoney(data.price) }}</template>
      </Column>
      <Column :header="t('packages.validity')" headerClass="hidden md:table-cell" bodyClass="hidden md:table-cell">
        <template #body="{ data }">
          {{ data.validity_days ? t("packages.validFor", { n: data.validity_days }) : t("packages.neverExpires") }}
        </template>
      </Column>
      <Column :header="t('packages.active')">
        <template #body="{ data }">
          <ToggleSwitch :modelValue="data.is_active" @update:modelValue="(v: boolean) => toggle(data, v)" />
        </template>
      </Column>
      <Column>
        <template #body="{ data }">
          <div class="flex justify-end gap-1">
            <Button icon="pi pi-pencil" text rounded @click="openEdit(data)" />
            <Button icon="pi pi-trash" text rounded severity="danger" @click="remove(data)" />
          </div>
        </template>
      </Column>
    </DataTable>
    </template>

    <Dialog v-model:visible="showDialog" modal :header="form.id ? t('packages.edit') : t('packages.addNew')" :style="{ width: '28rem', maxWidth: '95vw' }">
      <div class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t("packages.name") }}</label>
          <InputText v-model="form.name" class="w-full" maxlength="100" :placeholder="t('packages.namePlaceholder')" />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t("packages.service") }}</label>
          <Dropdown
            v-model="form.service_id"
            :options="services"
            optionLabel="name"
            optionValue="id"
            optionGroupLabel="label"
            optionGroupChildren="items"
            filter
            class="w-full"
          />
        </div>
        <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4">
          <div class="min-w-0">
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t("packages.visits") }}</label>
            <InputNumber v-model="form.visits" :min="1" class="w-full" inputClass="w-full" />
          </div>
          <div class="min-w-0">
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t("packages.price") }}</label>
            <InputNumber v-model="form.price" mode="currency" currency="EUR" locale="el-GR" :min="0" class="w-full" inputClass="w-full" />
          </div>
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t("packages.validityDays") }}</label>
          <InputNumber v-model="form.validity_days" :min="1" class="w-full" :placeholder="t('packages.neverExpires')" />
        </div>
      </div>
      <template #footer>
        <Button :label="t('packages.sell.cancel')" text @click="showDialog = false" />
        <Button :label="t('packages.adjust.save')" icon="pi pi-check" :loading="saving" :disabled="!canSave" @click="save" />
      </template>
    </Dialog>
    <!-- Deleting a package type asks first; the page needs its own box for it. -->
    <ConfirmDialog />
  </div>
</template>

<script setup lang="ts">
import { useNewFromLink } from "../composables/useNewFromLink";
import PhoneItemList from "../components/phone/PhoneItemList.vue";
import type { PhoneRow, PhoneAction } from "../components/phone/types";
import { useWebDesign } from "../composables/useWebDesign";
import { usePhoneDesign } from "../composables/usePhoneDesign";
import { useNotify } from "../composables/useNotify";
import { useAdminActions } from "../composables/useResource";
import { formatMoney } from "../utils/format";
import { ref, reactive, computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useConfirm } from "primevue/useconfirm";
import { groupServicesByCategory } from "../utils/serviceGroups";

const { t } = useI18n();
// The phone design (not on a phone set to the classic look).
const isPhone = usePhoneDesign();
// The new computer design (docs/redesign/WEB_REDESIGN_PLAN.md step 5) shows a count above the title.
const newDesign = useWebDesign();
// Phones (design B, MOBILE_PLAN step 6): a package per row, its price on the right.
const phoneRow = (p: any): PhoneRow => ({
  title: p.name,
  subtitle: `${p.service_name || ""} · ${p.visits} ${t("packages.visits").toLowerCase()}`,
  aside: formatMoney(Number(p.price || 0)),
  dim: !p.is_active,
});
const phoneActions = (): PhoneAction<any>[] => [
  { label: t("common.edit"), icon: "pi pi-pencil", run: (p) => openEdit(p) },
  { label: t("common.delete"), icon: "pi pi-trash", run: (p) => remove(p), danger: true },
];
const notify = useNotify();
const confirm = useConfirm();

const types = ref<any[]>([]);
const services = ref<any[]>([]);
const loading = ref(false);
const saving = ref(false);
const showDialog = ref(false);
const form = reactive<any>({ id: null, name: "", service_id: null, visits: 5, price: 0, validity_days: null });

const canSave = computed(() => form.name.trim() && form.service_id && form.visits > 0 && form.price >= 0);

const { call: api, run } = useAdminActions(() => t("packages.failed"), () => load());

const load = async () => {
  loading.value = true;
  try {
    const [pt, sv] = await Promise.all([api("/api/v1/package-types"), api("/api/v1/services")]);
    types.value = pt;
    services.value = groupServicesByCategory(sv.filter((s: any) => s.is_active !== false), t("services.table.uncategorized"));
  } catch (e: any) {
    notify.error(e.message);
  } finally {
    loading.value = false;
  }
};

const openNew = () => {
  Object.assign(form, { id: null, name: "", service_id: null, visits: 5, price: 0, validity_days: null });
  showDialog.value = true;
};
const openEdit = (p: any) => {
  Object.assign(form, { id: p.id, name: p.name, service_id: p.service_id, visits: p.visits, price: Number(p.price), validity_days: p.validity_days });
  showDialog.value = true;
};


const save = async () => {
  saving.value = true;
  await run(async () => {
    const body = { name: form.name, service_id: form.service_id, visits: form.visits, price: form.price, validity_days: form.validity_days };
    if (form.id) await api(`/api/v1/package-types/${form.id}`, "PUT", body);
    else await api("/api/v1/package-types", "POST", body);
    showDialog.value = false;
  });
  saving.value = false;
};

const toggle = (p: any, is_active: boolean) =>
  run(() =>
    api(`/api/v1/package-types/${p.id}`, "PUT", {
      name: p.name, service_id: p.service_id, visits: p.visits, price: p.price, validity_days: p.validity_days, is_active,
    }),
  );

const remove = (p: any) =>
  confirm.require({
    header: p.name,
    message: t("packages.deleteConfirm"),
    icon: "pi pi-exclamation-triangle",
    acceptClass: "p-button-danger",
    accept: () => run(() => api(`/api/v1/package-types/${p.id}`, "DELETE")),
  });

onMounted(load);

// The phone tab bar's + opens the new form here.
useNewFromLink(openNew);
</script>

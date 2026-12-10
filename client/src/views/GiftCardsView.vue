<template>
  <div data-w="list-plain" :class="phoneDesign ? '' : 'bg-white rounded-2xl shadow-sm border border-gray-100 p-4 sm:p-6'">
    <PhoneItemList v-if="phoneDesign" testid="giftcards-phone" :items="visibleGiftCards" :row="phoneRow" :keyOf="(c: any) => c.id" :actions="phoneActions" :addLabel="t('giftCards.addNew')" @open="editCard" @add="openNewDialog" />
    <template v-else>
    <!-- Page Header: on phones the button goes under the title. -->
    <div data-w="list-head" class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-4 sm:mb-6">
      <div class="flex items-center gap-3 min-w-0">
        <div data-w="list-icon" class="w-10 h-10 rounded-xl bg-[var(--p-primary-50)] flex items-center justify-center">
          <i class="pi pi-ticket text-[var(--p-primary-600)]"></i>
        </div>
        <div data-w="list-titles">
          <h1 data-w="list-title" class="text-xl sm:text-2xl font-bold text-gray-900">{{ t('giftCards.title') }}</h1>
          <p v-if="newDesign" data-w="list-count" class="text-sm text-gray-500">{{ t('giftCards.count', visibleGiftCards.length) }}</p>
          <p data-w="list-desc" class="text-sm text-gray-500 mt-0.5">{{ t('giftCards.subtitle') }}</p>
        </div>
      </div>
      <Button
        :label="t('giftCards.addNew')"
        icon="pi pi-plus"
        class="w-full sm:w-auto whitespace-nowrap"
        @click="openNewDialog"
      />
    </div>

    <DataTable
      :value="visibleGiftCards"
      :loading="loading"
      responsiveLayout="scroll"
      class="p-datatable-sm table-cells-top"
      :rowHover="true"
      :paginator="true"
      :rows="15"
      :paginatorTemplate="isPhone ? PHONE_PAGINATOR_TEMPLATE : undefined"
      currentPageReportTemplate="{currentPage} / {totalPages}"
    >
      <template #empty>
        <div class="flex flex-col items-center justify-center py-16 text-center">
          <i class="pi pi-ticket text-4xl text-gray-300 mb-3"></i>
          <h3 class="text-base font-medium text-gray-400">{{ t('giftCards.empty.title') }}</h3>
          <p class="text-sm text-gray-400 mt-1">{{ t('giftCards.empty.subtitle') }}</p>
        </div>
      </template>

      <!-- Phones: one column with what matters, instead of nine. -->
      <Column v-if="isPhone" field="card_number" :header="t('giftCards.table.cardNumber')" sortable>
        <template #body="{ data }">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-semibold text-gray-900">{{ data.card_number }}</span>
              <Tag :value="t(`giftCards.status.${data.status}`)" :severity="statusSeverity(data.status)" />
            </div>
            <div class="text-sm text-gray-700 truncate">{{ data.customer_name }}</div>
            <div class="text-sm text-gray-500">
              <template v-if="!settingsStore.hideCashPaid">
                {{ formatMoney(data.remaining_balance) }} / {{ formatMoney(data.initial_amount) }} ·
              </template>
              {{ t('giftCards.table.expires') }} {{ formatDate(data.expires_at) }}
            </div>
          </div>
        </template>
      </Column>
      <Column v-if="!isPhone" field="card_number" :header="t('giftCards.table.cardNumber')" sortable></Column>
      <Column v-if="!isPhone" field="customer_name" :header="t('giftCards.table.customer')" sortable></Column>
      <Column field="customer_name" :header="t('giftCards.table.customer')" sortable></Column>

      <Column v-if="!isPhone" :header="t('giftCards.table.soldBy')" sortable field="sold_by_name">
        <template #body="slotProps">
          {{ slotProps.data.sold_by_name || t('giftCards.dialog.frontdesk') }}
        </template>
      </Column>

      <Column
        v-if="!isPhone && !settingsStore.hideCashPaid"
        :header="t('giftCards.table.initialAmount')"
        sortable
        field="initial_amount"
      >
        <template #body="slotProps">
          {{ formatMoney(slotProps.data.initial_amount) }}
        </template>
      </Column>

      <Column
        v-if="!isPhone && !settingsStore.hideCashPaid"
        :header="t('giftCards.table.remainingBalance')"
        sortable
        field="remaining_balance"
      >
        <template #body="slotProps">
          {{ formatMoney(slotProps.data.remaining_balance) }}
        </template>
      </Column>

      <Column v-if="!isPhone" :header="t('giftCards.table.status')">
        <template #body="slotProps">
          <Tag
            :value="t(`giftCards.status.${slotProps.data.status}`)"
            :severity="statusSeverity(slotProps.data.status)"
          />
        </template>
      </Column>

      <Column v-if="!isPhone" :header="t('giftCards.table.issued')" sortable field="issued_at">
        <template #body="slotProps">
          {{ formatDate(slotProps.data.issued_at) }}
        </template>
      </Column>

      <Column v-if="!isPhone" :header="t('giftCards.table.expires')" sortable field="expires_at">
        <template #body="slotProps">
          {{ formatDate(slotProps.data.expires_at) }}
        </template>
      </Column>

      <Column v-if="!isPhone" :header="t('giftCards.table.usedOn')" sortable field="last_used_at">
        <template #body="slotProps">
          {{ slotProps.data.last_used_at ? formatDate(slotProps.data.last_used_at) : t('giftCards.table.neverUsed') }}
        </template>
      </Column>

      <Column :header="isPhone ? '' : t('common.actions')" headerClass="text-center" bodyClass="!px-1 md:!px-3">
        <template #body="slotProps">
          <div class="flex gap-1 md:gap-2 justify-end md:justify-start">
            <Button
              icon="pi pi-pencil"
              class="p-button-rounded p-button-text p-button-sm"
              :aria-label="t('giftCards.tooltips.edit')"
              v-tooltip.top="t('giftCards.tooltips.edit')"
              @click="editCard(slotProps.data)"
            />
            <Button
              icon="pi pi-trash"
              class="p-button-rounded p-button-text p-button-sm"
              severity="danger"
              :aria-label="t('giftCards.tooltips.delete')"
              v-tooltip.top="t('giftCards.tooltips.delete')"
              @click="confirmDeleteCard(slotProps.data)"
            />
          </div>
        </template>
      </Column>
    </DataTable>
    </template>

    <!-- Create / Edit Dialog -->
    <Dialog
      v-model:visible="cardDialog"
      :header="isEdit ? t('giftCards.dialog.editCard') : t('giftCards.dialog.sellCard')"
      modal
      :style="{ width: '30rem', maxWidth: '95vw' }"
    >
      <div class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('giftCards.dialog.cardNumber') }}</label>
          <InputText v-model="form.card_number" class="w-full" :placeholder="t('giftCards.dialog.cardNumberPlaceholder')" />
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('giftCards.dialog.client') }}</label>
          <ClientSelector v-if="!form.client_id" allow-walk-in @select="onClientPicked" />
          <div
            v-else
            class="flex justify-between items-center p-3 border border-gray-200 rounded-xl bg-gray-50 hover:bg-red-50 hover:border-red-200 transition-colors cursor-pointer"
            @click="clearClient"
          >
            <span class="font-bold text-gray-900 text-sm">{{ selectedClient?.full_name }}</span>
            <i class="pi pi-times text-gray-400 text-xs"></i>
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('giftCards.dialog.amount') }}</label>
          <InputNumber
            v-model="form.initial_amount"
            mode="decimal"
            :minFractionDigits="2"
            class="w-full"
            :disabled="isEdit"
          />
          <small v-if="isEdit" class="text-gray-400">{{ t('giftCards.dialog.amountLockedNote') }}</small>
        </div>

        <div v-if="!isEdit">
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('giftCards.dialog.paymentMethod') }}</label>
          <Dropdown
            v-model="form.purchase_payment_method"
            :options="paymentMethodOptions"
            optionLabel="label"
            optionValue="value"
            class="w-full"
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('giftCards.dialog.soldBy') }}</label>
          <Dropdown
            v-model="form.sold_by_staff_id"
            :options="soldByOptions"
            optionLabel="name"
            optionValue="id"
            class="w-full"
          />
        </div>
      </div>

      <template #footer>
        <Button :label="t('common.cancel')" icon="pi pi-times" text @click="cardDialog = false" />
        <Button
          :label="t('giftCards.dialog.save')"
          icon="pi pi-check"
          @click="saveCard"
          :loading="saving"
          :disabled="!form.card_number || !form.client_id || !form.initial_amount"
        />
      </template>
    </Dialog>

    <ConfirmDialog></ConfirmDialog>
  </div>
</template>

<script setup lang="ts">
import { useNewFromLink } from "../composables/useNewFromLink";
import PhoneItemList from "../components/phone/PhoneItemList.vue";
import type { PhoneRow, PhoneAction } from "../components/phone/types";
import { useNotify } from "../composables/useNotify";
import { formatDate as dateText } from "../utils/format";
import { api, withMessage } from "../api/http";
import { formatMoney } from "../utils/format";
import { ref, computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useToast } from "primevue/usetoast";
import { useConfirm } from "primevue/useconfirm";
import { useSettingsStore } from "../stores/settings";
import ClientSelector from "../components/ClientSelector.vue";
import { useWebDesign } from "../composables/useWebDesign";
import { useIsPhone, PHONE_PAGINATOR_TEMPLATE } from "../composables/useIsPhone";
import { usePhoneDesign } from "../composables/usePhoneDesign";
import { useResource } from "../composables/useResource";

const { t, locale } = useI18n();
// Phones (design B, MOBILE_PLAN step 6): a card per row, its balance on the right.
const phoneRow = (c: any): PhoneRow => ({
  title: c.card_number,
  subtitle: [c.customer_name, t(`giftCards.status.${c.status}`)].filter(Boolean).join(" · "),
  aside: formatMoney(Number(c.remaining_balance || 0)),
  asideTone: Number(c.remaining_balance) > 0 ? "ok" : "mute",
});
const phoneActions = (): PhoneAction<any>[] => [
  { label: t("giftCards.tooltips.edit"), icon: "pi pi-pencil", run: (c) => editCard(c) },
  { label: t("giftCards.tooltips.delete"), icon: "pi pi-trash", run: (c) => confirmDeleteCard(c), danger: true },
];
const toast = useToast();
const notify = useNotify();
const confirm = useConfirm();
const settingsStore = useSettingsStore();
const isPhone = useIsPhone();
// The phone design (not on a phone set to the classic look).
const phoneDesign = usePhoneDesign();
// The new computer design (docs/redesign/WEB_REDESIGN_PLAN.md step 5) shows a count above the title.
const newDesign = useWebDesign();

const { items: giftCards, loading, reload: fetchGiftCards } = useResource<any[]>("/api/v1/gift-cards");

const visibleGiftCards = computed(() =>
  settingsStore.hideCashPaid
    ? giftCards.value.filter((c) => c.purchase_payment_method !== "cash")
    : giftCards.value,
);
const saving = ref(false);
const cardDialog = ref(false);
const isEdit = ref(false);
const editingId = ref<string | null>(null);

const paymentMethodOptions = computed(() => [
  { label: t("common.paymentMethod.cash"), value: "cash" },
  { label: "CASH", value: "CASH" },
  { label: t("common.paymentMethod.card"), value: "card" },
  { label: t("common.paymentMethod.bank-transfer"), value: "bank-transfer" },
]);

const form = ref<any>({
  card_number: "",
  client_id: null,
  customer_name: "",
  initial_amount: null,
  purchase_payment_method: "cash",
  sold_by_staff_id: null,
});



// --- Staff list for the "Sold By" picker (small dataset — plain fetch is fine) ---
const staffList = ref<any[]>([]);
const soldByOptions = computed(() => [
  { id: null, name: t("giftCards.dialog.frontdesk") },
  ...staffList.value,
]);

const fetchStaff = async () => {
  try {
    const data = await api.get("/api/v1/staff");
    staffList.value = data.filter((s: any) => s.is_active);
  } catch {
    // non-critical — the dropdown just falls back to "Frontdesk" only
  }
};

onMounted(() => {
  fetchGiftCards();
  fetchStaff();
});

const selectedClient = ref<any>(null);

const onClientPicked = (client: any) => {
  selectedClient.value = client;
  form.value.client_id = client.id;
  form.value.customer_name = client.full_name;
};

const clearClient = () => {
  selectedClient.value = null;
  form.value.client_id = null;
  form.value.customer_name = "";
};

const openNewDialog = () => {
  isEdit.value = false;
  editingId.value = null;
  selectedClient.value = null;
  form.value = {
    card_number: "",
    client_id: null,
    customer_name: "",
    initial_amount: null,
    purchase_payment_method: "cash",
    sold_by_staff_id: null,
  };
  cardDialog.value = true;
};
// «Νέα δωροκάρτα» from the phone tab bar's +.
useNewFromLink(openNewDialog);

const editCard = (card: any) => {
  isEdit.value = true;
  editingId.value = card.id;
  // Approximate object for display only — full lookup isn't needed just to show the name
  selectedClient.value = card.client_id
    ? { id: card.client_id, full_name: card.customer_name }
    : null;
  form.value = {
    card_number: card.card_number,
    client_id: card.client_id,
    customer_name: card.customer_name,
    initial_amount: card.initial_amount,
    purchase_payment_method: card.purchase_payment_method,
    sold_by_staff_id: card.sold_by_staff_id || null,
  };
  cardDialog.value = true;
};

const statusSeverity = (status: string) => {
  if (status === "active") return "success";
  if (status === "expired") return "danger";
  return "warn"; // depleted
};

const formatDate = (d: string) => dateText(d, locale.value);

const saveCard = async () => {
  saving.value = true;
  try {
    const url = isEdit.value ? `/api/v1/gift-cards/${editingId.value}` : "/api/v1/gift-cards";
    const method = isEdit.value ? "PUT" : "POST";
    await api.request(method, url, form.value).catch(withMessage("Failed to save gift card"));
    notify.success(isEdit.value ? t("giftCards.toast.updated") : t("giftCards.toast.created"));
    cardDialog.value = false;
    await fetchGiftCards();
  } catch (e: any) {
    notify.error(e.message);
  } finally {
    saving.value = false;
  }
};

const confirmDeleteCard = (card: any) => {
  confirm.require({
    message: t("giftCards.confirmDelete", { number: card.card_number }),
    header: t("common.confirmDelete"),
    icon: "pi pi-exclamation-triangle",
    acceptClass: "p-button-danger",
    accept: async () => {
      try {
        await api.del(`/api/v1/gift-cards/${card.id}`);
        giftCards.value = giftCards.value.filter((c) => c.id !== card.id);
        toast.add({ severity: "success", summary: t("giftCards.toast.deleted"), life: 3000 });
      } catch {
        toast.add({ severity: "error", summary: t("giftCards.toast.deleteFailed"), life: 3000 });
      }
    },
  });
};
</script>


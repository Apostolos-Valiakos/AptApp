<template>
  <Dialog
    v-model:visible="isVisible"
    modal
    :header="t('clientProfile.header')"
    :style="{ width: '800px', maxWidth: '95vw', maxHeight: '100%' }"
    :draggable="false"
    class="client-profile-dialog"
    :breakpoints="{ '960px': '100vw' }"
    :contentStyle="{ height: '100%' }"
  >
    <div v-if="loading" class="p-8 text-center">
      <i class="pi pi-spin pi-spinner text-4xl text-gray-400"></i>
    </div>

    <div v-else-if="clientData" class="flex flex-col h-full">
      <div
        class="flex flex-col sm:flex-row items-center sm:items-start gap-4 mb-6 pb-6 border-b border-gray-100"
      >
        <div
          class="w-16 h-16 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center text-2xl font-bold flex-shrink-0"
        >
          {{ clientData.first_name?.[0] }}{{ clientData.last_name?.[0] }}
        </div>
        <div class="text-center sm:text-left flex-grow">
          <h2 class="text-2xl font-bold text-gray-900 leading-tight">
            {{ clientData.first_name }} {{ clientData.last_name }}
          </h2>
          <div
            class="text-gray-500 text-sm flex flex-col sm:flex-row gap-1 sm:gap-4 mt-1 items-center sm:items-start"
          >
            <span
              ><i class="pi pi-phone mr-1"></i>
              {{ clientData.phone || t('clientProfile.noPhone') }}</span
            >
            <span
              ><i class="pi pi-envelope mr-1"></i>
              {{ clientData.email || t('clientProfile.noEmail') }}</span
            >
          </div>
        </div>
        <div
          class="text-center sm:text-right mt-2 sm:mt-0 w-full sm:w-auto bg-gray-50 sm:bg-transparent p-2 sm:p-0 rounded-lg"
          v-if="isShopAdmin"
        >
          <div class="text-xs text-gray-500 uppercase tracking-wider font-bold">
            {{ t('clientProfile.balance') }}
          </div>
          <div
            class="text-2xl font-bold"
            :class="
              Number(clientData.outstanding_balance) > 0
                ? 'text-red-500'
                : 'text-green-600'
            "
          >
            {{ formatMoney(clientData.outstanding_balance || 0) }}
          </div>
        </div>
      </div>

      <!-- flex-none: in the dialog's column the form below would otherwise
           squeeze this row down to its scrollbar on a phone, hiding the tabs. -->
      <div class="flex flex-none gap-6 border-b border-gray-200 mb-6 overflow-x-auto" data-testid="client-profile-tabs">
        <button
          v-for="tab in ['Info', 'Files', 'History', 'Membership', 'Packages']"
          :key="tab"
          @click="activeTab = tab"
          class="pb-2 px-1 text-sm font-medium transition-colors border-b-2 whitespace-nowrap"
          :class="
            activeTab === tab
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          "
        >
          {{ t(`clientProfile.tabs.${tab}`) }}
        </button>
      </div>

      <div class="flex-grow overflow-y-auto pr-2 pb-4">
        <div v-if="activeTab === 'Info'" class="space-y-4">
          <!-- The walk-in client stands for "no specific client"; its name
               and contact details are locked (the server refuses changes). -->
          <div
            v-if="clientData.is_walk_in"
            class="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-800"
          >
            <i class="pi pi-lock text-xs mt-1"></i>
            <span>{{ t("clientProfile.walkInLocked") }}</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                class="block text-xs font-bold text-gray-500 uppercase mb-1"
              >
                {{ t('clientProfile.info.firstName') }}
              </label>
              <InputText v-model="editForm.first_name" class="w-full" :disabled="clientData.is_walk_in" />
            </div>
            <div>
              <label
                class="block text-xs font-bold text-gray-500 uppercase mb-1"
              >
                {{ t('clientProfile.info.lastName') }}
              </label>
              <InputText v-model="editForm.last_name" class="w-full" :disabled="clientData.is_walk_in" />
            </div>
          </div>
          <!-- Clients from before it was required may not have one yet. -->
          <GenderPicker v-if="!clientData.is_walk_in" v-model="editForm.gender" />
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                class="block text-xs font-bold text-gray-500 uppercase mb-1"
              >
                {{ t('clientProfile.info.email') }}
              </label>
              <InputText v-model="editForm.email" class="w-full" :disabled="clientData.is_walk_in" />
            </div>
            <div>
              <label
                class="block text-xs font-bold text-gray-500 uppercase mb-1"
              >
                {{ t('clientProfile.info.phone') }}
              </label>
              <InputText v-model="editForm.phone" class="w-full" :disabled="clientData.is_walk_in" />
            </div>
            <div>
              <label
                class="block text-xs font-bold text-gray-500 uppercase mb-1"
              >
                {{ t('clientProfile.info.dateOfBirth') }}
              </label>
              <Calendar
                v-model="editForm.date_of_birth"
                dateFormat="dd/mm/yy"
                class="w-full"
                placeholder="dd/mm/yyyy"
              />
            </div>
          </div>
          <div>
            <label class="block text-xs font-bold text-gray-500 uppercase mb-1">
              {{ t('clientProfile.info.notes') }}
            </label>
            <Textarea v-model="editForm.notes" rows="3" class="w-full" />
          </div>
          <div class="bg-gray-50 p-4 rounded-lg border border-gray-100">
            <div class="flex justify-between items-center mb-2">
              <span class="text-xs font-bold text-gray-500 uppercase"
                >{{ t('clientProfile.info.additionalDetails') }}</span
              >
              <Button
                icon="pi pi-plus"
                size="small"
                class="p-button-text p-button-sm"
                @click="addCustomField"
              />
            </div>

            <div
              v-if="editForm.custom_fields.length === 0"
              class="text-center py-4 text-gray-400 text-sm italic"
            >
              {{ t('clientProfile.info.noAdditionalDetails') }}
            </div>

            <div
              v-for="(field, idx) in editForm.custom_fields"
              :key="idx"
              class="flex flex-col sm:flex-row gap-2 mb-3 sm:mb-2 border-b sm:border-none border-gray-200 pb-3 sm:pb-0 last:border-0"
            >
              <div class="w-full sm:w-1/3">
                <InputText
                  v-model="field.title"
                  :placeholder="t('clientProfile.info.labelPlaceholder')"
                  class="w-full font-bold p-inputtext-sm bg-white"
                />
              </div>
              <div class="flex-grow flex gap-2">
                <InputText
                  v-model="field.value"
                  :placeholder="t('clientProfile.info.valuePlaceholder')"
                  class="w-full p-inputtext-sm"
                />
                <Button
                  icon="pi pi-trash"
                  class="p-button-danger p-button-text p-button-sm flex-shrink-0"
                  @click="editForm.custom_fields.splice(idx, 1)"
                />
              </div>
            </div>
          </div>

          <div class="pt-4 flex justify-end">
            <Button
              :label="t('clientProfile.info.saveChanges')"
              icon="pi pi-check"
              @click="saveClientInfo"
              :loading="saving"
              class="w-full sm:w-auto"
            />
          </div>
        </div>

        <div v-if="activeTab === 'History'" class="space-y-4">
          <div
            v-if="visibleHistory.length === 0"
            class="text-center text-gray-400 py-8"
          >
            {{ t('clientProfile.history.empty') }}
          </div>
          <!-- Each visit opens its booking, on top of this profile. -->
          <div
            v-for="appt in visibleHistory"
            :key="appt.id"
            role="button"
            tabindex="0"
            :aria-busy="openingId === appt.id"
            :aria-label="t('clientProfile.history.open')"
            class="flex flex-col sm:flex-row justify-between items-start sm:items-center p-4 border border-gray-100 rounded-lg bg-gray-50 gap-2 cursor-pointer hover:border-[var(--p-primary-300)] hover:bg-white focus-visible:outline-2 focus-visible:outline-[var(--p-primary-color)] transition-colors"
            data-testid="history-booking"
            @click="openBooking(appt)"
            @keydown.enter.prevent="openBooking(appt)"
            @keydown.space.prevent="openBooking(appt)"
          >
            <div>
              <div class="font-bold text-gray-900">
                <i v-if="openingId === appt.id" class="pi pi-spin pi-spinner text-sm text-[var(--p-primary-color)] mr-1"></i>
                {{ new Date(appt.start_time).toLocaleDateString("en-GB") }}
                <span class="text-gray-400 font-normal text-sm ml-2">{{
                  new Date(appt.start_time).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                }}</span>
              </div>
              <div class="text-sm text-gray-600 mt-1">
                {{ appt.service_names || t('clientProfile.history.noServices') }}
              </div>
              <div v-if="variationLine(appt.services_paid)" class="text-xs text-[var(--p-primary-700)] mt-0.5" data-testid="history-variation">
                {{ variationLine(appt.services_paid) }}
              </div>
              <div v-if="appt.staff_names" class="text-xs text-gray-400 mt-0.5">
                {{ appt.staff_names }}
              </div>
              <!-- Each service's own note. -->
              <div
                v-for="(svc, i) in (appt.services_paid || []).filter((x: any) => x.notes)"
                :key="i"
                class="text-xs text-gray-600 italic mt-1 whitespace-pre-line"
                data-testid="history-service-note"
              >
                <i class="pi pi-comment text-[10px] mr-1"></i><span class="not-italic font-medium">{{ svc.name }}:</span> {{ svc.notes }}
              </div>
            </div>
            <div
              class="flex justify-between w-full sm:w-auto sm:block text-right"
            >
              <span
                class="text-xs px-2 py-0.5 rounded uppercase font-bold mr-2"
                :class="historyBadge(appt.status)"
              >
                {{ t(`common.status.${statusKey(appt.status)}`) }}
              </span>
              <AppointmentNotesTip :appointment="appt" class="mr-1 align-middle" />
              <PaidAmount v-if="!authStore.isStaff" :paid="appt.paid" :total="appt.total" onlyPaid />
            </div>
          </div>
        </div>
        <div v-if="activeTab === 'Packages'">
          <ClientPackagesPanel :clientId="clientId" />
        </div>
        <div v-if="activeTab === 'Membership'" class="space-y-4">
          <div v-if="membershipLoading" class="text-center py-8">
            <i class="pi pi-spin pi-spinner text-2xl text-gray-400"></i>
          </div>

          <template v-else>
            <div v-if="membership" class="space-y-4">
              <div class="flex justify-between items-center p-4 bg-gray-50 rounded-lg border border-gray-100">
                <div>
                  <div class="font-bold text-gray-900">{{ membership.tier_name }}</div>
                  <span
                    class="text-xs px-2 py-0.5 rounded uppercase font-bold mt-1 inline-block"
                    :class="membershipStatusClass(membership.status)"
                  >
                    {{ t(`clientProfile.membership.status.${membership.status}`) }}
                  </span>
                </div>
                <div class="text-right text-sm text-gray-500">
                  {{ t('clientProfile.membership.renewsOn') }}<br />
                  <span class="font-bold text-gray-900">{{ new Date(membership.current_period_end).toLocaleDateString("en-GB") }}</span>
                </div>
              </div>

              <div v-if="membershipUsage.length" class="space-y-2">
                <div
                  v-for="u in membershipUsage"
                  :key="u.service_id"
                  class="flex justify-between items-center text-sm p-2 border-b border-gray-50 last:border-0"
                >
                  <span class="text-gray-700">{{ u.service_name }}</span>
                  <span class="font-medium text-gray-900">
                    {{
                      u.quota_per_month === null
                        ? t('clientProfile.membership.usedUnlimited', { used: u.used_this_month })
                        : t('clientProfile.membership.usedOfQuota', { used: u.used_this_month, quota: u.quota_per_month })
                    }}
                  </span>
                </div>
              </div>

              <div v-if="isShopAdmin" class="flex flex-wrap gap-2 pt-2">
                <Button :label="t('clientProfile.membership.renew')" size="small" @click="renewMembership" :loading="membershipActionLoading" />
                <Button :label="t('clientProfile.membership.changeTier')" size="small" text @click="showAssignMembership = !showAssignMembership" />
                <Button :label="t('clientProfile.membership.cancelMembership')" size="small" severity="danger" text @click="confirmCancelMembership" />
              </div>
            </div>

            <div v-else class="text-center text-gray-400 py-8">
              {{ t('clientProfile.membership.noActive') }}
            </div>

            <div v-if="isShopAdmin && (!membership || showAssignMembership)" class="border-t border-gray-100 pt-4 space-y-3">
              <h4 class="text-sm font-bold text-gray-700">{{ membership ? t('clientProfile.membership.changeTier') : t('clientProfile.membership.assignTitle') }}</h4>
              <Dropdown
                v-model="assignForm.tier_id"
                :options="allTiers"
                optionLabel="name"
                optionValue="id"
                :placeholder="t('clientProfile.membership.selectTier')"
                class="w-full"
              />
              <Dropdown
                v-model="assignForm.billing_cycle"
                :options="[
                  { label: t('common.billingCycle.monthly'), value: 'monthly' },
                  { label: t('common.billingCycle.yearly'), value: 'yearly' },
                ]"
                optionLabel="label"
                optionValue="value"
                class="w-full"
              />
              <Dropdown
                v-model="assignForm.payment_method"
                :options="MONEY_METHODS"
                :placeholder="t('clientProfile.membership.paymentMethod')"
                class="w-full"
              >
                <template #value="slotProps">
                  {{ slotProps.value ? methodChoiceLabel(t, slotProps.value) : "" }}
                </template>
                <template #option="slotProps">
                  {{ methodChoiceLabel(t, slotProps.option) }}
                </template>
              </Dropdown>
              <div class="flex gap-2">
                <Button
                  :label="t('common.confirm')"
                  size="small"
                  @click="assignMembership"
                  :loading="membershipActionLoading"
                  :disabled="!assignForm.tier_id"
                />
                <Button v-if="showAssignMembership" :label="t('common.cancel')" size="small" text @click="showAssignMembership = false" />
              </div>
            </div>
          </template>
        </div>
        <div v-if="activeTab === 'Files'" class="space-y-4">
          <div
            class="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:bg-gray-50 transition-colors cursor-pointer"
            @click="fileInput?.click()"
          >
            <input
              type="file"
              ref="fileInput"
              @change="handleFileUpload"
              class="hidden"
            />
            <div v-if="!uploading">
              <i class="pi pi-cloud-upload text-3xl text-gray-400"></i>
              <p class="text-sm text-gray-600 font-medium">
                {{ t('clientProfile.files.uploadPrompt') }}
              </p>
              <p class="text-xs text-gray-400 mt-1">{{ t('clientProfile.files.maxSize') }}</p>
              <Button :label="t('clientProfile.files.selectFile')" size="small" class="mt-1" />
            </div>
            <div v-else>
              <i class="pi pi-spin pi-spinner text-2xl text-indigo-600"></i>
              <p class="text-sm text-indigo-600 mt-2">{{ t('clientProfile.files.uploading') }}</p>
            </div>
          </div>

          <div class="space-y-2">
            <div
              v-for="file in files"
              :key="file.id"
              class="flex items-center justify-between p-3 bg-white border border-gray-200 rounded hover:shadow-sm"
            >
              <div class="flex items-center gap-3 overflow-hidden">
                <div
                  class="w-10 h-10 bg-blue-50 text-blue-500 rounded flex items-center justify-center flex-shrink-0"
                >
                  <i class="pi" :class="getFileIcon(file.file_type)"></i>
                </div>
                <div class="min-w-0">
                  <div class="font-medium text-gray-900 truncate">
                    {{ file.file_name }}
                  </div>
                  <div class="text-xs text-gray-500">
                    {{ formatSize(file.file_size) }} •
                    {{ new Date(file.uploaded_at).toLocaleDateString("en-GB") }}
                  </div>
                </div>
              </div>
              <div class="flex gap-1">
                <Button
                  v-if="isShopAdmin"
                  icon="pi pi-download"
                  class="p-button-text p-button-secondary p-button-rounded"
                  :loading="downloadingFileId === file.id"
                  @click="downloadFile(file)"
                />
                <Button
                  icon="pi pi-eye"
                  class="p-button-text p-button-secondary p-button-rounded"
                  @click="viewFile(file)"
                  v-tooltip="t('clientProfile.files.viewInNewTab')"
                  :loading="viewingFileId === file.id"
                />
                <Button
                  v-if="isShopAdmin"
                  icon="pi pi-trash"
                  class="p-button-text p-button-danger p-button-rounded"
                  @click="deleteFile(file.id)"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Dialog>
  <!-- Its own box for its questions (a file, a membership), named for this
       profile: one can be open inside a booking while the page has another. -->
  <ConfirmDialog :group="confirmGroup"></ConfirmDialog>
  <BookingFromHistory ref="bookingHost" @changed="onBookingChanged" />
</template>

<script lang="ts">
// Numbers each profile's question box (see confirmGroup below).
let profileCount = 0;
</script>

<script setup lang="ts">
import GenderPicker from "./GenderPicker.vue";
import { useNotify } from "../composables/useNotify";
import { variationLine } from "../utils/serviceVariations";
import { historyBadge, statusKey } from "../utils/appointmentStatus";
import { MONEY_METHODS, methodChoiceLabel } from "../utils/paymentMethods";
import { api, ApiError, ifRefused, saveBlob, withMessage } from "../api/http";
import { formatMoney } from "../utils/format";
import { ref, watch, computed } from "vue";
import ClientPackagesPanel from "./ClientPackagesPanel.vue";
import { useAuthStore } from "../stores/auth";
import { useSettingsStore } from "../stores/settings";
import { fullyHidden, hiddenAmount, shownMoney } from "../utils/paymentFilters";
import PaidAmount from "./PaidAmount.vue";
import BookingFromHistory from "./booking/BookingFromHistory.vue";
import AppointmentNotesTip from "./AppointmentNotesTip.vue";
import { useToast } from "primevue/usetoast";
import { useConfirm } from "primevue/useconfirm";
import { useI18n } from "vue-i18n";
const { t } = useI18n();
const authStore = useAuthStore();
const toast = useToast();
const notify = useNotify();
const pageConfirm = useConfirm();
const confirmGroup = `client-profile-${++profileCount}`;
const confirm: typeof pageConfirm = {
  ...pageConfirm,
  require: (options) => pageConfirm.require({ ...options, group: confirmGroup }),
};
const isShopAdmin = authStore.isShopAdmin;
const settingsStore = useSettingsStore();

// currentAppointmentId: the booking this profile was opened from, if any.
const props = defineProps(["clientId", "initialTab", "currentAppointmentId"]);
const emit = defineEmits(["refresh"]);

const isVisible = defineModel<boolean>("visible", { default: false });

const activeTab = ref("Info");
const loading = ref(false);
const saving = ref(false);
const uploading = ref(false);
const clientData = ref<any>(null);
const history = ref<any[]>([]);
const files = ref<any[]>([]);
const editForm = ref<any>({});
const fileInput = ref<HTMLInputElement | null>(null);
const viewingFileId = ref<number | null>(null); // Track which file is loading

// The cash and card filters hide the services paid that way, or part of one;
// a visit left with none is hidden, and its money shown leaves that out.
const visibleHistory = computed(() =>
  history.value
    .map((a) => {
      const services = a.services_paid || [];
      const hiddenCost = services.reduce((n: number, x: any) => n + hiddenAmount(x.hidden, settingsStore), 0);
      const money = shownMoney(Number(a.total_service_price || 0) + Number(a.total_product_price || 0), a.paid, services, settingsStore);
      if (!hiddenCost) return { ...a, ...money };
      const shown = services.filter((x: any) => !fullyHidden(x.charged, x.hidden, settingsStore));
      if (!shown.length) return null;
      return {
        ...a,
        ...money,
        services_paid: shown,
        service_names: shown.map((x: any) => x.name).join(", "),
        staff_names: [...new Set(shown.map((x: any) => x.staff).filter(Boolean))].join(", "),
        total_service_price: Number(a.total_service_price || 0) - hiddenCost,
        deposit_amount: Math.max(0, Number(a.deposit_amount || 0) - hiddenCost),
      };
    })
    .filter(Boolean),
);

// A visit opens its booking on top; the one this profile was opened from is
// already open behind it, so that one just closes the profile.
const bookingHost = ref<InstanceType<typeof BookingFromHistory> | null>(null);
const openingId = ref<string | null>(null);
const openBooking = async (appt: any) => {
  if (openingId.value) return;
  if (props.currentAppointmentId && appt.id === props.currentAppointmentId) {
    isVisible.value = false;
    return;
  }
  openingId.value = appt.id;
  try {
    await bookingHost.value?.open(appt);
  } finally {
    openingId.value = null;
  }
};
// Saved or paid there: this history and the page behind show it.
const onBookingChanged = () => {
  fetchClientData();
  emit("refresh");
};

const fetchClientData = async () => {
  if (!props.clientId) return;
  loading.value = true;
  try {
    const data = await api.get(`/api/v1/clients/${props.clientId}/full`);
    clientData.value = data.client;
    history.value = data.history;
    files.value = data.files;

    editForm.value = JSON.parse(JSON.stringify(data.client));
    if (!editForm.value.custom_fields) editForm.value.custom_fields = [];

    if (editForm.value.date_of_birth) {
      editForm.value.date_of_birth = new Date(editForm.value.date_of_birth);
    }
  } finally {
    loading.value = false;
  }
};

// --- Membership ---
const membership = ref<any>(null);
const membershipUsage = ref<any[]>([]);
const membershipLoading = ref(false);
const membershipActionLoading = ref(false);
const allTiers = ref<any[]>([]);
const showAssignMembership = ref(false);
const assignForm = ref<any>({ tier_id: null, billing_cycle: "monthly", payment_method: "cash" });

const membershipStatusClass = (status: string) => {
  if (status === "active") return "bg-green-100 text-green-700";
  if (status === "expired" || status === "cancelled") return "bg-red-100 text-red-700";
  return "bg-gray-100 text-gray-600";
};

const fetchMembership = async () => {
  if (!props.clientId) return;
  membershipLoading.value = true;
  try {
    const data = await api.get(`/api/v1/clients/${props.clientId}/membership`);
    membership.value = data.membership;
    membershipUsage.value = data.usage || [];
    showAssignMembership.value = false;
  } finally {
    membershipLoading.value = false;
  }
};

const fetchAllTiers = async () => {
  const tiers = await api.get("/api/v1/membership-tiers").catch(ifRefused(null));
  if (tiers) allTiers.value = tiers.filter((t: any) => t.is_active);
};

const assignMembership = async () => {
  if (!assignForm.value.tier_id) return;
  membershipActionLoading.value = true;
  try {
    await api
      .post(`/api/v1/clients/${props.clientId}/membership`, assignForm.value)
      .catch(withMessage(t('clientProfile.membership.toasts.assignFailed')));
    toast.add({ severity: "success", summary: t('clientProfile.membership.toasts.assigned'), life: 3000 });
    await fetchMembership();
  } catch (e: any) {
    notify.error(e.message);
  } finally {
    membershipActionLoading.value = false;
  }
};

const renewMembership = async () => {
  membershipActionLoading.value = true;
  try {
    await api
      .post(`/api/v1/clients/${props.clientId}/membership/renew`, { payment_method: "cash" })
      .catch(withMessage(t('clientProfile.membership.toasts.renewFailed')));
    toast.add({ severity: "success", summary: t('clientProfile.membership.toasts.renewed'), life: 3000 });
    await fetchMembership();
  } catch (e: any) {
    notify.error(e.message);
  } finally {
    membershipActionLoading.value = false;
  }
};

const confirmCancelMembership = () => {
  confirm.require({
    message: t('clientProfile.membership.cancelConfirmMessage'),
    header: t('clientProfile.membership.cancelMembership'),
    icon: "pi pi-exclamation-triangle",
    acceptClass: "p-button-danger",
    accept: async () => {
      try {
        await api.del(`/api/v1/clients/${props.clientId}/membership`).catch((e) => {
          throw e instanceof ApiError ? new Error(t('clientProfile.membership.toasts.cancelFailed')) : e;
        });
        toast.add({ severity: "success", summary: t('clientProfile.membership.toasts.cancelled'), life: 3000 });
        await fetchMembership();
      } catch (e: any) {
        notify.error(e.message);
      }
    },
  });
};

watch(
  () => isVisible.value,
  (val) => {
    if (val && props.clientId) {
      activeTab.value = props.initialTab || "Info";
      fetchClientData();
      fetchMembership();
      fetchAllTiers();
      settingsStore.fetchShopSettings();
    }
  },
  { immediate: true },
);

const addCustomField = () =>
  editForm.value.custom_fields.push({ title: "", value: "" });

const saveClientInfo = async () => {
  saving.value = true;
  try {
    const payload = { ...editForm.value };

    if (payload.date_of_birth) {
      const d = new Date(payload.date_of_birth);
      payload.date_of_birth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }

    const saved = await api
      .put(`/api/v1/clients/${props.clientId}`, payload)
      .then(() => true)
      .catch((e) => {
        if (!(e instanceof ApiError)) throw e;
        if (e.status === 409) toast.add({ severity: "warn", summary: t("clientProfile.walkInLocked"), life: 6000 });
        return false;
      });
    if (saved) {
      clientData.value = { ...clientData.value, ...payload };
      emit("refresh");
    }
  } finally {
    saving.value = false;
  }
};

const handleFileUpload = async (event: any) => {
  const file = event.target.files[0];
  if (!file) return;

  uploading.value = true;
  const formData = new FormData();
  formData.append("file", file);

  try {
    const uploaded = await api
      .upload(`/api/v1/clients/${props.clientId}/files`, formData)
      .then(() => true)
      .catch(ifRefused(false));
    if (uploaded) {
      await fetchClientData();
    } else {
      toast.add({
        severity: "error",
        summary: t('clientProfile.files.uploadFailedSummary'),
        detail: t('clientProfile.files.uploadFailedDetail'),
        life: 4000,
      });
    }
  } finally {
    uploading.value = false;
    if (fileInput.value) fileInput.value.value = "";
  }
};

const deleteFile = (fileId: number) => {
  confirm.require({
    message: t('clientProfile.files.deleteConfirmMessage'),
    header: t('clientProfile.files.deleteConfirmHeader'),
    icon: "pi pi-exclamation-triangle",
    acceptClass: "p-button-danger",
    accept: async () => {
      try {
        await api.del(`/api/v1/clients/files/${fileId}`);
        files.value = files.value.filter((f: any) => f.id !== fileId);
      } catch (e) {
        toast.add({
          severity: "error",
          summary: t('clientProfile.files.deleteFailedSummary'),
          detail: t('clientProfile.files.deleteFailedDetail'),
          life: 4000,
        });
      }
    },
  });
};

const formatSize = (bytes: number) => {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
};

const getFileIcon = (type: string) => {
  if (type.includes("image")) return "pi-image";
  if (type.includes("pdf")) return "pi-file-pdf";
  return "pi-file";
};


// Downloads a file under its own name, with the login in the request header
// (not ?token= in a link).
const downloadingFileId = ref<any>(null);
const downloadFile = async (file: any) => {
  downloadingFileId.value = file.id;
  try {
    saveBlob(await api.blob(`/api/v1/clients/files/${file.id}`), file.file_name || "file");
  } catch {
    toast.add({
      severity: "error",
      summary: t('clientProfile.files.previewFailedSummary'),
      detail: t('clientProfile.files.previewFailedDetail'),
      life: 3000,
    });
  } finally {
    downloadingFileId.value = null;
  }
};

const viewFile = async (file: any) => {
  viewingFileId.value = file.id;
  try {
    const blob = await api.blob(`/api/v1/clients/files/${file.id}`);
    const fileType = file.file_type || "application/pdf";
    const newBlob = new Blob([blob], { type: fileType });

    const blobUrl = window.URL.createObjectURL(newBlob);

    // Open the tab
    window.open(blobUrl, "_blank");

    // Kept a minute: freed after 100 ms, a slow tab could find it gone.
    setTimeout(() => {
      window.URL.revokeObjectURL(blobUrl);
    }, 60000);
  } catch (err) {
    toast.add({
      severity: "error",
      summary: t('clientProfile.files.previewFailedSummary'),
      detail: t('clientProfile.files.previewFailedDetail'),
      life: 3000,
    });
  } finally {
    viewingFileId.value = null;
  }
};
</script>

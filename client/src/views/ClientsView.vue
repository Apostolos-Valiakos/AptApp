<template>
  <div class="space-y-6">
    <!-- Phones (design B, MOBILE_PLAN step 6): a search box, one list that
         loads more as it scrolls, a row opens the client, ⋯ its actions, and
         + a new client. The header with the title is the layout's. -->
    <div v-if="phoneDesign" class="space-y-3" data-testid="clients-phone">
      <div class="flex gap-2">
        <label class="ph-search flex-1">
          <i class="pi pi-search"></i>
          <input v-model="search" type="search" :placeholder="t('clients.search')" :aria-label="t('clients.search')" data-testid="clients-phone-search" />
        </label>
        <button v-if="isShopAdmin" type="button" class="ph-row-btn ph-card !w-[50px] !h-[50px]" :aria-label="t('clients.export.button')" data-testid="clients-export" @click="openExport">
          <i class="pi pi-file-excel"></i>
        </button>
      </div>
      <div class="ph-label px-1">{{ t("clients.subtitle", { count: totalClients }) }}</div>
      <div v-if="clients.length" class="ph-list" data-testid="clients-phone-list">
        <div v-for="c in clients" :key="c.id" class="ph-row" data-testid="clients-phone-row">
          <button type="button" class="flex items-center gap-3 flex-1 min-w-0 text-left min-h-[44px]" @click="openProfile(c)">
            <span class="ph-avatar">{{ initialsOf(c) }}</span>
            <span class="ph-row-main">
              <b>{{ c.first_name }} {{ c.last_name }}</b>
              <span>{{ c.phone ? formatPhone(c.phone) : c.email || "—" }}</span>
              <span v-if="c.notes" class="!text-[#93652a]"><i class="pi pi-file-edit text-[10px] mr-1"></i>{{ c.notes }}</span>
            </span>
          </button>
          <span v-if="Number(c.outstanding_balance) > 0" class="ph-pill ph-pill-bad flex-none" data-testid="clients-phone-debt">{{ formatMoney(Number(c.outstanding_balance)) }}</span>
          <button type="button" class="ph-row-btn" :aria-label="t('common.actions')" data-testid="clients-phone-more" @click="rowActions = c">
            <i class="pi pi-ellipsis-v"></i>
          </button>
        </div>
      </div>
      <p v-else-if="!loading" class="ph-empty" data-testid="clients-phone-empty">{{ t("clients.empty.title") }}</p>
      <!-- Scrolling to here loads the next page. -->
      <div ref="moreSentinel" class="h-10 flex items-center justify-center text-[var(--ph-muted)]">
        <i v-if="loading" class="pi pi-spin pi-spinner"></i>
      </div>
      <button type="button" class="ph-fab" :aria-label="t('clients.addNew')" data-testid="clients-new" @click="openNew">
        <i class="pi pi-plus"></i>
      </button>
      <Drawer :visible="!!rowActions" position="bottom" class="ph-drawer !h-auto" :header="rowActions ? `${rowActions.first_name} ${rowActions.last_name}` : ''" @update:visible="(v: boolean) => !v && (rowActions = null)">
        <div v-if="rowActions" class="ph-actions" data-testid="clients-phone-actions">
          <button type="button" class="ph-action" @click="act(openProfile)"><i class="pi pi-user"></i>{{ t("clients.actions.viewProfile") }}</button>
          <a v-if="rowActions.phone" :href="`tel:${rowActions.phone}`" class="ph-action"><i class="pi pi-phone"></i>{{ formatPhone(rowActions.phone) }}</a>
          <button type="button" class="ph-action" data-testid="clients-phone-invite" @click="act(inviteClient)"><i class="pi pi-envelope"></i>{{ t("clients.actions.inviteToPortal") }}</button>
          <button v-if="isShopAdmin" type="button" class="ph-action ph-action-danger" data-testid="clients-phone-delete" @click="act(confirmDelete)"><i class="pi pi-trash"></i>{{ t("clients.actions.delete") }}</button>
        </div>
      </Drawer>
    </div>

    <template v-else>
    <!-- Page Header: on phones the buttons go under the title. -->
    <div data-w="list-head" class="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 sm:p-6">
      <div class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div class="flex items-center gap-3 min-w-0">
          <div data-w="list-icon"
            class="w-10 h-10 rounded-xl bg-[var(--p-primary-50)] flex items-center justify-center"
          >
            <i class="pi pi-users text-[var(--p-primary-600)]"></i>
          </div>
          <div data-w="list-titles">
            <h1 data-w="list-title" class="text-xl sm:text-2xl font-bold text-gray-900">
              {{ t("clients.title") }}
            </h1>
            <p data-w="list-count" class="text-sm text-gray-500">
              {{ t("clients.subtitle", { count: totalClients }) }}
            </p>
          </div>
        </div>
        <div class="flex flex-col-reverse sm:flex-row gap-2 w-full sm:w-auto">
          <Button
            v-if="isShopAdmin"
            class="flex-1 sm:flex-none whitespace-nowrap"
            icon="pi pi-file-excel"
            :label="t('clients.export.button')"
            severity="secondary"
            outlined
            data-testid="clients-export"
            @click="openExport"
          />
          <Button
            class="flex-1 sm:flex-none whitespace-nowrap"
            :label="t('clients.addNew')"
            icon="pi pi-plus"
            data-testid="clients-new"
            @click="openNew"
          />
        </div>
      </div>
    </div>

    <!-- Data Table Card -->
    <div data-w="list-plain" class="bg-white rounded-2xl shadow-sm border border-gray-100 p-3 sm:p-6">
      <DataTable
        :value="clients"
        :lazy="true"
        :paginator="true"
        :rows="pageRows"
        :totalRecords="totalClients"
        :rowsPerPageOptions="isPhone ? undefined : [15, 30, 50, 100]"
        :paginatorTemplate="isPhone ? PHONE_PAGINATOR_TEMPLATE : undefined"
        currentPageReportTemplate="{currentPage} / {totalPages}"
        responsiveLayout="scroll"
        class="p-datatable-sm cursor-pointer hover:bg-gray-50"
        :loading="loading"
        selectionMode="single"
        @row-click="(e) => openProfile(e.data)"
        @page="onPage"
      >
        <template #header>
          <div class="flex justify-between items-center gap-3">
            <div class="relative w-full sm:w-80">
              <i class="pi pi-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              <InputText
                v-model="search"
                type="search"
                :placeholder="t('clients.search')"
                class="w-full !pl-10"
              />
            </div>
            <div class="hidden sm:block text-sm text-gray-500 whitespace-nowrap">
              {{ t("clients.subtitle", { count: totalClients }) }}
            </div>
          </div>
        </template>

        <template #empty>
          <div
            class="flex flex-col items-center justify-center py-16 text-center"
          >
            <i class="pi pi-users text-5xl text-gray-200 mb-4"></i>
            <p class="text-gray-500 font-semibold text-lg">
              {{ t("clients.empty.title") }}
            </p>
            <p class="text-gray-400 text-sm mt-1">
              {{ t("clients.empty.subtitle") }}
            </p>
          </div>
        </template>

        <!-- Merged Client column -->
        <Column field="first_name" :header="t('clients.table.client')" sortable>
          <template #body="slotProps">
            <div class="flex items-center gap-3">
              <div
                class="w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm bg-[var(--p-primary-100)] text-[var(--p-primary-600)] flex-shrink-0"
              >
                {{ slotProps.data.first_name?.charAt(0)?.toUpperCase() }}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-semibold text-gray-900">
                    {{ slotProps.data.first_name }}
                    {{ slotProps.data.last_name }}
                  </span>
                  <span
                    v-if="
                      slotProps.data.custom_fields &&
                      slotProps.data.custom_fields.length > 0
                    "
                    class="ml-1 text-[10px] font-bold bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full"
                  >
                    {{
                      t("clients.table.notes", {
                        count: slotProps.data.custom_fields.length,
                      })
                    }}
                  </span>
                </div>
                <div class="text-xs text-gray-400 truncate">
                  {{ slotProps.data.email || "—" }}
                </div>
                <div
                  v-if="slotProps.data.notes"
                  class="text-xs text-amber-700 truncate max-w-[22rem]"
                  :title="slotProps.data.notes"
                  data-testid="client-row-notes"
                >
                  <i class="pi pi-file-edit text-[10px] mr-1"></i>{{ slotProps.data.notes }}
                </div>
                <a
                  v-if="slotProps.data.phone"
                  :href="'tel:' + slotProps.data.phone"
                  class="md:hidden inline-flex items-center min-h-[32px] text-sm text-green-600"
                  @click.stop
                >
                  {{ formatPhone(slotProps.data.phone) }}
                </a>
              </div>
            </div>
          </template>
        </Column>

        <Column
          field="phone"
          :header="t('clients.table.phone')"
          sortable
          headerClass="hidden md:table-cell"
          bodyClass="hidden md:table-cell"
        >
          <template #body="slotProps">
            <a
              :href="'tel:' + slotProps.data.phone"
              class="text-green-600 hover:underline text-sm"
              @click.stop
            >
              {{ formatPhone(slotProps.data.phone) }}
            </a>
          </template>
        </Column>

        <Column :header="isPhone ? '' : t('common.actions')" bodyClass="!px-1 md:!px-3">
          <template #body="slotProps">
            <div class="flex gap-0.5 md:gap-1.5 items-center justify-end md:justify-start">
              <Button
                icon="pi pi-envelope"
                class="p-button-rounded p-button-text p-button-sm p-button-info"
                v-tooltip.top="t('clients.actions.inviteToPortal')"
                :aria-label="t('clients.actions.inviteToPortal')"
                @click.stop="inviteClient(slotProps.data)"
              />
              <Button
                v-if="!isPhone"
                icon="pi pi-pencil"
                class="p-button-rounded p-button-text p-button-sm"
                v-tooltip.top="t('clients.actions.viewProfile')"
                :aria-label="t('clients.actions.viewProfile')"
                @click.stop="openProfile(slotProps.data)"
              />
              <Button
                v-if="isShopAdmin"
                icon="pi pi-trash"
                class="p-button-rounded p-button-text p-button-sm"
                severity="danger"
                v-tooltip.top="t('clients.actions.delete')"
                :aria-label="t('clients.actions.delete')"
                @click.stop="confirmDelete(slotProps.data)"
              />
            </div>
          </template>
        </Column>
      </DataTable>
    </div>
    </template>

    <!-- Excel export: the columns to include -->
    <Dialog
      v-model:visible="exportVisible"
      :header="t('clients.export.title')"
      modal
      class="w-full max-w-lg"
      data-testid="clients-export-dialog"
    >
      <p class="text-sm text-gray-500 mb-3">{{ t("clients.export.intro") }}</p>
      <div class="flex gap-3 mb-3 text-sm">
        <button type="button" class="font-semibold text-[var(--p-primary-700)] hover:underline" data-testid="export-all" @click="chosenColumns = exportColumns.map((c) => c.key)">
          {{ t("clients.export.selectAll") }}
        </button>
        <button type="button" class="font-semibold text-[var(--p-primary-700)] hover:underline" data-testid="export-none" @click="chosenColumns = []">
          {{ t("clients.export.clearAll") }}
        </button>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label v-for="c in exportColumns" :key="c.key" class="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
          <Checkbox v-model="chosenColumns" :value="c.key" :data-testid="`export-col-${c.key}`" />
          {{ c.label }}
        </label>
      </div>
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" text @click="exportVisible = false" />
        <Button
          icon="pi pi-file-excel"
          :label="t('clients.export.download')"
          :disabled="!chosenColumns.length"
          :loading="exporting"
          data-testid="export-download"
          @click="exportExcel"
        />
      </template>
    </Dialog>

    <!-- New Client Dialog -->
    <Dialog
      v-model:visible="dialogVisible"
      :header="t('clients.dialog.newClient')"
      modal
      class="w-full max-w-3xl"
    >
      <div class="space-y-5 mt-4">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{
              t("clients.dialog.firstName")
            }}</label>
            <InputText v-model="editingClient.first_name" class="w-full" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{
              t("clients.dialog.lastName")
            }}</label>
            <InputText v-model="editingClient.last_name" class="w-full" />
          </div>
          <GenderPicker v-model="editingClient.gender" :invalid="genderMissing" class="md:col-span-2" />
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{
              t("common.email")
            }}</label>
            <InputText
              v-model="editingClient.email"
              type="email"
              class="w-full"
            />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{
              t("common.phone")
            }}</label>
            <InputText v-model="editingClient.phone" class="w-full" data-testid="new-client-phone" />
          </div>
        </div>
        <PhoneMatches :matches="phoneMatches" @use="openExistingClient" />

        <div v-if="shopSettings">
          <span class="block text-xs font-bold text-gray-500 uppercase mb-3">
            {{ t("clients.dialog.activeServices") }}
          </span>
          <div class="grid grid-cols-3 gap-3">
            <div
              v-if="shopSettings.ergotherapia"
              role="checkbox"
              :aria-checked="editingClient.ergotherapia"
              :aria-label="t('common.services.ergotherapia')"
              tabindex="0"
              @click="editingClient.ergotherapia = !editingClient.ergotherapia"
              @keydown.enter.prevent="
                editingClient.ergotherapia = !editingClient.ergotherapia
              "
              @keydown.space.prevent="
                editingClient.ergotherapia = !editingClient.ergotherapia
              "
              :class="[
                'flex flex-col items-center p-3 rounded-xl border-2 cursor-pointer transition-all text-center',
                editingClient.ergotherapia
                  ? 'border-[var(--p-primary-500)] bg-[var(--p-primary-50)] text-[var(--p-primary-700)]'
                  : 'border-gray-300 bg-white text-gray-500 opacity-60',
              ]"
            >
              <i class="pi pi-briefcase mb-1"></i>
              <span
                class="text-[10px] font-bold uppercase tracking-tight leading-none"
                >{{ t("common.services.ergotherapia") }}</span
              >
            </div>

            <div
              v-if="shopSettings.physiotherapia"
              role="checkbox"
              :aria-checked="editingClient.physiotherapia"
              :aria-label="t('common.services.physiotherapia')"
              tabindex="0"
              @click="
                editingClient.physiotherapia = !editingClient.physiotherapia
              "
              @keydown.enter.prevent="
                editingClient.physiotherapia = !editingClient.physiotherapia
              "
              @keydown.space.prevent="
                editingClient.physiotherapia = !editingClient.physiotherapia
              "
              :class="[
                'flex flex-col items-center p-3 rounded-xl border-2 cursor-pointer transition-all text-center',
                editingClient.physiotherapia
                  ? 'border-[var(--p-primary-500)] bg-[var(--p-primary-50)] text-[var(--p-primary-700)]'
                  : 'border-gray-300 bg-white text-gray-500 opacity-60',
              ]"
            >
              <i class="pi pi-heart mb-1"></i>
              <span
                class="text-[10px] font-bold uppercase tracking-tight leading-none"
                >{{ t("common.services.physiotherapia") }}</span
              >
            </div>

            <div
              v-if="shopSettings.logotherapia"
              role="checkbox"
              :aria-checked="editingClient.logotherapia"
              :aria-label="t('common.services.logotherapia')"
              tabindex="0"
              @click="editingClient.logotherapia = !editingClient.logotherapia"
              @keydown.enter.prevent="
                editingClient.logotherapia = !editingClient.logotherapia
              "
              @keydown.space.prevent="
                editingClient.logotherapia = !editingClient.logotherapia
              "
              :class="[
                'flex flex-col items-center p-3 rounded-xl border-2 cursor-pointer transition-all text-center',
                editingClient.logotherapia
                  ? 'border-[var(--p-primary-500)] bg-[var(--p-primary-50)] text-[var(--p-primary-700)]'
                  : 'border-gray-300 bg-white text-gray-500 opacity-60',
              ]"
            >
              <i class="pi pi-comments mb-1"></i>
              <span
                class="text-[10px] font-bold uppercase tracking-tight leading-none"
                >{{ t("common.services.logotherapia") }}</span
              >
            </div>
          </div>
        </div>

        <div class="bg-gray-50 p-4 rounded-lg border border-gray-200">
          <div class="flex justify-between items-center mb-3">
            <label class="block text-sm font-medium text-gray-700">{{
              t("clients.dialog.customDetails")
            }}</label>
            <Button
              :label="t('clients.dialog.addField')"
              icon="pi pi-plus"
              size="small"
              class="p-button-text p-button-sm"
              @click="addCustomField"
            />
          </div>
          <div
            v-for="(field, index) in editingClient.custom_fields"
            :key="index"
            class="flex gap-3 mb-2 items-center"
          >
            <div class="w-1/3">
              <InputText
                v-model="field.title"
                :placeholder="t('clients.dialog.fieldTitle')"
                class="w-full p-inputtext-sm font-bold"
              />
            </div>
            <div class="flex-grow">
              <InputText
                v-model="field.value"
                :placeholder="t('clients.dialog.fieldValue')"
                class="w-full p-inputtext-sm"
              />
            </div>
            <Button
              icon="pi pi-trash"
              class="p-button-text p-button-danger p-button-sm"
              @click="removeCustomField(index)"
            />
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">{{
            t("common.notes")
          }}</label>
          <Textarea v-model="editingClient.notes" rows="3" class="w-full" />
        </div>
      </div>

      <template #footer>
        <Button
          :label="t('common.cancel')"
          icon="pi pi-times"
          class="p-button-text"
          @click="dialogVisible = false"
        />
        <!-- A client with this phone exists: a new one is a deliberate second choice. -->
        <Button
          v-if="phoneMatches.length"
          :label="t('clients.phoneMatch.createAnyway')"
          severity="secondary"
          outlined
          data-testid="new-client-save"
          @click="saveClient"
        />
        <Button
          v-else
          :label="t('common.save')"
          icon="pi pi-check"
          class="p-button-success"
          data-testid="new-client-save"
          @click="saveClient"
        />
      </template>
    </Dialog>

    <ClientProfileDialog
      v-model:visible="profileVisible"
      :clientId="selectedClientId"
      @refresh="fetchClients"
    />

    <ConfirmDialog></ConfirmDialog>
  </div>
</template>

<script setup lang="ts">
import { useNewFromLink } from "../composables/useNewFromLink";
import { useNotify } from "../composables/useNotify";
import { exportXlsx } from "../utils/exportXlsx";
import { api, ApiError, withMessage } from "../api/http";
import { usePhoneMatches } from "../composables/usePhoneMatches";
import PhoneMatches from "../components/PhoneMatches.vue";
import { ref, onMounted, onBeforeUnmount, computed, watch } from "vue";
import { formatMoney } from "../utils/format";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useToast } from "primevue/usetoast";
import { useConfirm } from "primevue/useconfirm";
import { useAuthStore } from "../stores/auth";
import { useSettingsStore } from "../stores/settings";
import { storeToRefs } from "pinia";
import { toLocalDateStr } from "../utils/staffAvailability";
import ClientProfileDialog from "../components/ClientProfileDialog.vue"; // Ensure correct path
import GenderPicker from "../components/GenderPicker.vue";
import { useIsPhone, PHONE_PAGINATOR_TEMPLATE } from "../composables/useIsPhone";
import { usePhoneDesign } from "../composables/usePhoneDesign";

const { t } = useI18n();
const authStore = useAuthStore();
const isShopAdmin = authStore.isShopAdmin;
// Phones: a lighter table (phone under the name, no extra columns) and a
// paginator that fits.
const isPhone = useIsPhone();
// The phone design (not on a phone set to the classic look).
const phoneDesign = usePhoneDesign();
const settingsStore = useSettingsStore();
const { shopSettings } = storeToRefs(settingsStore);

const toast = useToast();
const notify = useNotify();
const confirm = useConfirm();

const clients = ref<any[]>([]);
const loading = ref(true);
const dialogVisible = ref(false); // For creating NEW clients
const search = ref("");

// NEW: State for the Profile Dialog
const profileVisible = ref(false);
const selectedClientId = ref<string | null>(null);

const editingClient = ref<any>({
  id: null,
  first_name: "",
  last_name: "",
  email: "",
  phone: "",
  notes: "",
  custom_fields: [],
  ergotherapia: false,
  physiotherapia: false,
  logotherapia: false,
});

const route = useRoute();
const router = useRouter();

onMounted(() => {
  fetchClients();
  settingsStore.fetchShopSettings();
  // Deep link from the QR scanner's "Open full profile" button.
  if (route.query.open) {
    selectedClientId.value = String(route.query.open);
    profileVisible.value = true;
    const { open, ...rest } = route.query;
    router.replace({ query: rest });
  }
});

// Server-side pagination + search
const totalClients = ref(0);
const pageRows = ref(phoneDesign.value ? 30 : 15);
const pageOffset = ref(0);

const fetchClients = async () => {
  loading.value = true;
  try {
    const params = new URLSearchParams({
      limit: String(pageRows.value),
      offset: String(pageOffset.value),
    });
    if (search.value.trim()) params.append("search", search.value.trim());

    const data = await api.get(`/api/v1/clients?${params}`);
    // Phones add each page to the list (it scrolls); computers show one page.
    clients.value = phoneDesign.value && pageOffset.value > 0 ? [...clients.value, ...(data.clients || [])] : data.clients || [];
    totalClients.value = data.total || 0;
  } catch (err) {
    console.error(err);
    notify.error(t("clients.toast.loadFailed"));
  } finally {
    loading.value = false;
  }
};

// Phones: the next page when the end of the list comes into view.
const moreSentinel = ref<HTMLElement | null>(null);
const loadMore = () => {
  if (loading.value || clients.value.length >= totalClients.value) return;
  pageOffset.value = clients.value.length;
  fetchClients();
};
let moreObserver: IntersectionObserver | null = null;
watch(moreSentinel, (el) => {
  moreObserver?.disconnect();
  if (!el || typeof IntersectionObserver === "undefined") return;
  moreObserver = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && loadMore());
  moreObserver.observe(el);
});
onBeforeUnmount(() => moreObserver?.disconnect());
// The row's ⋯ sheet: the client it's for, and running one of its actions.
const rowActions = ref<any | null>(null);
const act = (fn: (c: any) => any) => {
  const c = rowActions.value;
  rowActions.value = null;
  if (c) fn(c);
};
const initialsOf = (c: any) => [c.first_name, c.last_name].filter(Boolean).map((w: string) => w[0]).join("").toLocaleUpperCase("el").slice(0, 2) || "·";

const onPage = (event: any) => {
  pageOffset.value = event.first;
  pageRows.value = event.rows;
  fetchClients();
};

// Debounced server-side search
let searchTimeout: ReturnType<typeof setTimeout> | null = null;
watch(search, () => {
  if (searchTimeout) clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    pageOffset.value = 0;
    fetchClients();
  }, 300);
});

// Excel export: every client, with the columns picked in the dialog (in this
// order). Service columns only for the services the shop has turned on.
const exportVisible = ref(false);
const exporting = ref(false);
const chosenColumns = ref<any>(null);
const dmy = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");
const yesNo = (v: boolean) => t(v ? "clients.export.yes" : "clients.export.no");
const exportColumns = computed(() => [
  { key: "first_name", label: t("clients.dialog.firstName"), value: (c: any) => c.first_name || "" },
  { key: "last_name", label: t("clients.dialog.lastName"), value: (c: any) => c.last_name || "" },
  { key: "email", label: t("common.email"), value: (c: any) => c.email || "" },
  { key: "phone", label: t("common.phone"), value: (c: any) => c.phone || "" },
  { key: "date_of_birth", label: t("clients.export.dateOfBirth"), value: (c: any) => dmy(c.date_of_birth) },
  { key: "gender", label: t("gender.label"), value: (c: any) => (c.gender ? t(`gender.${c.gender}`) : "") },
  { key: "balance", label: t("clients.export.balance"), value: (c: any) => Number(c.outstanding_balance || 0) },
  { key: "visits", label: t("clients.export.visits"), value: (c: any) => c.visits },
  { key: "last_visit", label: t("clients.export.lastVisit"), value: (c: any) => dmy(c.last_visit) },
  { key: "no_shows", label: t("clients.export.noShows"), value: (c: any) => c.no_shows },
  { key: "receive_emails", label: t("clients.export.receiveEmails"), value: (c: any) => yesNo(c.receive_emails) },
  ...["ergotherapia", "physiotherapia", "logotherapia"]
    .filter((s) => shopSettings.value?.[s])
    .map((s) => ({ key: s, label: t(`common.services.${s}`), value: (c: any) => yesNo(c[s]) })),
  { key: "notes", label: t("common.notes"), value: (c: any) => c.notes || "" },
  {
    key: "custom_fields",
    label: t("clients.dialog.customDetails"),
    value: (c: any) => (c.custom_fields || []).map((f: any) => `${f.title}: ${f.value}`).join("; "),
  },
]);
const openExport = () => {
  if (!chosenColumns.value) chosenColumns.value = exportColumns.value.map((c) => c.key);
  exportVisible.value = true;
};
const exportExcel = async () => {
  exporting.value = true;
  try {
    const all = await api.get("/api/v1/clients/export");
    const columns = exportColumns.value.filter((c) => chosenColumns.value.includes(c.key));
    const rows = all.map((client: any) => Object.fromEntries(columns.map((c) => [c.label, c.value(client)])));
    await exportXlsx(`clients_${toLocalDateStr(new Date())}.xlsx`, [
      { name: t("clients.export.sheetName"), rows, header: columns.map((c) => c.label), fitColumns: true },
    ]);
    exportVisible.value = false;
  } catch {
    notify.error(t("clients.export.failed"));
  } finally {
    exporting.value = false;
  }
};

// NEW: Open the full profile dialog
const openProfile = (client: any) => {
  selectedClientId.value = client.id;
  profileVisible.value = true;
};

// Clients who already have the phone typed for a new client (see usePhoneMatches).
const { matches: phoneMatches, showMatches: showPhoneMatches, reset: resetPhoneMatches } = usePhoneMatches(
  computed(() => editingClient.value?.phone),
);
watch(dialogVisible, (open) => {
  if (!open) resetPhoneMatches();
});
// One of them instead of a new client: their card.
const openExistingClient = (client: any) => {
  dialogVisible.value = false;
  openProfile(client);
};
const inviteClient = async (client: any) => {
  if (!client.email) {
    toast.add({
      severity: "warn",
      summary: t("clients.toast.missingEmail"),
      detail: t("clients.toast.missingEmailDetail"),
      life: 3000,
    });
    return;
  }

  try {
    await api.post(`/api/v1/clients/${client.id}/invite`).catch(withMessage("Failed to invite client"));

    toast.add({
      severity: "success",
      summary: t("clients.toast.invited"),
      detail: t("clients.toast.invitedDetail", { email: client.email }),
      life: 3000,
    });
  } catch (err: any) {
    notify.error(err.message);
  }
};
// Open the simple dialog for CREATION only
const openNew = () => {
  editingClient.value = {
    id: null, // Ensure ID is null so it posts to Create route
    first_name: "",
    last_name: "",
    gender: null,
    email: "",
    phone: "",
    notes: "",
    custom_fields: [],
    ergotherapia: false,
    physiotherapia: false,
    logotherapia: false,
  };
  genderMissing.value = false;
  dialogVisible.value = true;
};
// Shown once Save was pressed without a gender (required for a new client).
const genderMissing = ref(false);
// «Νέος πελάτης» from the phone tab bar's +.
useNewFromLink(openNew);

// Existing logic for local dynamic fields (only used in Creation now)
const addCustomField = () => {
  editingClient.value.custom_fields.push({ title: "", value: "" });
};

const removeCustomField = (index: number | string) => {
  editingClient.value.custom_fields.splice(Number(index), 1);
};

// Save logic (Only for Creation now)
const saveClient = async () => {
  if (!editingClient.value.first_name || !editingClient.value.last_name) {
    toast.add({
      severity: "warn",
      summary: t("common.required"),
      detail: t("clients.toast.requiredFields"),
      life: 3000,
    });
    return;
  }
  if (!editingClient.value.gender) {
    genderMissing.value = true;
    return;
  }

  // Since we use ClientProfileDialog for edits, this is strictly for POST (Create)
  try {
    // Same phone as an existing client: only after "create anyway".
    const answer = await api
      .post("/api/v1/clients", { ...editingClient.value, allow_same_phone: phoneMatches.value.length > 0 })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 409 && e.data?.error === "phone_exists") return e.data;
        throw e;
      });
    // Someone has this phone (found by the server as it saved): offer them.
    if (answer?.error === "phone_exists") {
      showPhoneMatches(answer.matches);
      return;
    }

    notify.success(t("clients.toast.created"));
    dialogVisible.value = false;
    fetchClients();
  } catch (err) {
    notify.error(t("clients.toast.saveFailed"));
  }
};

const confirmDelete = (client: any) => {
  confirm.require({
    message: t("clients.confirmDelete", {
      name: `${client.first_name} ${client.last_name}`,
    }),
    header: t("common.confirmDelete"),
    icon: "pi pi-exclamation-triangle",
    acceptClass: "p-button-danger",
    accept: () => deleteClient(client),
  });
};

const deleteClient = async (client: any) => {
  try {
    await api.del(`/api/v1/clients/${client.id}`).catch(withMessage("Failed to delete client"));

    notify.success(t("clients.toast.deleted"));

    fetchClients();
  } catch (err: any) {
    toast.add({
      severity: "error",
      summary: t("clients.toast.deleteDenied"),
      detail: err.message || t("clients.toast.saveFailed"),
      life: 5000,
    });
  }
};

const formatPhone = (phone: string) => {
  if (!phone) return "—";
  return phone.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3");
};
</script>


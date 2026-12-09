<template>
  <div class="space-y-6">
    <PhoneItemList v-if="isPhone" testid="shops-phone" :items="filteredShops" :row="phoneRow" :keyOf="(s: any) => s.id" :actions="phoneActions" :addLabel="t('platform.shops.addNew')" @open="editShop" @add="openNew" />
    <template v-else>
    <!-- Page Header -->
    <div class="bg-white rounded-2xl shadow-sm border border-gray-100 p-6" data-w="list-head">
      <div class="flex justify-between items-center">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-[var(--p-primary-50)] flex items-center justify-center" data-w="list-icon">
            <i class="pi pi-building text-[var(--p-primary-600)]"></i>
          </div>
          <div data-w="list-titles">
            <h1 class="text-2xl font-bold text-gray-900" data-w="list-title">{{ t('platform.shops.title') }}</h1>
            <p v-if="newDesign" data-w="list-count" class="text-sm text-gray-500">{{ t("platform.shops.count", shops.length) }}</p>
          </div>
        </div>
        <Button :label="t('platform.shops.addNew')" icon="pi pi-plus" @click="openNew" />
      </div>
    </div>

    <!-- Data Table Card -->
    <div class="bg-white rounded-2xl shadow-sm border border-gray-100 p-6" data-w="list-plain">
      <DataTable
        :value="filteredShops"
        :rows="10"
        paginator
        :rowsPerPageOptions="[10, 20, 50]"
        responsiveLayout="scroll"
        class="p-datatable-sm"
        :loading="tableLoading"
      >
        <template #header>
          <div class="flex justify-between items-center">
            <span class="p-input-icon-left">
              <i class="pi pi-search mr-3" />
              <InputText
                v-model="search"
                :placeholder="t('platform.shops.search')"
                class="w-80"
              />
            </span>
          </div>
        </template>

        <template #empty>
          <div class="flex flex-col items-center justify-center py-16 text-center">
            <i class="pi pi-building text-5xl text-gray-200 mb-4"></i>
            <p class="text-gray-500 font-semibold text-lg">{{ t('platform.shops.empty.title') }}</p>
          </div>
        </template>

        <Column field="name" :header="t('platform.shops.table.name')">
          <template #body="slotProps">
            <div class="font-semibold text-gray-900">{{ slotProps.data.name }}</div>
          </template>
        </Column>

        <Column :header="t('platform.shops.table.plan')">
          <template #body="slotProps">
            <Tag :value="slotProps.data.plan" severity="info" class="capitalize" />
          </template>
        </Column>

        <Column :header="t('platform.shops.table.status')">
          <template #body="slotProps">
            <Tag :value="slotProps.data.status" :severity="statusSeverity(slotProps.data.status)" class="capitalize" />
          </template>
        </Column>

        <Column :header="t('platform.shops.table.owner')">
          <template #body="slotProps">
            <div class="text-sm text-gray-700">{{ slotProps.data.owner_name || '—' }}</div>
            <div class="text-xs text-gray-400">{{ slotProps.data.owner_email || '' }}</div>
          </template>
        </Column>

        <Column :header="t('platform.shops.table.admins')" style="width: 100px">
          <template #body="slotProps">
            <span class="text-sm text-gray-700">{{ slotProps.data.admin_count }}</span>
          </template>
        </Column>

        <Column :header="t('platform.shops.table.createdAt')">
          <template #body="slotProps">
            <span class="text-sm text-gray-500">{{ formatDate(slotProps.data.created_at) }}</span>
          </template>
        </Column>

        <Column :header="t('common.actions')" style="width: 160px">
          <template #body="slotProps">
            <div class="flex gap-1.5 items-center">
              <Button
                icon="pi pi-pencil"
                class="p-button-rounded p-button-text p-button-sm"
                v-tooltip.top="t('platform.shops.tooltips.edit')"
                @click="editShop(slotProps.data)"
              />
              <Button
                icon="pi pi-users"
                class="p-button-rounded p-button-text p-button-sm p-button-secondary"
                v-tooltip.top="t('platform.shops.tooltips.manageAdmins')"
                @click="openAdminsDialog(slotProps.data)"
              />
              <Button
                icon="pi pi-sign-in"
                class="p-button-rounded p-button-text p-button-sm p-button-help"
                v-tooltip.top="t('platform.shops.tooltips.viewAs')"
                @click="confirmImpersonate(slotProps.data)"
              />
            </div>
          </template>
        </Column>
      </DataTable>
    </div>
    </template>
  </div>

  <!-- Add/Edit Shop Dialog -->
  <Dialog
    v-model:visible="showDialog"
    :header="editingShop.id ? t('platform.shops.dialog.editShop') : t('platform.shops.dialog.newShop')"
    modal
    class="w-full max-w-2xl"
    :style="{ maxHeight: '96dvh' }"
  >
    <!-- The shop's details in labelled parts: the shop, its owner, notes, and
         (for a new shop) its first admin login. -->
    <div class="space-y-6 mt-1">
      <section data-testid="shop-section-shop">
        <h3 class="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-gray-500 mb-3"><i class="pi pi-building"></i>{{ t('platform.shops.dialog.sections.shop') }}</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="md:col-span-2">
            <label class="block text-sm font-medium text-gray-700 mb-1" for="shop-name">{{ t('platform.shops.dialog.name') }}</label>
            <InputText id="shop-name" v-model="editingShop.name" class="w-full" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('platform.shops.dialog.plan') }}</label>
            <Dropdown v-model="editingShop.plan" :options="planOptions" optionLabel="label" optionValue="value" class="w-full" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('platform.shops.dialog.status') }}</label>
            <Dropdown v-model="editingShop.status" :options="statusOptions" optionLabel="label" optionValue="value" class="w-full" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('platform.shops.dialog.trialEndsAt') }}</label>
            <DatePicker v-model="editingShop.trial_ends_at" class="w-full" dateFormat="dd/mm/yy" showIcon />
          </div>
        </div>
      </section>

      <section class="border-t border-gray-100 pt-5" data-testid="shop-section-owner">
        <h3 class="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-gray-500 mb-3"><i class="pi pi-user"></i>{{ t('platform.shops.dialog.sections.owner') }}</h3>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1" for="shop-owner-name">{{ t('platform.shops.dialog.ownerName') }}</label>
            <InputText id="shop-owner-name" v-model="editingShop.owner_name" class="w-full" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1" for="shop-owner-email">{{ t('platform.shops.dialog.ownerEmail') }}</label>
            <InputText id="shop-owner-email" v-model="editingShop.owner_email" class="w-full" />
          </div>
        </div>
      </section>

      <section class="border-t border-gray-100 pt-5">
        <label class="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-gray-500 mb-3" for="shop-notes"><i class="pi pi-pencil"></i>{{ t('platform.shops.dialog.notes') }}</label>
        <Textarea id="shop-notes" v-model="editingShop.notes" class="w-full" rows="3" autoResize />
      </section>

      <section v-if="!editingShop.id" class="border-t border-gray-100 pt-5" data-testid="shop-section-admin">
        <div class="flex items-center gap-3 mb-3">
          <ToggleSwitch v-model="createAdminNow" inputId="shop-create-admin" />
          <label for="shop-create-admin" class="text-sm font-medium text-gray-700">{{ t('platform.shops.dialog.createAdminToggle') }}</label>
        </div>
        <div v-if="createAdminNow" class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('platform.shops.dialog.adminUsername') }}</label>
            <InputText v-model="editingShop.admin_username" class="w-full" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('platform.shops.dialog.adminPassword') }}</label>
            <InputText v-model="editingShop.admin_password" type="password" class="w-full" />
            <small class="block mt-1" :class="editingShop.admin_password && !passwordOk(editingShop.admin_password) ? 'text-red-500' : 'text-gray-500'" data-testid="password-rule">{{ t("common.passwordRule") }}</small>
          </div>
        </div>
      </section>
    </div>
    <template #footer>
      <Button :label="t('common.cancel')" icon="pi pi-times" text @click="showDialog = false" />
      <Button
        :label="t('common.save')"
        icon="pi pi-check"
        :disabled="createAdminNow && !!editingShop.admin_username && !passwordOk(editingShop.admin_password)"
        @click="saveShop"
        :loading="loading"
      />
    </template>
  </Dialog>

  <!-- Manage Admins Dialog -->
  <Dialog
    v-model:visible="showAdminsDialog"
    :header="t('platform.admins.title', { shop: adminsTarget?.name })"
    modal
    class="w-full max-w-2xl"
  >
    <div class="space-y-4 pt-2">
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3 items-end border-b border-gray-100 pb-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('staff.loginDialog.username') }}</label>
          <InputText v-model="newAdminUsername" class="w-full" />
        </div>
        <div class="flex gap-2">
          <div class="flex-1">
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('staff.loginDialog.password') }}</label>
            <InputText v-model="newAdminPassword" type="password" class="w-full" />
            <small class="block mt-1" :class="newAdminPassword && !passwordOk(newAdminPassword) ? 'text-red-500' : 'text-gray-500'" data-testid="password-rule">{{ t("common.passwordRule") }}</small>
          </div>
          <Button icon="pi pi-plus" :loading="loading" :disabled="!newAdminUsername || !passwordOk(newAdminPassword)" @click="createAdmin" />
        </div>
      </div>

      <DataTable :value="shopAdmins" class="p-datatable-sm" :loading="adminsLoading">
        <template #empty>
          <p class="text-sm text-gray-400 text-center py-6">{{ t('platform.admins.empty') }}</p>
        </template>
        <Column field="username" :header="t('platform.admins.table.username')" />
        <Column :header="t('platform.admins.table.status')">
          <template #body="slotProps">
            <Tag
              :value="slotProps.data.is_active ? t('platform.admins.active') : t('platform.admins.inactive')"
              :severity="slotProps.data.is_active ? 'success' : 'danger'"
            />
          </template>
        </Column>
        <Column :header="t('platform.admins.table.createdAt')">
          <template #body="slotProps">
            <span class="text-sm text-gray-500">{{ formatDate(slotProps.data.created_at) }}</span>
          </template>
        </Column>
        <Column :header="t('common.actions')" style="width: 140px">
          <template #body="slotProps">
            <div class="flex gap-1.5 items-center">
              <Button
                :icon="slotProps.data.is_active ? 'pi pi-ban' : 'pi pi-check'"
                class="p-button-rounded p-button-text p-button-sm"
                v-tooltip.top="slotProps.data.is_active ? t('platform.admins.deactivate') : t('platform.admins.reactivate')"
                @click="toggleAdminActive(slotProps.data)"
              />
              <Button
                icon="pi pi-key"
                class="p-button-rounded p-button-text p-button-sm p-button-secondary"
                v-tooltip.top="t('platform.admins.resetPassword')"
                @click="openResetPasswordDialog(slotProps.data)"
              />
            </div>
          </template>
        </Column>
      </DataTable>
    </div>
    <template #footer>
      <Button :label="t('common.close')" text @click="showAdminsDialog = false" />
    </template>
  </Dialog>

  <!-- Reset Password Dialog -->
  <Dialog
    v-model:visible="showResetPasswordDialog"
    :header="t('platform.admins.resetDialog.title')"
    modal
    class="w-full max-w-md"
  >
    <div class="pt-2">
      <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('platform.admins.resetDialog.newPassword') }}</label>
      <InputText v-model="resetPasswordValue" type="password" class="w-full" />
      <small class="block mt-1" :class="resetPasswordValue && !passwordOk(resetPasswordValue) ? 'text-red-500' : 'text-gray-500'" data-testid="password-rule">{{ t("common.passwordRule") }}</small>
    </div>
    <template #footer>
      <Button :label="t('common.cancel')" text @click="showResetPasswordDialog = false" />
      <Button :label="t('platform.admins.resetDialog.confirm')" icon="pi pi-check" @click="confirmResetPassword" :loading="loading" />
    </template>
  </Dialog>

  <ConfirmDialog></ConfirmDialog>
</template>

<script setup lang="ts">
import PhoneItemList from "../components/phone/PhoneItemList.vue";
import type { PhoneRow, PhoneAction } from "../components/phone/types";
import { usePhoneDesign } from "../composables/usePhoneDesign";
import { useWebDesign } from "../composables/useWebDesign";
import { useNotify } from "../composables/useNotify";
import { formatDate as dateText } from "../utils/format";
import { api, withMessage } from "../api/http";
import { ref, onMounted, computed } from "vue";
import { useI18n } from "vue-i18n";
import { useToast } from "primevue/usetoast";
import { useConfirm } from "primevue/useconfirm";
import { useRouter } from "vue-router";
import { useAuthStore } from "../stores/auth";
import { passwordOk } from "../utils/password";

const { t, locale } = useI18n();
// The phone design (not on a phone set to the classic look).
const isPhone = usePhoneDesign();
const newDesign = useWebDesign();
// Phones (design B, MOBILE_PLAN step 6): a shop per row; ⋯ for its admins
// and viewing as it.
const phoneRow = (s: any): PhoneRow => ({ title: s.name, subtitle: [s.plan, s.status].filter(Boolean).join(" · "), dim: s.status && s.status !== "active" });
const phoneActions = (): PhoneAction<any>[] => [
  { label: t("platform.shops.tooltips.edit"), icon: "pi pi-pencil", run: (s) => editShop(s) },
  { label: t("platform.shops.tooltips.manageAdmins"), icon: "pi pi-users", run: (s) => openAdminsDialog(s) },
  { label: t("platform.shops.tooltips.viewAs"), icon: "pi pi-eye", run: (s) => confirmImpersonate(s) },
];
const toast = useToast();
const notify = useNotify();
const confirm = useConfirm();
const router = useRouter();
const authStore = useAuthStore();

const shops = ref<any[]>([]);
const loading = ref(false);
const tableLoading = ref(false);
const search = ref("");
const showDialog = ref(false);
const editingShop = ref<any>({});
const createAdminNow = ref(false);

const planOptions = computed(() => [
  { label: t("platform.shops.plans.trial"), value: "trial" },
  { label: t("platform.shops.plans.basic"), value: "basic" },
  { label: t("platform.shops.plans.pro"), value: "pro" },
]);
const statusOptions = computed(() => [
  { label: t("platform.shops.statuses.active"), value: "active" },
  { label: t("platform.shops.statuses.suspended"), value: "suspended" },
  { label: t("platform.shops.statuses.cancelled"), value: "cancelled" },
]);

const statusSeverity = (status: string) => {
  if (status === "active") return "success";
  if (status === "suspended") return "warning";
  return "danger";
};

const formatDate = (d: string) => dateText(d, locale.value, "numeric", "—");

const fetchData = async () => {
  tableLoading.value = true;
  try {
    shops.value = await api.get("/api/v1/platform/shops");
  } catch (err) {
    console.error(err);
    notify.error(t("platform.shops.toast.loadFailed"));
  } finally {
    tableLoading.value = false;
  }
};

const filteredShops = computed(() => {
  if (!search.value) return shops.value;
  const term = search.value.toLowerCase();
  return shops.value.filter((s: any) => s.name.toLowerCase().includes(term));
});

const openNew = () => {
  editingShop.value = { id: null, plan: "trial", status: "active" };
  createAdminNow.value = false;
  showDialog.value = true;
};

const editShop = (data: any) => {
  editingShop.value = {
    ...data,
    trial_ends_at: data.trial_ends_at ? new Date(data.trial_ends_at) : null,
  };
  showDialog.value = true;
};

const saveShop = async () => {
  if (!editingShop.value.name) {
    toast.add({
      severity: "warn",
      summary: t("common.error"),
      detail: t("platform.shops.toast.nameRequired"),
      life: 3000,
    });
    return;
  }

  loading.value = true;
  const url = editingShop.value.id
    ? `/api/v1/platform/shops/${editingShop.value.id}`
    : "/api/v1/platform/shops";
  const method = editingShop.value.id ? "PUT" : "POST";

  const body: any = { ...editingShop.value };
  if (!createAdminNow.value) {
    delete body.admin_username;
    delete body.admin_password;
  }

  try {
    await api.request(method, url, body).catch(withMessage("Failed"));

    notify.success(t("platform.shops.toast.saved"));
    showDialog.value = false;
    fetchData();
  } catch (err: any) {
    notify.error(err.message || t("platform.shops.toast.saveFailed"));
  } finally {
    loading.value = false;
  }
};

// --- Admins management ---
const showAdminsDialog = ref(false);
const adminsTarget = ref<any>(null);
const shopAdmins = ref<any[]>([]);
const adminsLoading = ref(false);
const newAdminUsername = ref("");
const newAdminPassword = ref("");

const openAdminsDialog = async (shop: any) => {
  adminsTarget.value = shop;
  newAdminUsername.value = "";
  newAdminPassword.value = "";
  showAdminsDialog.value = true;
  adminsLoading.value = true;
  try {
    shopAdmins.value = await api.get(`/api/v1/platform/shops/${shop.id}/admins`);
  } catch (err) {
    console.error(err);
    shopAdmins.value = [];
  } finally {
    adminsLoading.value = false;
  }
};

const createAdmin = async () => {
  if (!newAdminUsername.value || !passwordOk(newAdminPassword.value)) return;
  loading.value = true;
  try {
    await api
      .post(`/api/v1/platform/shops/${adminsTarget.value.id}/admins`, {
        username: newAdminUsername.value,
        password: newAdminPassword.value,
      })
      .catch(withMessage("Failed"));

    notify.success(t("platform.admins.toast.created"));
    newAdminUsername.value = "";
    newAdminPassword.value = "";
    openAdminsDialog(adminsTarget.value);
    fetchData();
  } catch (err: any) {
    notify.error(err.message || t("platform.admins.toast.failed"));
  } finally {
    loading.value = false;
  }
};

const toggleAdminActive = (admin: any) => {
  confirm.require({
    message: admin.is_active
      ? t("platform.admins.confirmDeactivate", { username: admin.username })
      : t("platform.admins.confirmReactivate", { username: admin.username }),
    header: t("common.confirmDelete"),
    icon: "pi pi-exclamation-triangle",
    accept: async () => {
      try {
        await api.put(`/api/v1/platform/admins/${admin.id}`, { is_active: !admin.is_active });
        notify.success(t("platform.admins.toast.statusUpdated"));
        openAdminsDialog(adminsTarget.value);
        fetchData();
      } catch (err) {
        notify.error(t("platform.admins.toast.failed"));
      }
    },
  });
};

// --- Reset password ---
const showResetPasswordDialog = ref(false);
const resetPasswordTarget = ref<any>(null);
const resetPasswordValue = ref("");

const openResetPasswordDialog = (admin: any) => {
  resetPasswordTarget.value = admin;
  resetPasswordValue.value = "";
  showResetPasswordDialog.value = true;
};

const confirmResetPassword = async () => {
  if (!passwordOk(resetPasswordValue.value)) {
    toast.add({
      severity: "warn",
      summary: t("common.error"),
      detail: t("platform.admins.resetDialog.tooShort"),
      life: 3000,
    });
    return;
  }
  loading.value = true;
  try {
    await api
      .post(`/api/v1/platform/admins/${resetPasswordTarget.value.id}/reset-password`, {
        newPassword: resetPasswordValue.value,
      })
      .catch(withMessage("Failed"));

    notify.success(t("platform.admins.toast.passwordReset"));
    showResetPasswordDialog.value = false;
  } catch (err: any) {
    notify.error(err.message || t("platform.admins.toast.failed"));
  } finally {
    loading.value = false;
  }
};

// --- Impersonate ---
const confirmImpersonate = (shop: any) => {
  confirm.require({
    message: t("platform.shops.confirmImpersonate", { name: shop.name }),
    header: t("platform.shops.tooltips.viewAs"),
    icon: "pi pi-sign-in",
    accept: async () => {
      try {
        const data = await api.post(`/api/v1/platform/impersonate/${shop.id}`).catch(withMessage("Failed"));

        authStore.startImpersonation(data.token, data.user);
        notify.success(t("platform.shops.toast.impersonating", { name: shop.name }));
        router.push("/app/scheduler");
      } catch (err: any) {
        notify.error(err.message || t("platform.shops.toast.impersonateFailed"));
      }
    },
  });
};

onMounted(fetchData);
</script>

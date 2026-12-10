<template>
  <div data-w="list-plain" :class="phoneDesign ? '' : 'bg-white rounded-2xl shadow-sm border border-gray-100 p-4 sm:p-6'">
    <PhoneItemList v-if="phoneDesign" testid="products-phone" :items="shownProducts" :row="phoneRow" :keyOf="(p: any) => p.id" :actions="phoneActions" :searchText="(p: any) => (p.variations || []).map((v: any) => v.variation_name).join(' ')" :addLabel="t('products.addNew')" @open="editProduct" @add="openNewProductDialog" />
    <template v-else>
    <!-- Page Header: on phones the buttons go under the title. -->
    <div data-w="list-head" class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-4 sm:mb-6">
      <div class="flex items-center gap-3 min-w-0">
        <div data-w="list-icon" class="w-10 h-10 rounded-xl bg-[var(--p-primary-50)] flex items-center justify-center">
          <i class="pi pi-box text-[var(--p-primary-600)]"></i>
        </div>
        <div data-w="list-titles">
          <h1 data-w="list-title" class="text-xl sm:text-2xl font-bold text-gray-900">{{ t('products.title') }}</h1>
          <p v-if="newDesign" data-w="list-count" class="text-sm text-gray-500">{{ t('products.count', (productStore.products || []).length) }}</p>
          <p data-w="list-desc" class="text-sm text-gray-500 mt-0.5">{{ t('products.subtitle') }}</p>
        </div>
      </div>
      <div class="flex flex-col-reverse sm:flex-row gap-2 w-full sm:w-auto">
        <Button
          v-if="authStore.isAnalyticsAllowed"
          :label="t('products.usageTracking')"
          icon="pi pi-chart-line"
          severity="secondary"
          outlined
          class="w-full sm:w-auto whitespace-nowrap"
          @click="router.push('/app/product-usage')"
        />
        <Button
          :label="t('products.addNew')"
          icon="pi pi-plus"
          class="w-full sm:w-auto whitespace-nowrap"
          @click="openNewProductDialog"
        />
      </div>
    </div>

    <div class="relative w-full sm:w-80 mb-4">
      <i class="pi pi-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
      <InputText v-model="search" type="search" :placeholder="t('products.search')" class="w-full !pl-10" />
    </div>

    <!-- Phones set to the classic look (as before the phone design): a card
         per product, its variations across the full width. -->
    <div v-if="isPhone" class="space-y-3" data-testid="product-cards">
      <div v-if="!shownProducts.length" class="flex flex-col items-center justify-center py-16 text-center">
        <i class="pi pi-box text-4xl text-gray-300 mb-3"></i>
        <h3 class="text-base font-medium text-gray-400">{{ t('products.empty.title') }}</h3>
      </div>
      <div
        v-for="product in pagedProducts"
        :key="product.id"
        class="border border-gray-100 rounded-xl p-3"
      >
        <div class="flex items-start gap-2">
          <div class="flex-1 min-w-0">
            <div class="font-semibold text-gray-900">{{ product.name }}</div>
            <p v-if="product.description" class="text-sm text-gray-500 line-clamp-2">{{ product.description }}</p>
          </div>
          <Button
            icon="pi pi-pencil"
            class="p-button-rounded p-button-text flex-shrink-0"
            :aria-label="t('products.tooltips.edit')"
            @click="editProduct(product)"
          />
          <Button
            icon="pi pi-trash"
            class="p-button-rounded p-button-text flex-shrink-0"
            severity="danger"
            :aria-label="t('products.tooltips.delete')"
            @click="confirmDeleteProduct(product)"
          />
        </div>
        <div class="mt-2 space-y-1.5">
          <div
            v-for="variation in product.variations"
            :key="variation.id"
            class="flex items-center justify-between gap-2 pl-3 pr-1 py-1 bg-[#fff5f9] rounded-lg border border-gray-100"
          >
            <div class="min-w-0">
              <div class="text-sm font-medium truncate">{{ variation.variation_name || t('products.table.standard') }}</div>
              <div class="text-sm text-gray-500">{{ formatMoney(variation.price) }}</div>
            </div>
            <div class="flex items-center gap-1 flex-shrink-0">
              <Button
                icon="pi pi-minus"
                class="p-button-rounded p-button-text"
                severity="danger"
                :aria-label="t('products.table.stock') + ' −1'"
                :disabled="variation.stock_quantity <= 0"
                @click="adjustStock(variation.id, -1)"
              />
              <Tag :value="variation.stock_quantity" :severity="getStockSeverity(variation.stock_quantity)" class="min-w-[2.5rem] justify-center" />
              <Button
                icon="pi pi-plus"
                class="p-button-rounded p-button-text"
                severity="success"
                :aria-label="t('products.table.stock') + ' +1'"
                @click="adjustStock(variation.id, 1)"
              />
            </div>
          </div>
        </div>
      </div>
      <Paginator
        v-if="shownProducts.length > PHONE_ROWS"
        v-model:first="phoneFirst"
        :rows="PHONE_ROWS"
        :totalRecords="shownProducts.length"
        :template="PHONE_PAGINATOR_TEMPLATE"
        currentPageReportTemplate="{currentPage} / {totalPages}"
      />
    </div>

    <DataTable
      v-else
      :value="shownProducts"
      responsiveLayout="scroll"
      class="p-datatable-sm table-cells-top"
      :rowHover="true"
    >
      <template #empty>
        <div class="flex flex-col items-center justify-center py-16 text-center">
          <i class="pi pi-box text-4xl text-gray-300 mb-3"></i>
          <h3 class="text-base font-medium text-gray-400">{{ t('products.empty.title') }}</h3>
          <p class="text-sm text-gray-400 mt-1">{{ t('products.empty.subtitle') }}</p>
        </div>
      </template>

      <Column
        field="name"
        :header="t('products.table.productName')"
        sortable
        class="font-semibold"
      ></Column>

      <Column
        field="description"
        :header="t('products.table.description')"
      ></Column>

      <Column :header="t('products.table.variationsAndStock')">
        <template #body="slotProps">
          <div class="space-y-1.5">
            <div
              v-for="variation in slotProps.data.variations"
              :key="variation.id"
              class="flex items-center justify-between p-1.5 bg-[#fff5f9] rounded border border-gray-100"
            >
              <div class="flex flex-col">
                <span class="text-xs font-medium">
                  {{ variation.variation_name || t('products.table.standard') }}
                </span>
                <span class="text-xs text-gray-500">
                  {{ t('products.table.price') }}: {{ formatMoney(variation.price) }}
                </span>
              </div>

              <div class="flex items-center gap-2">
                <Tag
                  :value="variation.stock_quantity"
                  :severity="getStockSeverity(variation.stock_quantity)"
                />

                <div class="flex gap-1">
                  <Button
                    icon="pi pi-minus"
                    class="p-button-rounded p-button-text p-button-sm"
                    severity="danger"
                    @click="adjustStock(variation.id, -1)"
                    :disabled="variation.stock_quantity <= 0"
                  />
                  <Button
                    icon="pi pi-plus"
                    class="p-button-rounded p-button-text p-button-sm"
                    severity="success"
                    @click="adjustStock(variation.id, 1)"
                  />
                </div>
              </div>
            </div>
          </div>
        </template>
      </Column>

      <Column :header="t('common.actions')" headerClass="text-center">
        <template #body="slotProps">
          <div class="flex gap-2">
            <Button
              icon="pi pi-pencil"
              class="p-button-rounded p-button-text p-button-sm"
              v-tooltip.top="t('products.tooltips.edit')"
              :aria-label="t('products.tooltips.edit')"
              @click="editProduct(slotProps.data)"
            />
            <Button
              icon="pi pi-trash"
              class="p-button-rounded p-button-text p-button-sm"
              severity="danger"
              v-tooltip.top="t('products.tooltips.delete')"
              :aria-label="t('products.tooltips.delete')"
              @click="confirmDeleteProduct(slotProps.data)"
            />
          </div>
        </template>
      </Column>
    </DataTable>
    </template>

    <!-- Product Dialog -->
    <Dialog
      v-model:visible="productDialog"
      :header="isEdit ? t('products.dialog.editProduct') : t('products.dialog.createProduct')"
      modal
      :style="{ width: '50vw' }"
      :breakpoints="{ '960px': '90vw', '640px': '95vw' }"
    >
      <div class="space-y-4">
        <div>
          <label for="name" class="block text-sm font-medium text-gray-700 mb-1">{{ t('products.dialog.productName') }}</label>
          <InputText
            id="name"
            v-model="newProduct.name"
            class="w-full"
            :placeholder="t('products.dialog.productNamePlaceholder')"
          />
        </div>
        <div>
          <label for="desc" class="block text-sm font-medium text-gray-700 mb-1">{{ t('products.dialog.description') }}</label>
          <Textarea
            id="desc"
            v-model="newProduct.description"
            class="w-full"
            rows="2"
          />
        </div>

        <div class="border-t pt-4">
          <div class="flex justify-between items-center mb-3">
            <span class="text-sm font-semibold text-gray-700">{{ t('products.dialog.variations') }}</span>
            <Button
              :label="t('products.dialog.addVariation')"
              icon="pi pi-plus"
              size="small"
              text
              @click="addVariationRow"
            />
          </div>

          <div
            v-for="(v, index) in newProduct.variations"
            :key="index"
            class="mb-2 bg-gray-50 border border-gray-100 p-3 rounded-lg"
          >
          <!-- Three equal columns (one on phones). Number inputs need inputClass
               to fill theirs: PrimeVue sizes the inner input by itself. -->
          <div class="flex items-start gap-2">
            <div class="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div class="min-w-0">
                <label class="block text-xs font-medium text-gray-600 mb-1 truncate">{{ t('products.dialog.variationName') }}</label>
                <InputText
                  v-model="v.variation_name"
                  class="w-full p-inputtext-sm"
                  :placeholder="t('products.dialog.variationNamePlaceholder')"
                />
              </div>
              <div class="min-w-0">
                <label class="block text-xs font-medium text-gray-600 mb-1 truncate">{{ t('products.dialog.price') }}</label>
                <InputNumber
                  v-model="v.price"
                  mode="decimal"
                  :minFractionDigits="2"
                  class="w-full"
                  inputClass="p-inputtext-sm w-full"
                />
              </div>
              <div class="min-w-0">
                <label class="block text-xs font-medium text-gray-600 mb-1 truncate">{{ t('products.dialog.initialStock') }}</label>
                <InputNumber
                  v-model="v.stock_quantity"
                  :min="0"
                  class="w-full"
                  inputClass="p-inputtext-sm w-full"
                />
              </div>
              <!-- The bulk price is entered before VAT; the seller's commission is on the profit over it with VAT. -->
              <div class="min-w-0">
                <label class="block text-xs font-medium text-gray-600 mb-1 truncate">{{ t('products.dialog.bulkPrice') }}</label>
                <InputNumber
                  v-model="v.bulk_price"
                  mode="decimal"
                  :minFractionDigits="2"
                  :maxFractionDigits="2"
                  :min="0"
                  class="w-full"
                  inputClass="p-inputtext-sm w-full"
                  :data-testid="`variation-bulk-price-${index}`"
                />
              </div>
              <div class="sm:col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1 sm:self-end sm:min-h-[2.5rem] text-sm">
                <span class="text-gray-500">{{ t('products.dialog.bulkVat', { percent: BULK_VAT_PERCENT }) }}</span>
                <span :data-testid="`variation-bulk-total-${index}`">
                  {{ t('products.dialog.bulkTotal') }}:
                  <strong>{{ v.bulk_price == null ? '—' : formatMoney(bulkWithVat(v.bulk_price)) }}</strong>
                </span>
              </div>
            </div>
            <Button
              icon="pi pi-trash"
              severity="danger"
              text
              @click="removeVariationRow(index)"
              v-if="newProduct.variations.length > 1"
              class="mt-5 shrink-0"
              :aria-label="t('products.dialog.removeVariation')"
            />
          </div>
          </div>
        </div>
      </div>

      <template #footer>
        <Button
          :label="t('common.cancel')"
          icon="pi pi-times"
          text
          @click="productDialog = false"
        />
        <Button
          :label="t('products.dialog.saveProduct')"
          icon="pi pi-check"
          @click="saveProduct"
          :disabled="!newProduct.name || newProduct.variations.length === 0"
        />
      </template>
    </Dialog>

    <!-- Stock Adjust Dialog -->
    <Dialog
      v-model:visible="stockDialog"
      :header="t('products.adjustStock')"
      modal
      :style="{ width: '300px' }"
    >
      <div class="flex flex-col gap-3">
        <label class="font-bold">{{ selectedVariation?.variation_name }}</label>
        <InputNumber
          v-model="stockAdjustment"
          showButtons
          buttonLayout="horizontal"
          incrementButtonIcon="pi pi-plus"
          decrementButtonIcon="pi pi-minus"
          class="w-full"
        />
      </div>
      <template #footer>
        <Button :label="t('common.cancel')" text @click="stockDialog = false" />
        <Button :label="t('common.save')" @click="confirmStockAdjustment" />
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
import { api, ApiError } from "../api/http";
import { formatMoney } from "../utils/format";
import { BULK_VAT_PERCENT, bulkWithVat } from "../utils/money";
import { ref, computed, watch, onMounted } from "vue";
import { useWebDesign } from "../composables/useWebDesign";
import { useIsPhone, PHONE_PAGINATOR_TEMPLATE } from "../composables/useIsPhone";
import { usePhoneDesign } from "../composables/usePhoneDesign";
import { useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { useProductStore } from "../stores/products";
import { useAuthStore } from "../stores/auth";
import { useConfirm } from "primevue/useconfirm";

const { t } = useI18n();
// Phones (design B, MOBILE_PLAN step 6): a product per row, its stock on the right.
const stockOf = (p: any) => (p.variations || []).reduce((n: number, v: any) => n + Number(v.stock_quantity || 0), 0);
const phoneRow = (p: any): PhoneRow => ({
  title: p.name,
  subtitle: [(p.variations || []).map((v: any) => v.variation_name).filter(Boolean).join(", "), p.description].filter(Boolean).join(" · "),
  aside: `${t("products.table.stock")}: ${stockOf(p)}`,
  asideTone: stockOf(p) > 0 ? "mute" : "bad",
});
const phoneActions = (): PhoneAction<any>[] => [
  { label: t("products.tooltips.edit"), icon: "pi pi-pencil", run: (p) => editProduct(p) },
  { label: t("products.tooltips.delete"), icon: "pi pi-trash", run: (p) => confirmDeleteProduct(p), danger: true },
];
const router = useRouter();
const authStore = useAuthStore();

// Search by name; phones show cards a page at a time.
const search = ref("");
const shownProducts = computed<any[]>(() => {
  const term = search.value.trim().toLowerCase();
  const all = productStore.products || [];
  return term ? all.filter((p: any) => String(p.name || "").toLowerCase().includes(term)) : all;
});
const isPhone = useIsPhone();
// The phone design (not on a phone set to the classic look).
const phoneDesign = usePhoneDesign();
// The new computer design (docs/redesign/WEB_REDESIGN_PLAN.md step 5) shows a count above the title.
const newDesign = useWebDesign();
const PHONE_ROWS = 15;
const phoneFirst = ref(0);
const pagedProducts = computed(() => shownProducts.value.slice(phoneFirst.value, phoneFirst.value + PHONE_ROWS));
watch(search, () => (phoneFirst.value = 0));

// --- Type Definitions to fix errors ---
interface Variation {
  id?: number | string;
  variation_name: string;
  price: number;
  // Before VAT; null when not filled in.
  bulk_price?: number | null;
  stock_quantity: number;
}

interface Product {
  id?: number | string;
  name: string;
  description: string;
  variations: Variation[];
}

const productStore = useProductStore();
const notify = useNotify();
const confirm = useConfirm();

const stockDialog = ref(false);
const selectedVariation = ref<Variation | null>(null);
const stockAdjustment = ref(0);
const productDialog = ref(false);
const isEdit = ref(false);

const newProduct = ref<Product>({
  name: "",
  description: "",
  variations: [{ variation_name: "Standard", price: 0, stock_quantity: 0 }],
});

onMounted(() => {
  productStore.fetchProducts();
});

const openNewProductDialog = () => {
  isEdit.value = false;
  newProduct.value = {
    name: "",
    description: "",
    variations: [{ variation_name: "Standard", price: 0, bulk_price: null, stock_quantity: 0 }],
  };
  productDialog.value = true;
};
// «Νέο προϊόν» from the phone tab bar's +.
useNewFromLink(openNewProductDialog);

const editProduct = (product: Product) => {
  isEdit.value = true;
  newProduct.value = JSON.parse(JSON.stringify(product));
  productDialog.value = true;
};

const getStockSeverity = (qty: number) => {
  if (qty === 0) return "danger";
  if (qty < 5) return "warning";
  return "success";
};

const adjustStock = async (inventoryId: any, amount: number) => {
  try {
    await productStore.updateStock(inventoryId, amount);
    notify.success(t('products.toast.stockUpdated'));
  } catch (err) {
    notify.error(t('products.toast.stockFailed'));
  }
};

const confirmStockAdjustment = async () => {
  if (selectedVariation.value?.id && stockAdjustment.value !== 0) {
    await adjustStock(selectedVariation.value.id, stockAdjustment.value);
    stockDialog.value = false;
  }
};

const addVariationRow = () => {
  newProduct.value.variations.push({
    variation_name: "",
    price: 0,
    bulk_price: null,
    stock_quantity: 0,
  });
};

const removeVariationRow = (index: number) => {
  newProduct.value.variations.splice(index, 1);
};

const saveProduct = async () => {
  try {
    const method = isEdit.value ? "PUT" : "POST";
    const url = isEdit.value
      ? `/api/v1/products/${newProduct.value.id}`
      : "/api/v1/products";

    const refused = await api
      .request(method, url, newProduct.value)
      .then(() => null)
      .catch((e) => {
        if (e instanceof ApiError) return e;
        throw e;
      });

    if (!refused) {
      notify.success(isEdit.value ? t('products.toast.updated') : t('products.toast.created'));
      productDialog.value = false;
      await productStore.fetchProducts();
    } else {
      notify.error(refused.data?.error || t('products.toast.saveFailed'));
    }
  } catch (err) {
    notify.error(t('products.toast.saveFailed'));
  }
};

const confirmDeleteProduct = (product: Product) => {
  confirm.require({
    message: t('products.confirmDelete', { name: product.name }),
    header: t('common.confirmDelete'),
    icon: "pi pi-exclamation-triangle",
    acceptClass: "p-button-danger",
    accept: async () => {
      if (!product.id) return;
      try {
        await api.del(`/api/v1/products/${product.id}`);
        notify.success(t('products.toast.deleted'));
        await productStore.fetchProducts();
      } catch (err) {
        notify.error(t('products.toast.deleteFailed'));
      }
    },
  });
};
</script>


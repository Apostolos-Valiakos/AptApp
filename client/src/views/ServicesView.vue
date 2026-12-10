<template>
  <div class="space-y-6">
    <PhoneItemList v-if="isPhone" testid="services-phone" :items="services" :row="phoneRow" :keyOf="(s: any) => s.id" :actions="phoneActions" :addLabel="t('services.addNew')" @open="editService" @add="openNew" />
    <template v-else>
    <!-- Page Header: on phones the button goes under the title. -->
    <div data-w="list-head" class="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 sm:p-6">
      <div class="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div class="flex items-center gap-3 min-w-0">
          <div data-w="list-icon" class="w-10 h-10 rounded-xl bg-[var(--p-primary-50)] flex items-center justify-center">
            <i class="pi pi-list-check text-[var(--p-primary-600)]"></i>
          </div>
          <div data-w="list-titles">
            <h1 data-w="list-title" class="text-xl sm:text-2xl font-bold text-gray-900">{{ t('services.title') }}</h1>
            <p data-w="list-count" class="text-sm text-gray-500">{{ t('services.subtitle', { count: services.length }) }}</p>
          </div>
        </div>
        <Button
          :label="t('services.addNew')"
          icon="pi pi-plus"
          class="w-full sm:w-auto whitespace-nowrap"
          @click="openNew"
        />
      </div>
      <div class="mt-4 relative w-full sm:w-64">
        <i class="pi pi-search absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        <InputText
          v-model="search"
          type="search"
          :placeholder="t('services.search')"
          class="w-full !pl-10"
        />
      </div>
    </div>

    <div v-if="loading" class="bg-white rounded-2xl shadow-sm border border-gray-100 p-16 text-center">
      <i class="pi pi-spin pi-spinner text-3xl text-gray-300"></i>
    </div>

    <div v-else-if="!services.length" class="bg-white rounded-2xl shadow-sm border border-gray-100 py-16 text-center">
      <i class="pi pi-list text-5xl text-gray-200 mb-4"></i>
      <p class="text-gray-500 font-semibold text-lg">{{ t('services.empty.title') }}</p>
      <p class="text-gray-400 text-sm mt-1">{{ t('services.empty.subtitle') }}</p>
    </div>

    <!-- Search results: flat, non-draggable -->
    <div v-else-if="search" data-w="list-group" class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
      <div v-if="!searchResults.length" class="py-16 text-center">
        <i class="pi pi-search text-4xl text-gray-200 mb-3"></i>
        <p class="text-gray-400 text-sm">{{ t('services.noSearchResults') }}</p>
      </div>
      <div
        v-for="service in searchResults"
        :key="service.id"
        data-w="list-row" class="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 py-3 border-b border-gray-50 last:border-b-0 hover:bg-gray-50"
      >
        <ServiceRowBody :service="service" @edit="editService(service)" @delete="confirmDelete(service)" />
      </div>
    </div>

    <!-- Grouped, draggable view -->
    <template v-else>
      <p class="text-xs text-gray-400 flex items-center gap-1.5 px-1">
        <i class="pi pi-info-circle"></i>
        {{ t('services.dragHint') }}
      </p>

      <draggable
        v-model="groupedServices"
        item-key="label"
        handle=".category-drag-handle"
        class="space-y-4"
        ghost-class="drag-ghost"
        @end="onCategoryDragEnd"
      >
        <template #item="{ element: group }">
          <div data-w="list-group" class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div data-w="list-group-head" class="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 py-3 sm:py-4 border-b border-gray-100 bg-gray-50/60">
              <i class="pi pi-bars category-drag-handle cursor-grab active:cursor-grabbing text-gray-300 hover:text-gray-500"></i>
              <h3 class="font-bold text-gray-900 min-w-0 truncate">{{ group.label }}</h3>
              <span class="text-xs text-gray-400">({{ group.items.length }})</span>
              <button
                type="button"
                class="w-8 h-8 -m-1.5 flex-shrink-0 flex items-center justify-center text-gray-400 hover:text-gray-700"
                v-tooltip="t('services.renameCategory.button')"
                data-testid="rename-category"
                @click="openRenameCategory(group.label)"
              >
                <i class="pi pi-pencil text-xs"></i>
              </button>
              <div class="ml-auto flex items-center gap-2">
                <ColorPicker
                  :modelValue="resolveServiceColor(null, group.items[0]?.category_color_code).replace('#', '')"
                  format="hex"
                  v-tooltip="t('services.categoryColorTooltip')"
                  @change="(e: any) => saveCategoryColor(group.label, e.value)"
                />
                <button
                  v-if="group.items[0]?.category_color_code"
                  type="button"
                  class="text-gray-400 hover:text-gray-700"
                  v-tooltip="t('services.clearCategoryColor')"
                  @click="saveCategoryColor(group.label, null)"
                >
                  <i class="pi pi-times text-xs"></i>
                </button>
              </div>
            </div>
            <draggable
              v-model="group.items"
              item-key="id"
              handle=".service-drag-handle"
              ghost-class="drag-ghost"
              @end="onServiceDragEnd(group)"
            >
              <template #item="{ element: service }">
                <div data-w="list-row" class="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 py-3 border-b border-gray-50 last:border-b-0 hover:bg-gray-50">
                  <i class="pi pi-bars service-drag-handle cursor-grab active:cursor-grabbing text-gray-300 hover:text-gray-500 text-sm"></i>
                  <ServiceRowBody :service="service" @edit="editService(service)" @delete="confirmDelete(service)" />
                </div>
              </template>
            </draggable>
          </div>
        </template>
      </draggable>

      <!-- Uncategorized — always last, service-level drag only (no category to reposition) -->
      <div v-if="uncategorizedGroup.items.length" data-w="list-group" class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden mt-4">
        <div data-w="list-group-head" class="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 py-3 sm:py-4 border-b border-gray-100 bg-gray-50/60">
          <h3 class="font-bold text-gray-900">{{ uncategorizedGroup.label }}</h3>
          <span class="text-xs text-gray-400">({{ uncategorizedGroup.items.length }})</span>
        </div>
        <draggable
          v-model="uncategorizedGroup.items"
          item-key="id"
          handle=".service-drag-handle"
          ghost-class="drag-ghost"
          @end="onServiceDragEnd(uncategorizedGroup)"
        >
          <template #item="{ element: service }">
            <div data-w="list-row" class="flex items-center gap-2 sm:gap-3 px-3 sm:px-5 py-3 border-b border-gray-50 last:border-b-0 hover:bg-gray-50">
              <i class="pi pi-bars service-drag-handle cursor-grab active:cursor-grabbing text-gray-300 hover:text-gray-500 text-sm"></i>
              <ServiceRowBody :service="service" @edit="editService(service)" @delete="confirmDelete(service)" />
            </div>
          </template>
        </draggable>
      </div>
    </template>

    <!-- Rename a category (and it on all its services) -->
    </template>

    <Dialog
      v-model:visible="renameCategory.visible"
      :header="t('services.renameCategory.title')"
      modal
      :style="{ width: '24rem', maxWidth: '95vw' }"
    >
      <label class="block text-sm font-medium text-gray-700 mb-1">{{ t("services.renameCategory.newName") }}</label>
      <InputText
        v-model="renameCategory.to"
        class="w-full"
        autofocus
        maxlength="100"
        data-testid="rename-category-input"
        @keydown.enter="saveRenameCategory"
      />
      <p class="text-xs text-gray-400 mt-2">{{ t("services.renameCategory.note") }}</p>
      <template #footer>
        <Button :label="t('common.cancel')" text @click="renameCategory.visible = false" />
        <Button
          :label="t('common.save')"
          icon="pi pi-check"
          :loading="renameCategory.saving"
          :disabled="!renameCategory.to.trim() || renameCategory.to.trim() === renameCategory.from"
          data-testid="rename-category-save"
          @click="saveRenameCategory"
        />
      </template>
    </Dialog>

    <!-- Edit / Add Dialog -->
    <Dialog
      v-model:visible="dialogVisible"
      :header="editingService?.id ? t('services.dialog.editService') : t('services.dialog.newService')"
      modal
      class="w-full max-w-2xl"
      :style="{ maxHeight: '96dvh' }"
    >
      <!-- The form in parts: only one shows at a time; all stay filled in, and
           Save works from any of them. -->
      <div class="flex gap-1 border-b border-gray-200 mb-4 overflow-x-auto" role="tablist">
        <button
          v-for="tab in FORM_TABS"
          :key="tab"
          type="button"
          role="tab"
          :aria-selected="formTab === tab"
          :aria-controls="`service-tab-${tab}`"
          class="relative px-3 py-2 text-sm font-semibold whitespace-nowrap border-b-2 -mb-px transition-colors"
          :class="formTab === tab ? 'border-[var(--p-primary-color)] text-[var(--p-primary-color)]' : 'border-transparent text-gray-500 hover:text-gray-800'"
          :data-testid="`service-tab-${tab}`"
          @click="formTab = tab"
        >
          {{ t(`services.dialog.tabs.${tab}`) }}
          <span v-if="tab === 'basic' && basicMissing" class="absolute top-1.5 -right-0.5 w-2 h-2 rounded-full bg-red-500" aria-hidden="true"></span>
        </button>
      </div>
      <div v-show="formTab === 'basic'" role="tabpanel" :id="`service-tab-basic`" data-testid="service-tab-panel-basic">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('services.dialog.serviceName') }}</label>
            <InputText
              v-model="editingService.name"
              :placeholder="t('services.dialog.serviceNamePlaceholder')"
              class="w-full"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('services.dialog.category') }}</label>
            <Dropdown
              v-model="editingService.category"
              :options="categoryOptions"
              editable
              :placeholder="t('services.dialog.selectCategory')"
              class="w-full"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('services.dialog.duration') }}</label>
            <InputNumber
              v-model="editingService.duration_minutes"
              :min="15"
              :max="360"
              showButtons
              class="w-full"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('services.dialog.price') }}</label>
            <InputNumber
              v-model="editingService.price"
              mode="decimal"
              :minFractionDigits="2"
              :maxFractionDigits="2"
              :disabled="comboPriced"
              class="w-full"
            />
            <p v-if="comboPriced" class="text-xs text-gray-400 mt-1">{{ t('services.dialog.comboPriceFromParts') }}</p>
          </div>

          <!-- Color picker — full width with light gray background -->
          <div class="md:col-span-2 p-4 bg-gray-50 rounded-xl border border-gray-200">
            <label class="block text-sm font-medium text-gray-700 mb-3">{{ t('services.dialog.serviceColor') }}</label>
            <div class="flex items-start gap-6">
              <ColorPicker v-model="editingService.color_code" format="hex" />
              <div class="flex-grow">
                <p class="text-xs text-gray-500 mb-3">
                  {{ t('services.dialog.colorNote') }}
                </p>
                <div class="flex items-center gap-3">
                  <InputText
                    v-model="editingService.color_code"
                    class="p-inputtext-sm w-36"
                    placeholder="#000000"
                  />
                  <div
                    class="w-10 h-10 rounded-lg border border-gray-200 shadow-sm transition-colors flex-shrink-0"
                    :style="{ backgroundColor: editingService.color_code }"
                  ></div>
                  <span class="text-xs text-gray-400 font-mono">{{ editingService.color_code }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Online booking opt-in -->
          <div class="md:col-span-2 flex items-start gap-3 p-4 bg-gray-50 rounded-xl border border-gray-200">
            <Checkbox v-model="editingService.bookable_online" :binary="true" inputId="bookableOnline" />
            <label for="bookableOnline" class="cursor-pointer">
              <span class="block text-sm font-medium text-gray-700">{{ t('services.dialog.bookableOnline') }}</span>
              <span class="block text-xs text-gray-500 mt-0.5">{{ t('services.dialog.bookableOnlineNote') }}</span>
            </label>
          </div>

        </div>
      </div>
      <div v-show="formTab === 'variations'" role="tabpanel" :id="`service-tab-variations`" data-testid="service-tab-panel-variations">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
          <!-- Combination of services -->
          <div class="md:col-span-2 p-4 bg-gray-50 rounded-xl border border-gray-200">
            <div class="flex items-start gap-3">
              <Checkbox v-model="isCombo" :binary="true" inputId="isCombo" />
              <label for="isCombo" class="cursor-pointer">
                <span class="block text-sm font-medium text-gray-700">{{ t('services.dialog.isCombo') }}</span>
                <span class="block text-xs text-gray-500 mt-0.5">{{ t('services.dialog.isComboNote') }}</span>
              </label>
            </div>
            <div v-if="isCombo" class="mt-3">
              <MultiSelect
                v-model="editingService.combo_component_ids"
                :options="comboComponentOptions"
                optionLabel="name"
                optionValue="id"
                filter
                display="chip"
                :placeholder="t('services.dialog.comboComponentsPlaceholder')"
                class="w-full"
              />
              <!-- The price of each part inside this combination (optional, all or none). -->
              <div v-if="comboParts.length" class="mt-3 space-y-2" data-testid="combo-part-prices">
                <p class="text-xs text-gray-500">{{ t('services.dialog.comboPartPricesNote') }}</p>
                <div v-for="part in comboParts" :key="part.id" class="flex items-center gap-3">
                  <span class="flex-1 min-w-0 text-sm text-gray-700 truncate">{{ part.name }}</span>
                  <span class="text-xs text-gray-400 whitespace-nowrap">{{ formatMoney(part.price) }}</span>
                  <InputNumber
                    v-model="editingService.combo_part_prices[part.id]"
                    mode="decimal"
                    :min="0"
                    :minFractionDigits="2"
                    :maxFractionDigits="2"
                    :placeholder="t('services.dialog.comboPartPrice')"
                    :inputId="`combo-price-${part.id}`"
                    inputClass="w-28"
                  />
                </div>
                <p v-if="comboPricesPartial" class="text-xs text-amber-600">{{ t('services.dialog.comboPricesIncomplete') }}</p>
              </div>
              <p class="text-xs text-gray-400 mt-2" v-if="comboSummary">{{ comboSummary }}</p>
            </div>
          </div>

          <!-- Multiple variations (e.g. "30 min" / "60 min", each its own price) -->
          <div class="md:col-span-2 p-4 bg-gray-50 rounded-xl border border-gray-200">
            <div class="flex items-start gap-3">
              <Checkbox v-model="hasVariations" :binary="true" inputId="hasVariations" />
              <label for="hasVariations" class="cursor-pointer">
                <span class="block text-sm font-medium text-gray-700">{{ t('services.dialog.hasVariations') }}</span>
                <span class="block text-xs text-gray-500 mt-0.5">{{ t('services.dialog.hasVariationsNote') }}</span>
              </label>
            </div>
            <div v-if="hasVariations" class="mt-3 space-y-2">
              <div
                v-for="(variation, idx) in editingService.variations"
                :key="idx"
                class="grid grid-cols-[minmax(0,1fr)_minmax(0,7rem)_minmax(0,7rem)_auto] items-center gap-2 bg-white p-2 rounded-lg border border-gray-200"
              >
                <InputText
                  v-model="variation.name"
                  :placeholder="t('services.dialog.variationNamePlaceholder')"
                  class="p-inputtext-sm w-full min-w-0"
                />
                <InputNumber
                  v-model="variation.duration_minutes"
                  :placeholder="t('services.dialog.duration')"
                  suffix=" min"
                  class="w-full min-w-0"
                  inputClass="p-inputtext-sm w-full"
                />
                <InputNumber
                  v-model="variation.price"
                  mode="currency"
                  currency="EUR"
                  class="w-full min-w-0"
                  inputClass="p-inputtext-sm w-full"
                />
                <Button
                  icon="pi pi-trash"
                  severity="danger"
                  text
                  size="small"
                  @click="editingService.variations.splice(idx, 1)"
                />
              </div>
              <Button
                :label="t('services.dialog.addVariation')"
                icon="pi pi-plus"
                text
                size="small"
                @click="editingService.variations.push({ name: '', duration_minutes: 30, price: 0 })"
              />
            </div>
          </div>
        </div>
      </div>
      <div v-show="formTab === 'staff'" role="tabpanel" :id="`service-tab-staff`" data-testid="service-tab-panel-staff">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
          <!-- Default staff for this service (used when this service appears as a combo component block) -->
          <div class="md:col-span-2">
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('services.dialog.defaultStaff') }}</label>
            <Dropdown
              v-model="editingService.default_staff_id"
              :options="staffList"
              optionLabel="name"
              optionValue="id"
              showClear
              filter
              :placeholder="t('services.dialog.defaultStaffPlaceholder')"
              class="w-full"
            />
            <p class="text-xs text-gray-400 mt-1">{{ t('services.dialog.defaultStaffNote') }}</p>
          </div>

          <!-- Staff eligibility -->
          <div class="md:col-span-2 p-4 bg-gray-50 rounded-xl border border-gray-200">
            <div class="flex items-center justify-between mb-3 gap-3">
              <div>
                <span class="block text-sm font-medium text-gray-700">{{ t('services.dialog.staffEligibility') }}</span>
                <span class="block text-xs text-gray-500 mt-0.5">{{ t('services.dialog.staffEligibilityNote') }}</span>
              </div>
              <button
                type="button"
                class="text-xs font-medium text-[var(--p-primary-600)] hover:underline whitespace-nowrap"
                @click="toggleAllStaff"
              >
                {{ allStaffChecked ? t('services.dialog.deselectAllStaff') : t('services.dialog.selectAllStaff') }}
              </button>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <label
                v-for="staff in staffList"
                :key="staff.id"
                class="flex items-center gap-2 text-sm text-gray-700 cursor-pointer"
              >
                <Checkbox v-model="editingService.staff_ids" :value="staff.id" />
                {{ staff.name }}
              </label>
            </div>
          </div>

        </div>
      </div>
      <div v-show="formTab === 'bonus'" role="tabpanel" :id="`service-tab-bonus`" data-testid="service-tab-panel-bonus">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
          <!-- For the staff bonus: a redemption or a package's sessions count as
               another service; any service can earn a fixed amount instead. -->
          <div class="md:col-span-2" data-testid="service-bonus-link">
            <label class="block text-sm font-medium text-gray-700 mb-1">{{ t('services.dialog.bonusService') }}</label>
            <Dropdown
              v-model="editingService.bonus_service_id"
              :options="bonusServiceOptions"
              optionLabel="label"
              optionValue="id"
              showClear
              filter
              :placeholder="t(isRedemption ? 'services.dialog.bonusServicePlaceholder' : 'services.dialog.bonusServicePackagePlaceholder')"
              class="w-full"
              data-testid="service-bonus-service"
            />
            <p class="text-xs text-gray-400 mt-1">{{ t(isRedemption ? 'services.dialog.bonusServiceNote' : 'services.dialog.bonusServicePackageNote') }}</p>
          </div>
          <div class="md:col-span-2">
            <label class="block text-sm font-medium text-gray-700 mb-1" for="service-bonus-fixed">{{ t('services.dialog.bonusFixed') }}</label>
            <InputNumber
              v-model="editingService.bonus_fixed"
              inputId="service-bonus-fixed"
              mode="currency"
              currency="EUR"
              locale="el-GR"
              :min="0"
              :max="1000"
              :placeholder="t('services.dialog.bonusFixedPlaceholder')"
              class="w-full"
              data-testid="service-bonus-fixed"
            />
            <p class="text-xs text-gray-400 mt-1">{{ t('services.dialog.bonusFixedNote') }}</p>
          </div>
          <div class="md:col-span-2">
            <label class="block text-sm font-medium text-gray-700 mb-1" for="service-bonus-minutes">{{ t('services.dialog.bonusMinutes') }}</label>
            <InputNumber
              v-model="editingService.bonus_minutes"
              inputId="service-bonus-minutes"
              :min="1"
              :max="1440"
              :placeholder="t('services.dialog.bonusMinutesPlaceholder')"
              class="w-full"
              data-testid="service-bonus-minutes"
            />
            <p class="text-xs text-gray-400 mt-1">{{ t('services.dialog.bonusMinutesNote') }}</p>
          </div>

        </div>
      </div>

      <template #footer>
        <Button
          :label="t('common.cancel')"
          icon="pi pi-times"
          variant="text"
          @click="dialogVisible = false"
        />
        <Button
          :label="editingService?.id ? t('common.save') : t('common.save')"
          icon="pi pi-check"
          severity="success"
          @click="saveService"
        />
      </template>
    </Dialog>

    <!-- Delete Confirm Dialog -->
    <ConfirmDialog></ConfirmDialog>
  </div>
</template>

<script setup lang="ts">
import { useNewFromLink } from "../composables/useNewFromLink";
import PhoneItemList from "../components/phone/PhoneItemList.vue";
import type { PhoneRow, PhoneAction } from "../components/phone/types";
import { usePhoneDesign } from "../composables/usePhoneDesign";
import { useNotify } from "../composables/useNotify";
import { formatDuration } from "../utils/format";
import { round2 } from "../utils/money";
import { formatMoney } from "../utils/format";
import { ref, onMounted, computed, watch, h } from "vue";
import { useI18n } from "vue-i18n";
import { useToast } from "primevue/usetoast";
import { useConfirm } from "primevue/useconfirm";
import Checkbox from "primevue/checkbox";
import MultiSelect from "primevue/multiselect";
import draggable from "vuedraggable";
import { groupServicesByCategory } from "../utils/serviceGroups";
import { resolveServiceColor } from "../utils/serviceColors";
import { api, ApiError } from "../api/http";

const { t } = useI18n();
// The phone design (not on a phone set to the classic look).
const isPhone = usePhoneDesign();
// Phones (design B, MOBILE_PLAN step 6): a service per row with its category,
// length and price. Categories (order, names, colours) are set on a computer.
const phoneRow = (s: any): PhoneRow => ({
  title: s.name,
  subtitle: [s.category || t("services.table.uncategorized"), `${s.duration_minutes}′`, formatMoney(Number(s.price || 0))].join(" · "),
  dim: s.is_active === false,
});
const phoneActions = (): PhoneAction<any>[] => [
  { label: t("common.edit"), icon: "pi pi-pencil", run: (s) => editService(s) },
  { label: t("common.delete"), icon: "pi pi-trash", run: (s) => confirmDelete(s), danger: true },
];

// Small reusable row body (name/duration/price/badges/actions), shared by the
// search-results list, each category group, and the uncategorized group —
// defined inline via the render function so it stays in this one file rather
// than a whole extra component just for a ~15-line row.
const ServiceRowBody = (props: { service: any }, { emit }: any) =>
  h("div", { class: "flex items-center gap-3 flex-1 min-w-0" }, [
    h("div", {
      class: "w-1 h-8 rounded-full flex-shrink-0",
      style: {
        backgroundColor: resolveServiceColor(props.service.color_code, props.service.category_color_code),
      },
    }),
    h("div", { class: "flex-1 min-w-0" }, [
      h("div", { class: "flex items-center gap-2 flex-wrap" }, [
        h("span", { class: "font-semibold text-gray-900" }, props.service.name),
        props.service.combo_components?.length
          ? h(
              "span",
              {
                class:
                  "text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-[var(--p-primary-50)] text-[var(--p-primary-600)]",
                title: props.service.combo_components.map((c: any) => c.name).join(" + "),
              },
              t("services.table.combo"),
            )
          : null,
        props.service.variations?.length
          ? h(
              "span",
              {
                class:
                  "text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-purple-50 text-purple-600",
              },
              t("services.table.hasOptions", { count: props.service.variations.length }),
            )
          : null,
      ]),
      // Phones: duration · price · bookable online, under the name.
      h("div", { class: "md:hidden flex items-center gap-3 mt-1 text-sm text-gray-600" }, [
        h("span", { class: "inline-flex items-center gap-1" }, [
          h("i", { class: "pi pi-clock text-gray-400 text-xs" }),
          formatDurationLabel(props.service.duration_minutes),
        ]),
        h("span", { class: "font-medium text-gray-800" }, formatMoney(props.service.price)),
        props.service.bookable_online
          ? h("i", { class: "pi pi-check-circle text-green-600 text-xs", title: t("services.dialog.bookableOnline") })
          : null,
      ]),
    ]),
    h("span", { class: "hidden md:inline-flex items-center gap-1.5 text-sm text-gray-700 flex-shrink-0 w-24" }, [
      h("i", { class: "pi pi-clock text-gray-400 text-xs" }),
      formatDurationLabel(props.service.duration_minutes),
    ]),
    h("span", { class: "hidden md:inline-flex items-center gap-1 text-sm font-medium text-gray-800 flex-shrink-0 w-20" }, [
      formatMoney(props.service.price),
    ]),
    h("i", {
      class: props.service.bookable_online
        ? "hidden md:inline pi pi-check-circle text-green-600 flex-shrink-0"
        : "hidden md:inline pi pi-minus text-gray-300 flex-shrink-0",
      title: t("services.dialog.bookableOnline"),
    }),
    h("div", { class: "flex gap-0.5 sm:gap-1 items-center flex-shrink-0", "data-w": "row-actions" }, [
      h(
        "button",
        {
          type: "button",
          class: "w-10 h-10 sm:w-auto sm:h-auto sm:p-2 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-500",
          title: t("common.edit"),
          onClick: () => emit("edit"),
        },
        h("i", { class: "pi pi-pencil text-sm" }),
      ),
      h(
        "button",
        {
          type: "button",
          class: "w-10 h-10 sm:w-auto sm:h-auto sm:p-2 flex items-center justify-center rounded-full hover:bg-red-50 text-red-500",
          "data-w": "row-delete",
          title: t("common.delete"),
          onClick: () => emit("delete"),
        },
        h("i", { class: "pi pi-trash text-sm" }),
      ),
    ]),
  ]);
ServiceRowBody.props = ["service"];
ServiceRowBody.emits = ["edit", "delete"];

onMounted(() => {
  fetchServices();
  fetchStaff();
});

const toast = useToast();
const notify = useNotify();
const confirm = useConfirm();

const services = ref<any[]>([]);
// Services in this category are redemptions (see migration 0020).
const REDEMPTION_CATEGORY = "Εξαργύρωση";
const staffList = ref<any[]>([]);
const loading = ref(true);
const dialogVisible = ref(false);
const search = ref("");
const isCombo = ref(false);
const hasVariations = ref(false);

const groupedServices = ref<{ label: string; items: any[] }[]>([]);
const uncategorizedGroup = ref<{ label: string; items: any[] }>({ label: "", items: [] });

const rebuildGroups = () => {
  const uncategorizedLabel = t("services.table.uncategorized");
  const grouped = groupServicesByCategory(services.value, uncategorizedLabel);
  groupedServices.value = grouped.filter((g) => g.label !== uncategorizedLabel);
  uncategorizedGroup.value = grouped.find((g) => g.label === uncategorizedLabel) || {
    label: uncategorizedLabel,
    items: [],
  };
};

const searchResults = computed(() => {
  if (!search.value) return [];
  const q = search.value.toLowerCase();
  return services.value.filter(
    (s) => s.name.toLowerCase().includes(q) || s.category?.toLowerCase().includes(q),
  );
});

const editingService = ref<any>({
  id: null,
  name: "",
  category: "",
  duration_minutes: 60,
  price: 0.0,
  color_code: "var(--p-primary-100)",
  bookable_online: false,
  default_staff_id: null,
  combo_component_ids: [],
  variations: [],
  staff_ids: [],
});

const allStaffChecked = computed(
  () => staffList.value.length > 0 && editingService.value.staff_ids?.length === staffList.value.length,
);

const toggleAllStaff = () => {
  editingService.value.staff_ids = allStaffChecked.value ? [] : staffList.value.map((s: any) => s.id);
};

// Services this one could list as combo components — everything except
// itself (a combo can't include itself as a part of itself).
const comboComponentOptions = computed(() =>
  services.value.filter((s: any) => s.id !== editingService.value.id),
);

// The parts in the order picked, each with its own price inside the combination.
const comboParts = computed(() =>
  isCombo.value
    ? (editingService.value.combo_component_ids || [])
        .map((id: string) => services.value.find((s: any) => s.id === id))
        .filter(Boolean)
    : [],
);
const partPrice = (id: string) => editingService.value.combo_part_prices?.[id];
const isSet = (v: any) => v != null && v !== "";
// Every part has a price: the combination costs their sum.
const comboPriced = computed(
  () => comboParts.value.length > 0 && comboParts.value.every((p: any) => isSet(partPrice(p.id))),
);
const comboPricesPartial = computed(
  () => !comboPriced.value && comboParts.value.some((p: any) => isSet(partPrice(p.id))),
);
watch(
  () => comboParts.value.map((p: any) => partPrice(p.id)),
  () => {
    if (comboPriced.value) {
      const sum = comboParts.value.reduce((total: number, p: any) => total + Number(partPrice(p.id)), 0);
      editingService.value.price = round2(sum);
    }
  },
);

const comboSummary = computed(() => {
  if (!isCombo.value || !editingService.value.combo_component_ids?.length) return "";
  if (comboPriced.value) return t("services.dialog.comboPricedSummary", { price: formatMoney(editingService.value.price) });
  const picked = comboComponentOptions.value.filter((s: any) =>
    editingService.value.combo_component_ids.includes(s.id),
  );
  const minutes = picked.reduce((sum: number, s: any) => sum + (s.duration_minutes || 0), 0);
  const price = picked.reduce((sum: number, s: any) => sum + Number(s.price || 0), 0);
  return t("services.dialog.comboComponentsSummary", {
    minutes,
    price: formatMoney(price),
  });
});

watch(isCombo, (val) => {
  if (!val) editingService.value.combo_component_ids = [];
});

watch(hasVariations, (val) => {
  if (!val) editingService.value.variations = [];
  else if (!editingService.value.variations?.length) {
    editingService.value.variations = [{ name: "", duration_minutes: 30, price: 0 }];
  }
});

const fetchStaff = async () => {
  try {
    staffList.value = await api.get("/api/v1/staff");
  } catch (err) {
    // Non-critical — the default-staff dropdown and eligibility grid just stay empty.
  }
};

const categories = [
  "Hair",
  "Nails",
  "Massage",
  "Facial",
  "Makeup",
  "Waxing",
  "Other",
];

const categoryOptions = computed(() =>
  [...new Set([...categories, ...services.value.map((s: any) => (s.category || "").trim()).filter(Boolean)])].sort(
    (a, b) => a.localeCompare(b),
  ),
);

const fetchServices = async () => {
  try {
    services.value = await api.get("/api/v1/services");
    rebuildGroups();
  } catch (err) {
    notify.error(t('services.toast.loadFailed'));
  } finally {
    // Also when it fails (the spinner used to stay on).
    loading.value = false;
  }
};

const saveCategoryColor = async (name: string, color: string | null) => {
  try {
    await api.put("/api/v1/service-categories/color", {
      name,
      color_code: color ? `#${color.replace(/^#/, "")}` : null,
    });
    fetchServices();
  } catch {
    notify.error(t("services.toast.saveFailed"));
  }
};

const renameCategory = ref({ visible: false, from: "", to: "", saving: false });
const openRenameCategory = (name: string) => {
  renameCategory.value = { visible: true, from: name, to: name, saving: false };
};
const saveRenameCategory = async () => {
  const { from } = renameCategory.value;
  const to = renameCategory.value.to.trim();
  if (!to || to === from) return;
  renameCategory.value.saving = true;
  try {
    await api.put("/api/v1/service-categories/rename", { from, to });
    renameCategory.value.visible = false;
    toast.add({ severity: "success", summary: t("services.renameCategory.done", { name: to }), life: 3000 });
    fetchServices();
  } catch (e) {
    const exists = e instanceof ApiError && e.data?.error === "category_exists";
    notify.error(t(exists ? "services.renameCategory.exists" : "services.toast.saveFailed"));
  } finally {
    renameCategory.value.saving = false;
  }
};

// Saves a new order after a drag; if it fails, says so and reloads the real order.
const saveOrder = async (url: string, order: any[]) => {
  try {
    await api.put(url, { order });
  } catch (err) {
    notify.error(t("services.toast.reorderFailed"));
    fetchServices();
  }
};
const onCategoryDragEnd = () => saveOrder("/api/v1/service-categories/reorder", groupedServices.value.map((g) => g.label));
const onServiceDragEnd = (group: { items: any[] }) => saveOrder("/api/v1/services/reorder", group.items.map((s) => s.id));

// The service form's tabs; it opens on the first.
const FORM_TABS = ["basic", "variations", "staff", "bonus"] as const;
const formTab = ref<(typeof FORM_TABS)[number]>("basic");
// The required fields (name, category) are on the first tab: a red dot there
// while they're empty, after a save was tried.
const triedSave = ref(false);
const basicMissing = computed(() => triedSave.value && (!editingService.value.name || !editingService.value.category));

const isRedemption = computed(() => String(editingService.value.category || "").trim() === REDEMPTION_CATEGORY);
// What a redemption or a package can count as: the shop's other services, not redemptions.
const bonusServiceOptions = computed(() =>
  services.value
    .filter((s: any) => s.id !== editingService.value.id && String(s.category || "").trim() !== REDEMPTION_CATEGORY && (s.is_active !== false || s.id === editingService.value.bonus_service_id))
    .map((s: any) => ({ id: s.id, label: `${s.name} · ${formatMoney(s.price)}` })),
);

const openNew = () => {
  editingService.value = {
    name: "",
    category: "",
    duration_minutes: 60,
    price: 0.0,
    color_code: "var(--p-primary-100)",
    bookable_online: false,
    default_staff_id: null,
    bonus_service_id: null,
    bonus_fixed: null,
    bonus_minutes: null,
    combo_component_ids: [],
    combo_part_prices: {},
    variations: [],
    staff_ids: staffList.value.map((s: any) => s.id),
  };
  isCombo.value = false;
  hasVariations.value = false;
  formTab.value = "basic";
  triedSave.value = false;
  dialogVisible.value = true;
};

const editService = (service: any) => {
  editingService.value = {
    ...service,
    bonus_fixed: service.bonus_fixed == null ? null : Number(service.bonus_fixed),
    bonus_minutes: service.bonus_minutes == null ? null : Number(service.bonus_minutes),
    combo_component_ids: (service.combo_components || []).map((c: any) => c.id),
    combo_part_prices: Object.fromEntries(
      (service.combo_components || []).map((c: any) => [c.id, c.combo_price == null ? null : Number(c.combo_price)]),
    ),
    variations: (service.variations || []).map((v: any) => ({ ...v, price: Number(v.price) })),
    staff_ids: [...(service.eligible_staff_ids || [])],
  };
  isCombo.value = (service.combo_components || []).length > 0;
  hasVariations.value = (service.variations || []).length > 0;
  formTab.value = "basic";
  triedSave.value = false;
  dialogVisible.value = true;
};

const saveService = async () => {
  triedSave.value = true;
  if (!editingService.value.name || !editingService.value.category) {
    formTab.value = "basic";
    toast.add({
      severity: "warn",
      summary: t('common.required'),
      detail: t('services.toast.validationError'),
      life: 3000,
    });
    return;
  }

  if (comboPricesPartial.value) {
    toast.add({
      severity: "warn",
      summary: t('common.required'),
      detail: t('services.dialog.comboPricesIncomplete'),
      life: 4000,
    });
    return;
  }

  const payload = { ...editingService.value };
  // Each part with its price inside the combination (null: not set).
  payload.combo_parts = isCombo.value
    ? (payload.combo_component_ids || []).map((id: string) => ({ id, price: isSet(partPrice(id)) ? Number(partPrice(id)) : null }))
    : [];
  delete payload.combo_component_ids;
  delete payload.combo_part_prices;
  delete payload.combo_components;
  delete payload.eligible_staff_ids;
  if (!hasVariations.value) payload.variations = [];

  if (payload.color_code && !payload.color_code.startsWith("#")) {
    payload.color_code = `#${payload.color_code}`;
  }

  const url = editingService.value.id
    ? `/api/v1/services/${editingService.value.id}`
    : "/api/v1/services";

  const method = editingService.value.id ? "PUT" : "POST";

  try {
    // A refusal now shows as an error (it used to say "saved" regardless).
    await api.request(method, url, payload);
    notify.success(t('services.toast.saved'));
    dialogVisible.value = false;
    fetchServices();
  } catch (err) {
    notify.error(t('services.toast.saveFailed'));
  }
};

const confirmDelete = (service: any) => {
  confirm.require({
    message: t('services.confirmDelete', { name: service.name }),
    header: t('common.confirmDelete'),
    icon: "pi pi-exclamation-triangle",
    accept: () => deleteService(service),
    reject: () => {},
  });
};

const deleteService = async (service: any) => {
  try {
    const { archived } = await api.del(`/api/v1/services/${service.id}`);
    notify.success(archived
        ? t('services.toast.archived', { name: service.name })
        : t('services.toast.deleted', { name: service.name }));
    fetchServices();
  } catch (err) {
    notify.error(t('services.toast.deleteFailed'));
  }
};

const formatDurationLabel = (minutes: number) => formatDuration(minutes, t);

// The phone tab bar's + opens the new form here.
useNewFromLink(openNew);
</script>

<style scoped>
.drag-ghost {
  opacity: 0.4;
  background: var(--p-primary-50);
}
</style>

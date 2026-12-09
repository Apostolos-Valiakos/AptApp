<template>
  <div class="max-w-lg mx-auto space-y-6">
    <div class="bg-white rounded-2xl shadow-sm border border-gray-100 p-6" data-w="page-card">
      <div class="flex items-center gap-3 mb-4">
        <div class="w-10 h-10 rounded-xl bg-[var(--p-primary-50)] flex items-center justify-center" data-w="list-icon">
          <i class="pi pi-qrcode text-[var(--p-primary-600)]"></i>
        </div>
        <div data-w="list-titles">
          <h1 class="text-xl font-bold text-gray-900" data-w="list-title">{{ t('qrScanner.title') }}</h1>
          <p class="text-sm text-gray-500" data-w="list-desc">{{ t('qrScanner.subtitle') }}</p>
        </div>
      </div>

      <div v-if="!scanning && !result" class="text-center py-6">
        <Button :label="t('qrScanner.start')" icon="pi pi-camera" @click="startScanning" />
      </div>

      <div v-show="scanning" id="qr-reader" class="rounded-xl overflow-hidden"></div>

      <div v-if="scanning" class="text-center mt-4">
        <Button :label="t('qrScanner.stop')" text severity="secondary" @click="stopScanning" />
      </div>

      <div v-if="scanError" class="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
        {{ scanError }}
      </div>
    </div>

    <div v-if="result" class="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-4" data-w="page-card">
      <div class="flex items-center gap-3">
        <div class="w-14 h-14 rounded-full bg-[var(--p-primary-100)] text-[var(--p-primary-600)] flex items-center justify-center text-xl font-bold">
          {{ result.client.first_name?.[0] }}{{ result.client.last_name?.[0] }}
        </div>
        <div>
          <div class="text-lg font-bold text-gray-900">{{ result.client.full_name }}</div>
          <div class="text-sm text-gray-500">{{ result.client.phone || '—' }}</div>
        </div>
      </div>

      <div v-if="result.client.notes" class="border-l-4 border-l-amber-400 bg-amber-50 rounded-r-lg px-3 py-2" data-testid="qr-client-notes">
        <div class="text-[11px] font-bold text-amber-700 uppercase tracking-wide">{{ t("common.clientNotes") }}</div>
        <p class="text-sm text-gray-800 whitespace-pre-line break-words">{{ result.client.notes }}</p>
      </div>

      <div v-if="result.membership" class="p-3 bg-gray-50 rounded-lg flex justify-between items-center">
        <span class="text-sm text-gray-600">{{ t('qrScanner.membership') }}</span>
        <Tag :value="`${result.membership.tier_name} (${result.membership.status})`" severity="info" />
      </div>
      <div v-else class="text-xs text-gray-400">{{ t('qrScanner.noMembership') }}</div>

      <div
        v-if="result.contest"
        class="p-3 rounded-lg flex items-center gap-2"
        :class="result.contest.entry_added ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'"
      >
        <i class="pi" :class="result.contest.entry_added ? 'pi-check-circle' : 'pi-info-circle'"></i>
        <span class="text-sm">
          {{ result.contest.entry_added
            ? t('qrScanner.contestEntryAdded', { contest: result.contest.name })
            : t('qrScanner.contestAlreadyEntered', { contest: result.contest.name }) }}
        </span>
      </div>

      <div v-if="result.outstanding_balance !== null" class="p-3 bg-gray-50 rounded-lg flex justify-between items-center">
        <span class="text-sm text-gray-600">{{ t("qrScanner.balance") }}</span>
        <span
          class="font-bold"
          :class="result.outstanding_balance > 0 ? 'text-red-600' : 'text-emerald-600'"
        >
          {{ formatMoney(result.outstanding_balance) }}
        </span>
      </div>

      <div v-if="result.packages?.length">
        <h3 class="text-xs font-bold text-gray-400 uppercase tracking-wide mb-2">
          {{ t("qrScanner.packages") }}
        </h3>
        <div class="space-y-2">
          <div
            v-for="p in result.packages"
            :key="p.id"
            class="p-3 rounded-lg border border-gray-100"
            :class="p.state !== 'active' ? 'opacity-60' : ''"
          >
            <div class="flex justify-between items-center text-sm">
              <span class="font-semibold text-gray-800">{{ p.name }}</span>
              <span class="text-gray-600">
                {{ t("packages.card.left", { n: p.remaining, total: p.total_visits }) }}
              </span>
            </div>
            <div class="h-1.5 bg-gray-100 rounded-full overflow-hidden mt-1.5">
              <div
                class="h-full bg-[var(--p-primary-color)]"
                :style="{ width: `${p.total_visits ? (p.used / p.total_visits) * 100 : 0}%` }"
              ></div>
            </div>
          </div>
        </div>
      </div>

      <div v-if="result.upcoming_appointments?.length">
        <h3 class="text-xs font-bold text-gray-400 uppercase tracking-wide mb-2">
          {{ t("qrScanner.upcoming") }}
        </h3>
        <div class="space-y-1.5">
          <div
            v-for="a in result.upcoming_appointments"
            :key="a.id"
            class="text-sm flex justify-between items-center bg-gray-50 rounded-lg px-3 py-2"
          >
            <span class="text-gray-700 inline-flex items-center gap-1 min-w-0">
              {{ formatServices(a.services) }}
              <AppointmentNotesTip :appointment="a" />
            </span>
            <span class="flex flex-col items-end">
              <span class="text-gray-500 whitespace-nowrap">{{ formatDateTime(a.start_time) }}</span>
              <PaidAmount v-if="a.total !== undefined" :paid="a.paid" :total="a.total" class="text-xs" />
            </span>
          </div>
        </div>
      </div>

      <div v-if="result.recent_history?.length">
        <h3 class="text-xs font-bold text-gray-400 uppercase tracking-wide mb-2">
          {{ t("qrScanner.history") }}
        </h3>
        <div class="space-y-1.5">
          <div
            v-for="a in result.recent_history"
            :key="a.id"
            class="text-sm flex justify-between items-center px-3"
          >
            <span class="text-gray-600 inline-flex items-center gap-1 min-w-0">
              {{ formatServices(a.services) }}
              <AppointmentNotesTip :appointment="a" />
            </span>
            <span class="flex flex-col items-end">
              <span class="text-gray-400 whitespace-nowrap">{{ formatDate(a.start_time) }}</span>
              <PaidAmount v-if="a.total !== undefined" :paid="a.paid" :total="a.total" class="text-xs" />
            </span>
          </div>
        </div>
      </div>

      <div class="flex gap-2">
        <Button
          :label="t('qrScanner.openProfile')"
          icon="pi pi-user"
          text
          class="flex-1"
          @click="openProfile"
        />
        <Button :label="t('qrScanner.scanNext')" icon="pi pi-refresh" class="flex-1" @click="scanNext" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatDate as dateText } from "../utils/format";
import { api, ApiError } from "../api/http";
import { formatMoney } from "../utils/format";
import { ref, onUnmounted } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { Html5Qrcode } from "html5-qrcode";
import PaidAmount from "../components/PaidAmount.vue";
import AppointmentNotesTip from "../components/AppointmentNotesTip.vue";

const { t, locale } = useI18n();
const router = useRouter();

const scanning = ref(false);
const scanError = ref("");
const result = ref<any>(null);
let html5QrCode: Html5Qrcode | null = null;


const handleDecoded = async (decodedText: string) => {
  await stopScanning();
  try {
    result.value = await api.post("/api/v1/qr/scan", { token: decodedText });
  } catch (e) {
    scanError.value = e instanceof ApiError ? e.data?.error || t("qrScanner.notFound") : t("qrScanner.scanFailed");
  }
};

const startScanning = async () => {
  scanError.value = "";
  result.value = null;
  scanning.value = true;
  html5QrCode = new Html5Qrcode("qr-reader");
  try {
    await html5QrCode.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 250, height: 250 } },
      (decodedText: string) => handleDecoded(decodedText),
      () => {}, // per-frame scan failures — expected constantly, ignore
    );
  } catch (err) {
    scanning.value = false;
    scanError.value = t("qrScanner.cameraFailed");
  }
};

const stopScanning = async () => {
  if (html5QrCode) {
    try {
      await html5QrCode.stop();
      html5QrCode.clear();
    } catch {}
    html5QrCode = null;
  }
  scanning.value = false;
};

const scanNext = () => {
  result.value = null;
  scanError.value = "";
  startScanning();
};

const openProfile = () => {
  if (!result.value?.client?.id) return;
  router.push({ path: "/app/clients", query: { open: result.value.client.id } });
};

const formatDateTime = (d: string) => dateText(d, locale.value, "weekdayTime");
const formatDate = (d: string) => dateText(d, locale.value, "short");
const formatServices = (services: any[]) =>
  (services || []).map((s) => s.name).filter(Boolean).join(", ") || "—";

onUnmounted(() => {
  stopScanning();
});
</script>

<template>
  <!-- The new design's total under the services
       (docs/redesign/WEB_REDESIGN_PLAN.md step 4): the booking's total, what
       was paid and what's left, from the dialog's own totals. -->
  <div class="w-total-card" data-testid="booking-total-card">
    <div class="min-w-0">
      <div class="w-label">{{ t("booking.totalCard.title") }}</div>
      <div class="w-total-amount" data-testid="booking-total">{{ formatMoney(bookingMoney.total) }}</div>
    </div>
    <div class="text-right">
      <div class="w-label">{{ t("booking.totalCard.paid") }}</div>
      <div class="font-semibold w-ok" data-testid="booking-paid">{{ formatMoney(bookingMoney.paid) }}</div>
      <div class="w-label mt-2">{{ t("booking.totalCard.remaining") }}</div>
      <div class="font-semibold" :class="bookingMoney.remaining > 0 ? 'w-bad' : 'w-ok'" data-testid="booking-remaining">
        {{ formatMoney(bookingMoney.remaining) }}
      </div>
      <div v-if="bookingMoney.credit > 0" class="text-sm w-muted mt-1" data-testid="booking-credit">
        {{ t("bookingSidebar.coveredByCredit", { amount: formatMoney(bookingMoney.credit) }) }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatMoney } from "../../../utils/format";
import { useBookingDialog } from "./context";

const { t, bookingMoney } = useBookingDialog();
</script>

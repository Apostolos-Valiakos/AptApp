<template>
  <!-- The dark brand header every phone page starts with (design B): the
       PURE wordmark, buttons on the right, a small line over a serif title,
       and room under it (the calendar's week strip). The page's sheet
       overlaps its bottom edge. -->
  <header class="ph-head ph-header-bg" data-testid="phone-header">
    <svg class="ph-head-rings" viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width=".7" aria-hidden="true">
      <circle cx="100" cy="100" r="30" /><circle cx="100" cy="100" r="48" /><circle cx="100" cy="100" r="66" /><circle cx="100" cy="100" r="84" /><circle cx="100" cy="100" r="99" />
    </svg>
    <div class="ph-head-row">
      <span class="ph-head-word" role="img" aria-label="Pure"></span>
      <div class="flex items-center gap-2"><slot name="right" /></div>
    </div>
    <div class="ph-head-title">
      <slot name="eyebrow">
        <div v-if="eyebrow" class="ph-head-eyebrow" data-testid="phone-header-eyebrow">{{ eyebrow }}</div>
      </slot>
      <h1 class="ph-serif" data-testid="phone-header-title">{{ title }}</h1>
    </div>
    <slot />
  </header>
</template>

<script setup lang="ts">
defineProps<{ title: string; eyebrow?: string }>();
</script>

<style scoped>
.ph-head {
  position: relative;
  overflow: hidden;
  padding: calc(var(--ph-safe-top) + 10px) 0 38px;
}
.ph-head-rings {
  position: absolute;
  right: -80px;
  top: -70px;
  width: 260px;
  opacity: 0.14;
  color: var(--ph-cream);
  pointer-events: none;
}
.ph-head-row {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding: 0 16px 0 20px;
}
.ph-head-word {
  width: 64px;
  aspect-ratio: 600 / 209;
  background-color: var(--ph-cream);
  -webkit-mask: url("../../assets/brand/pure-word.png") center / contain no-repeat;
  mask: url("../../assets/brand/pure-word.png") center / contain no-repeat;
}
.ph-head-title {
  position: relative;
  padding: 10px 20px 0;
}
.ph-head-eyebrow {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(246, 241, 234, 0.6);
}
.ph-head-title h1 {
  margin: 4px 0 0;
  font-size: 29px;
  line-height: 1.1;
}
</style>

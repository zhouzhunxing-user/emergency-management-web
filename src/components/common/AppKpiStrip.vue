<script setup lang="ts">
withDefaults(
  defineProps<{
    items: Array<{
      label: string
      value: string | number
      tone?: 'default' | 'primary' | 'success' | 'warning' | 'danger'
      hint?: string
    }>
    columns?: number
    /** 单行 44px 紧凑胶囊带（label 12px + value 18px/700，轻分隔线），取代 78px 三行堆叠卡 */
    compact?: boolean
  }>(),
  {
    columns: 0,
    compact: false,
  },
)

/** 数值为 0 或占位符（—）时不再显示语义色，避免“0 个待办”仍然橙红一片 */
function isMuted(value: string | number) {
  if (typeof value === 'number') return value === 0
  const text = value.trim()
  if (!text || ['—', '-', '--', '/'].includes(text)) return true
  const numbers = text.match(/\d+(\.\d+)?/g) || []
  return numbers.length > 0 && numbers.every((item) => Number(item) === 0)
}
</script>

<template>
  <section
    class="app-kpi-strip"
    :class="{ 'is-compact': compact }"
    :style="columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined"
  >
    <div v-for="item in items" :key="item.label" class="app-kpi-strip__item">
      <span class="app-kpi-strip__label">{{ item.label }}</span>
      <strong
        class="app-kpi-strip__value"
        :class="[`is-${item.tone || 'default'}`, { 'is-muted': isMuted(item.value) }]"
      >
        {{ item.value }}
      </strong>
      <span v-if="item.hint && !compact" class="app-kpi-strip__hint">{{ item.hint }}</span>
    </div>
  </section>
</template>

<style scoped>
.app-kpi-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 1px;
  overflow: hidden;
  border: 1px solid var(--border-light);
  border-radius: var(--r-card);
  background: var(--border-divider);
  box-shadow: var(--shadow-card);
}

.app-kpi-strip__item {
  display: flex;
  min-height: 50px;
  flex-direction: column;
  justify-content: center;
  gap: 1px;
  padding: 7px 14px;
  background: var(--bg-card);
}

.app-kpi-strip__label {
  color: var(--text-secondary);
  font-size: 11.5px;
  line-height: 16px;
}

.app-kpi-strip__value {
  color: var(--text-primary);
  font-family: var(--num-font);
  font-size: 19px;
  font-weight: 700;
  line-height: 23px;
  font-variant-numeric: tabular-nums;
}

.app-kpi-strip__value.is-primary {
  color: var(--primary);
}

.app-kpi-strip__value.is-success {
  color: var(--success);
}

.app-kpi-strip__value.is-warning {
  color: var(--warning);
}

.app-kpi-strip__value.is-danger {
  color: var(--danger);
}

.app-kpi-strip__value.is-muted {
  color: var(--text-muted);
  font-weight: 600;
}

.app-kpi-strip__hint {
  color: var(--text-muted);
  font-size: 11.5px;
  line-height: 16px;
}

/* 紧凑模式：单行 38px 横向胶囊带，标签与数值同行、项间用轻分隔线 */
.app-kpi-strip.is-compact {
  display: flex;
  height: 38px;
  align-items: center;
  gap: 0;
  padding: 0 4px;
  overflow-x: auto;
  overflow-y: hidden;
  background: var(--panel);
}

.app-kpi-strip.is-compact .app-kpi-strip__item {
  display: inline-flex;
  min-height: 0;
  height: auto;
  flex: 0 0 auto;
  flex-direction: row;
  align-items: baseline;
  gap: 6px;
  padding: 0 14px;
  background: transparent;
}

.app-kpi-strip.is-compact .app-kpi-strip__item + .app-kpi-strip__item {
  border-left: 1px solid var(--line-2);
}

.app-kpi-strip.is-compact .app-kpi-strip__label {
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
}

.app-kpi-strip.is-compact .app-kpi-strip__value {
  font-size: 16px;
  font-weight: 700;
  line-height: 18px;
  white-space: nowrap;
}
</style>

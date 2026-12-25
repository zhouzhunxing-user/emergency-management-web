<script setup lang="ts">
import { computed } from 'vue'

/**
 * 全站统一骨架屏：按内容形态提供 KPI 条 / 卡片 / 列表 / 表格四种骨架。
 * 仅用于「首次加载且无数据」的首屏占位，避免刷新时闪烁；
 * 视觉全部走设计令牌，不硬编码颜色。
 */
const props = withDefaults(
  defineProps<{
    variant?: 'kpi' | 'card' | 'list' | 'table'
    /** 骨架块数量：KPI 项数 / 卡片内容行数 / 列表行数 / 表格行数 */
    rows?: number
  }>(),
  {
    variant: 'card',
    rows: 4,
  },
)

const count = computed(() => Math.max(1, props.rows))
</script>

<template>
  <div class="app-skeleton" :class="`is-${variant}`" aria-hidden="true">
    <el-skeleton animated>
      <!-- el-skeleton 在 loading=true 时渲染 #template 插槽，自定义骨架块必须放这里 -->
      <template #template>
        <!-- KPI 指标条：横向分格，对应 AppKpiStrip -->
        <div v-if="variant === 'kpi'" class="sk-kpi">
          <div v-for="n in count" :key="n" class="sk-kpi__item">
            <el-skeleton-item variant="text" class="sk-kpi__label" />
            <el-skeleton-item variant="rect" class="sk-kpi__value" />
          </div>
        </div>

        <!-- 卡片：单张面板，标题 + rows 行内容 -->
        <div v-else-if="variant === 'card'" class="sk-card">
          <div class="sk-card__head">
            <el-skeleton-item variant="text" class="sk-card__title" />
            <el-skeleton-item variant="text" class="sk-card__meta" />
          </div>
          <div class="sk-card__body">
            <el-skeleton-item
              v-for="n in count"
              :key="n"
              variant="rect"
              class="sk-card__line"
              :class="{ 'is-short': n === count }"
            />
          </div>
        </div>

        <!-- 列表：头像 / 图标 + 双行文字 + 右侧附加信息 -->
        <div v-else-if="variant === 'list'" class="sk-panel sk-list">
          <div v-for="n in count" :key="n" class="sk-list__row">
            <el-skeleton-item variant="circle" class="sk-list__avatar" />
            <div class="sk-list__main">
              <el-skeleton-item variant="text" class="sk-list__title" />
              <el-skeleton-item variant="text" class="sk-list__meta" />
            </div>
            <el-skeleton-item variant="text" class="sk-list__tail" />
          </div>
        </div>

        <!-- 表格：表头 + rows 行单元格 -->
        <div v-else class="sk-panel sk-table">
          <div class="sk-table__head">
            <el-skeleton-item v-for="col in 5" :key="col" variant="text" class="sk-table__cell" />
          </div>
          <div v-for="n in count" :key="n" class="sk-table__row">
            <el-skeleton-item v-for="col in 5" :key="col" variant="text" class="sk-table__cell" />
          </div>
        </div>
      </template>
    </el-skeleton>
  </div>
</template>

<style scoped>
.app-skeleton {
  width: 100%;
}

.app-skeleton :deep(.el-skeleton) {
  --el-skeleton-color: var(--line-2);
  --el-skeleton-to-color: var(--line-3);
  width: 100%;
}

.app-skeleton :deep(.el-skeleton__item) {
  border-radius: var(--r-sm);
}

/* ---------------- KPI 条 ---------------- */
.sk-kpi {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 1px;
  overflow: hidden;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--line-3);
  box-shadow: var(--shadow-card);
}

.sk-kpi__item {
  display: flex;
  min-height: 50px;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  padding: 8px 14px;
  background: var(--panel);
}

.sk-kpi__label {
  width: 52%;
  height: 11px;
}

.sk-kpi__value {
  width: 68%;
  height: 20px;
  border-radius: var(--r-sm);
}

/* ---------------- 卡片 ---------------- */
.sk-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 14px 16px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow-card);
}

.sk-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.sk-card__title {
  width: 32%;
  height: 13px;
}

.sk-card__meta {
  width: 18%;
  height: 10px;
}

.sk-card__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sk-card__line {
  width: 100%;
  height: 14px;
  border-radius: var(--r-sm);
}

.sk-card__line.is-short {
  width: 58%;
}

/* ---------------- 通用面板（列表 / 表格） ---------------- */
.sk-panel {
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow-card);
}

/* ---------------- 列表 ---------------- */
.sk-list {
  padding: 4px 16px;
}

.sk-list__row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line-3);
}

.sk-list__row:last-child {
  border-bottom: 0;
}

.sk-list__avatar {
  width: 30px;
  height: 30px;
  flex: none;
}

.sk-list__main {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 7px;
}

.sk-list__title {
  width: 42%;
  height: 12px;
}

.sk-list__meta {
  width: 64%;
  height: 10px;
}

.sk-list__tail {
  width: 46px;
  height: 11px;
  flex: none;
}

/* ---------------- 表格 ---------------- */
.sk-table {
  overflow: hidden;
}

.sk-table__head,
.sk-table__row {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) repeat(3, minmax(0, 1fr)) minmax(0, 0.7fr);
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
}

.sk-table__head {
  border-bottom: 1px solid var(--line-2);
  background: var(--thead);
}

.sk-table__row {
  border-bottom: 1px solid var(--line-3);
}

.sk-table__row:last-child {
  border-bottom: 0;
}

.sk-table__cell {
  width: 78%;
  height: 11px;
}
</style>

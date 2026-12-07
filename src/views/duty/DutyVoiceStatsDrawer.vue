<script setup lang="ts">
import AppPagination from '@/components/common/AppPagination.vue'
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import { getDutyVoiceStats } from '@/api/duty'
import { useAuthStore } from '@/stores/auth'
import type { DutyVoiceDrilldown, DutyVoiceGranularity, DutyVoiceStatsRow } from '@/types/duty'

const open = defineModel<boolean>({ required: true })
const props = defineProps<{ detailRange: [string, string] }>()
const emit = defineEmits<{ details: [detail: DutyVoiceDrilldown] }>()
const auth = useAuthStore()
const range = ref<[string, string]>(['', ''])
const granularity = ref<DutyVoiceGranularity>('DAY')
const byNumber = ref(false)
const number = ref('')
const rows = ref<DutyVoiceStatsRow[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const loading = ref(false)
const failed = ref(false)
let requestId = 0
type Filters = {
  range: [string, string]
  granularity: DutyVoiceGranularity
  byNumber: boolean
  number: string
}
const applied = ref<Filters>()

watch(open, (visible) => {
  if (!visible) {
    requestId++
    rows.value = []
    total.value = 0
    loading.value = false
    return
  }
  const [first, last] = props.detailRange
  range.value = first === last ? [`${last.slice(0, 7)}-01`, last] : [first, last]
  granularity.value = 'DAY'
  byNumber.value = false
  number.value = ''
  void search()
})

function search() {
  if (!range.value?.[0] || !range.value[1]) {
    ElMessage.warning('请选择统计日期范围')
    return
  }
  applied.value = {
    range: [...range.value],
    granularity: granularity.value,
    byNumber: byNumber.value,
    number: number.value.trim(),
  }
  page.value = 1
  return load()
}

async function load() {
  const query = applied.value
  if (!query) return
  const ticket = ++requestId
  const scope = auth.scopeVersion
  const current = () => open.value && ticket === requestId && scope === auth.scopeVersion
  failed.value = false
  loading.value = true
  rows.value = []
  try {
    const result = await getDutyVoiceStats({
      date: query.range[0],
      endDate: query.range[1],
      granularity: query.granularity,
      byNumber: query.byNumber,
      contactNumber: query.number,
      page: page.value,
      size: pageSize,
    })
    if (current()) {
      rows.value = result.records
      total.value = result.total
    }
  } catch {
    if (current()) {
      failed.value = true
      total.value = 0
    }
  } finally {
    if (current()) loading.value = false
  }
}

function showDetails(row: DutyVoiceStatsRow) {
  const query = applied.value
  if (!query) return
  const next = new Date(`${row.periodStart}T00:00:00Z`)
  if (query.granularity === 'DAY') next.setUTCDate(next.getUTCDate() + 1)
  else if (query.granularity === 'MONTH') next.setUTCMonth(next.getUTCMonth() + 1)
  else next.setUTCFullYear(next.getUTCFullYear() + 1)
  next.setUTCDate(next.getUTCDate() - 1)
  const lastDay = next.toISOString().slice(0, 10)
  emit('details', {
    range: [
      row.periodStart > query.range[0] ? row.periodStart : query.range[0],
      lastDay < query.range[1] ? lastDay : query.range[1],
    ],
    contactNumber: row.contactNumber || query.number || undefined,
    missingNumber: query.byNumber && !row.contactNumber,
  })
  open.value = false
}

function periodLabel(period: string) {
  return period.slice(
    0,
    applied.value?.granularity === 'YEAR' ? 4 : applied.value?.granularity === 'MONTH' ? 7 : 10,
  )
}
</script>

<template>
  <el-drawer v-model="open" title="语音统计" size="min(850px, 100vw)">
    <p class="voice-description">
      {{ auth.includeChildren ? '当前机构及下级' : '当前机构' }} ·
      北京时间。统计已入库的语音记录（含初始化和手工补录），不代表网关实测话务量。
    </p>
    <div class="voice-filters">
      <el-date-picker
        v-model="range"
        type="daterange"
        value-format="YYYY-MM-DD"
        range-separator="至"
        start-placeholder="统计开始"
        end-placeholder="统计结束"
        aria-label="统计日期范围"
        :clearable="false"
      />
      <el-select v-model="granularity" aria-label="统计粒度" style="width: 105px">
        <el-option label="按日" value="DAY" />
        <el-option label="按月" value="MONTH" />
        <el-option label="按年" value="YEAR" />
      </el-select>
      <el-input
        v-model="number"
        aria-label="精确来电号码"
        maxlength="50"
        clearable
        placeholder="精确来电号码"
        style="width: 165px"
        @keyup.enter="search"
      />
      <el-checkbox v-model="byNumber">按号码展开</el-checkbox>
      <el-button type="primary" :icon="Search" :loading="loading" @click="search"
        >查询统计</el-button
      >
    </div>
    <p class="voice-description">
      仅按年汇总最多查询 5 年；按日、月或展开号码最多查询 1 年。没有记录的时段不列出。
    </p>
    <el-table
      v-loading="loading"
      :data="rows"
      :empty-text="failed ? '查询失败，请检查范围后重试' : '所选范围无语音记录'"
      stripe
    >
      <el-table-column label="时段" min-width="100"
        ><template #default="{ row }">{{ periodLabel(row.periodStart) }}</template></el-table-column
      >
      <el-table-column
        v-if="applied?.byNumber"
        prop="contactNumber"
        label="来电号码"
        min-width="112"
        show-overflow-tooltip
      >
        <template #default="{ row }">{{ row.contactNumber || '未提供号码' }}</template>
      </el-table-column>
      <el-table-column prop="callCount" label="记录数" min-width="66" align="right" />
      <el-table-column prop="waitingCount" label="待登记" min-width="66" align="right" />
      <el-table-column prop="registeredCount" label="已登记" min-width="66" align="right" />
      <el-table-column prop="ignoredCount" label="已忽略" min-width="66" align="right" />
      <el-table-column prop="manualCount" label="手工补录" min-width="82" align="right" />
      <el-table-column prop="demoCount" label="初始化" min-width="66" align="right" />
      <el-table-column label="操作" width="90" align="right">
        <template #default="{ row }"
          ><el-button link type="primary" @click="showDetails(row)">查看明细</el-button></template
        >
      </el-table-column>
    </el-table>
    <div class="voice-footer">
      <span aria-live="polite">{{
        loading ? '查询中…' : failed ? '统计未更新' : `共 ${total} 个统计分组`
      }}</span>
      <AppPagination
        v-if="total > pageSize"
        v-model:page="page"
        :page-size="pageSize"
        :total="total"
        layout="prev, pager, next"
        @change="load"
      />
    </div>
  </el-drawer>
</template>

<style scoped>
.voice-description {
  margin: 0 0 12px;
  color: #566570;
  font-size: 13px;
  line-height: 1.6;
}
.voice-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.voice-filters :deep(.el-date-editor) {
  flex: 0 1 275px;
  max-width: 100%;
}
.voice-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
  color: #566570;
  font-size: 13px;
}
</style>

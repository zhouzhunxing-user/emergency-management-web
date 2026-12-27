<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Download, Plus, Refresh, Search, Share } from '@element-plus/icons-vue'
import {
  ackShareRecord,
  deleteShareRule,
  exportShareResources,
  generateShareText,
  getShareTargets,
  listMaterials,
  listShareRecords,
  listShareRules,
  pushShareResources,
  saveShareRule,
  saveShareTarget,
  type ShareTargetDirectory,
} from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppTableToolbar from '@/components/common/AppTableToolbar.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import ResourceShareRuleDialog from './ResourceShareRuleDialog.vue'
import type {
  ResourceMaterial,
  ResourceShareRecord,
  ResourceShareRule,
} from '@/types/resource'
import { downloadBlob, exportTextFile } from '@/utils/download'
import { groupShareTargets, resolveShareTargets } from '@/utils/share'

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()
const loading = ref(false)
const shareTab = ref<'export' | 'records' | 'rules'>('export')
const recordDirection = ref<'OUTBOUND' | 'INBOUND'>('OUTBOUND')
const recordKeyword = ref('')
const recordStatus = ref('')
const recordDetailVisible = ref(false)
const recordDetail = ref<ResourceShareRecord | null>(null)
const currentOrgId = computed(() => authStore.userInfo?.currentOrgId)

function openRecordDetail(row: ResourceShareRecord) {
  recordDetail.value = row
  recordDetailVisible.value = true
}

const readOnly = computed(() => authStore.readOnly)
const canShare = computed(
  () => !readOnly.value && authStore.hasPermission('resource:share:export'),
)
const canManageTarget = computed(
  () => !readOnly.value && authStore.hasPermission('resource:share:rule'),
)

const materials = ref<ResourceMaterial[]>([])
const shareSelection = ref<ResourceMaterial[]>([])
const shareKeyword = ref('')
// 仅展示启用物资：停用物资后端也会拒绝共享，避免勾选后报错
const activeMaterials = computed(() => materials.value.filter((item) => item.status === 1))
const shareMaterials = computed(() => {
  const key = shareKeyword.value.trim()
  if (!key) return activeMaterials.value
  return activeMaterials.value.filter(
    (item) =>
      item.materialName?.includes(key) ||
      item.categoryName?.includes(key) ||
      item.warehouseName?.includes(key) ||
      item.location?.includes(key) ||
      item.ownerName?.includes(key),
  )
})

/** 可共享数量：优先展示可调拨量（库存刨除本级自留），避免协作单位申请超量 */
function shareQty(row: ResourceMaterial) {
  return row.transferableQty ?? row.quantity
}

/** 存放位置：仓库名 · 货位，仅有其一则展示其一，均空展示 — */
function shareLocation(row: ResourceMaterial) {
  const warehouse = (row.warehouseName || '').trim()
  const location = (row.location || '').trim()
  const hasWarehouse = warehouse.length > 0 && warehouse !== '—'
  if (hasWarehouse && location) return `${warehouse} · ${location}`
  if (hasWarehouse) return warehouse
  return location || '—'
}

/** 接收单位：分组多选，平台内机构与外部协作单位分开呈现 */
const targetDirectory = ref<ShareTargetDirectory>({ internalOrgs: [], externalTargets: [] })
const selectedTargets = ref<string[]>([])
const shareChannel = ref('业务版移动端')
const shareFormat = ref('CSV')
const shareTextContent = ref('')
const shareDialog = ref(false)
const shareChannels = ['业务版移动端', 'QQ群', '微信群', '邻省推送']
const tableRef = ref<{ clearSelection: () => void }>()

/** 分组下拉数据：平台内单位与外部协作单位分开呈现 */
const targetGroups = computed(() => groupShareTargets(targetDirectory.value))
/* -------------------------------------------------- 维护常用外部协作单位 */
const targetDialog = ref(false)
const targetSaving = ref(false)
const targetForm = ref({ targetName: '', contactInfo: '', targetType: 'EXTERNAL_PARTNER' })

const records = ref<ResourceShareRecord[]>([])
const rules = ref<ResourceShareRule[]>([])

/* -------------------------------------------------- 共享规则弹窗（公共组件） */
const ruleDialog = ref(false)
const editingRule = ref<ResourceShareRule | null>(null)

function openRuleDialog(row?: ResourceShareRule) {
  editingRule.value = row ?? null
  ruleDialog.value = true
}

async function onRuleSaved() {
  await loadRules()
}

const canApplyInbound = computed(
  () =>
    !readOnly.value &&
    authStore.hasPermission('resource:material:list') &&
    authStore.hasPermission('resource:transfer:create'),
)

function canAckRecord(row: ResourceShareRecord) {
  return !readOnly.value && row.recordStatus === 'SENT' && row.targetOrgId === currentOrgId.value
}

async function confirmReceive(row: ResourceShareRecord) {
  try {
    await ackShareRecord(row.recordId)
    ElMessage.success('已确认接收')
    await loadRecords()
  } catch {
    /* request 层提示 */
  }
}

async function removeRule(row: ResourceShareRule) {
  const confirmed = await ElMessageBox.confirm(`确认删除规则「${row.ruleName}」？`, '删除规则', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteShareRule(row.ruleId)
    ElMessage.success('规则已删除')
    await loadRules()
  } catch {
    /* request 层提示 */
  }
}

/** 从共享摘要提取首项物资名称（摘要格式：物资名 数量单位、物资名 数量单位） */
function firstMaterialName(scope?: string | null) {
  const first = (scope || '').split('、')[0]?.trim() || ''
  const matched = first.match(/^(.+?)\s+[\d.,]+.*$/)
  return matched ? matched[1].trim() : first
}

function applyInbound(row: ResourceShareRecord) {
  void router.push({
    path: '/resource/materials',
    query: {
      tab: 'transfer',
      mode: 'cross_in',
      materialName: firstMaterialName(row.scope),
    },
  })
}

async function toggleRule(row: ResourceShareRule) {
  try {
    await saveShareRule({ ...row, enabled: row.enabled ? 0 : 1 })
    ElMessage.success(row.enabled ? '规则已停用' : '规则已启用')
    await loadRules()
  } catch {
    /* request 层提示 */
  }
}

const SHARE_STATUS: Record<string, string> = {
  SIMULATED: '已登记外发',
  SENT: '已送达',
  RECEIVED: '已接收',
  PENDING: '待发送',
  FAILED: '发送失败',
}
const SHARE_MODE: Record<string, string> = {
  MANUAL: '人工导出',
  AUTO: '自动推送',
  AGREEMENT: '协议推送',
  PUSH: '一键推送',
}
const SHARE_FORMAT: Record<string, string> = {
  TEXT: '文本',
  CSV: '表格',
  EXCEL: '表格',
  XLSX: '表格',
  API: '接口',
  JSON: '接口',
}

function shareStatusLabel(status: string) {
  return SHARE_STATUS[status] || status
}
function shareModeLabel(mode: string) {
  return SHARE_MODE[mode] || mode
}
function shareFormatLabel(format: string) {
  return SHARE_FORMAT[format] || format || '—'
}
function shareStatusType(status: string): 'success' | 'info' | 'warning' | 'danger' {
  if (status === 'RECEIVED' || status === 'SENT') return 'success'
  if (status === 'FAILED') return 'danger'
  if (status === 'SIMULATED') return 'info'
  return 'warning'
}

/** 路由直达：站内信 /resource/share?tab=records&direction=INBOUND 直接落位「我收到的」 */
function applyRouteQuery() {
  const queryTab = String(route.query.tab || '')
  if (['export', 'records', 'rules'].includes(queryTab)) {
    shareTab.value = queryTab as typeof shareTab.value
  }
  const queryDirection = String(route.query.direction || '').toUpperCase()
  if (queryDirection === 'INBOUND' || queryDirection === 'OUTBOUND') {
    recordDirection.value = queryDirection
  }
}

function onDirectionChange() {
  void loadRecords()
}

onMounted(() => {
  applyRouteQuery()
  void reload()
})

watch(
  () => route.query,
  () => {
    applyRouteQuery()
    void loadRecords()
  },
)

watch(
  () => authStore.scopeVersion,
  () => {
    materials.value = []
    records.value = []
    rules.value = []
    shareSelection.value = []
    selectedTargets.value = []
    targetDirectory.value = { internalOrgs: [], externalTargets: [] }
    ruleDialog.value = false
    targetDialog.value = false
    shareDialog.value = false
    tableRef.value?.clearSelection()
    void reload()
  },
)

async function reload() {
  loading.value = true
  try {
    await Promise.all([loadMaterials(), loadRecords(), loadRules(), loadTargets()])
  } finally {
    loading.value = false
  }
}

async function loadMaterials() {
  try {
    materials.value = await listMaterials({})
  } catch {
    materials.value = []
  }
}

async function loadRecords() {
  try {
    records.value = await listShareRecords(
      recordDirection.value,
      recordKeyword.value.trim() || undefined,
      recordStatus.value || undefined,
    )
  } catch {
    records.value = []
  }
}

async function loadRules() {
  try {
    rules.value = await listShareRules()
  } catch {
    rules.value = []
  }
}

async function loadTargets() {
  try {
    targetDirectory.value = await getShareTargets()
  } catch {
    targetDirectory.value = { internalOrgs: [], externalTargets: [] }
  }
}

function onShareSelection(rows: ResourceMaterial[]) {
  shareSelection.value = rows
}

/** 一键发起共享：走完推送/模拟闭环后切到共享记录查看结果 */
async function pushShare() {
  if (!shareSelection.value.length) {
    ElMessage.warning('请勾选要共享的资源')
    return
  }
  if (!selectedTargets.value.length) {
    ElMessage.warning('请选择接收单位')
    return
  }
  try {
    const result = await pushShareResources({
      materialIds: shareSelection.value.map((item) => item.materialId),
      targets: resolveShareTargets(selectedTargets.value, targetDirectory.value),
      channel: shareChannel.value,
      remark: '',
    })
    const parts = [`已送达 ${result.sent} 家`]
    if (result.simulated) parts.push(`已登记外发 ${result.simulated} 家`)
    if (result.failed) parts.push(`失败 ${result.failed} 家`)
    ElMessage.success(`共享已发起：${parts.join('，')}`)
    recordDirection.value = 'OUTBOUND'
    await loadRecords()
    shareTab.value = 'records'
  } catch {
    /* request 层提示 */
  }
}

/** 导出清单：下载 CSV/文本并留痕 */
async function exportShare() {
  if (!shareSelection.value.length) {
    ElMessage.warning('请勾选要共享的资源')
    return
  }
  const target = selectedTargets.value.join('、') || '群消息共享'
  try {
    const blob = await exportShareResources({
      materialIds: shareSelection.value.map((item) => item.materialId),
      target,
      channel: shareChannel.value,
      mode: 'MANUAL',
      format: shareFormat.value,
    })
    const ext = shareFormat.value === 'TEXT' ? 'txt' : 'csv'
    downloadBlob(blob, `应急资源共享-${target}.${ext}`)
    ElMessage.success('已导出共享清单并记录共享台账')
    recordDirection.value = 'OUTBOUND'
    await loadRecords()
    shareTab.value = 'records'
  } catch {
    /* request 层提示 */
  }
}

/** 生成群消息：复制到微信/QQ 群并留痕 */
async function buildShareText() {
  if (!shareSelection.value.length) {
    ElMessage.warning('请勾选要共享的资源')
    return
  }
  try {
    shareTextContent.value = await generateShareText({
      materialIds: shareSelection.value.map((item) => item.materialId),
      target: selectedTargets.value.join('、') || undefined,
      channel: shareChannel.value || undefined,
    })
    shareDialog.value = true
    await loadRecords()
  } catch {
    /* request 层提示 */
  }
}

async function copyShareText() {
  try {
    await globalThis.navigator.clipboard.writeText(shareTextContent.value)
    ElMessage.success('已复制，可粘贴到 QQ/微信群')
  } catch {
    ElMessage.warning('浏览器未允许复制，请手动选择文本复制')
  }
}

function saveShareTextFile() {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
  exportTextFile(shareTextContent.value, `应急资源共享-群消息-${today}.txt`)
}

/* ---------------------------------------------------------- 维护常用单位 */
function openTargetDialog() {
  targetForm.value = { targetName: '', contactInfo: '', targetType: 'EXTERNAL_PARTNER' }
  targetDialog.value = true
}

async function submitTarget() {
  if (!targetForm.value.targetName.trim()) {
    ElMessage.warning('请填写协作单位名称')
    return
  }
  targetSaving.value = true
  try {
    await saveShareTarget({
      targetName: targetForm.value.targetName.trim(),
      targetType: targetForm.value.targetType,
      contactInfo: targetForm.value.contactInfo.trim() || undefined,
    })
    ElMessage.success('已加入常用协作单位')
    targetDialog.value = false
    await loadTargets()
  } catch {
    /* request 层提示 */
  } finally {
    targetSaving.value = false
  }
}
</script>

<template>
  <section class="resource-page app-page--fixed">
    <AppPageHeader title="资源共享">
      <template #tabs>
        <el-radio-group v-model="shareTab" aria-label="资源共享视图">
          <el-radio-button value="export">选择共享</el-radio-button>
          <el-radio-button value="records">共享记录</el-radio-button>
          <el-radio-button value="rules">共享规则</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button
          v-if="shareTab === 'export' && canShare"
          type="primary"
          :icon="Share"
          @click="pushShare"
          >一键发起共享</el-button
        >
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <AppWorkspaceCard :padded="false">
      <div v-show="shareTab === 'export'" class="tab-pane export-pane">
        <section class="share-config">
          <div class="share-config__head">
            <span class="share-config__title">共享设置</span>
            <span class="picked-chip" :class="{ 'is-active': selectedTargets.length > 0 }">
              {{ selectedTargets.length ? `已选 ${selectedTargets.length} 个接收单位` : '未选择接收单位' }}
            </span>
          </div>
          <div class="share-config__body">
            <div class="field field--target">
              <label>接收单位</label>
              <el-select
                v-model="selectedTargets"
                multiple
                filterable
                allow-create
                default-first-option
                collapse-tags
                collapse-tags-tooltip
                placeholder="选择或输入接收单位"
              >
                <el-option-group
                  v-for="group in targetGroups"
                  :key="group.key"
                  :label="group.label"
                >
                  <el-option
                    v-for="name in group.names"
                    :key="`${group.key}-${name}`"
                    :label="name"
                    :value="name"
                  />
                </el-option-group>
              </el-select>
              <el-button v-if="canManageTarget" :icon="Plus" @click="openTargetDialog">
                维护常用单位
              </el-button>
            </div>
            <div class="field">
              <label>共享渠道</label>
              <el-select v-model="shareChannel">
                <el-option v-for="item in shareChannels" :key="item" :label="item" :value="item" />
              </el-select>
            </div>
            <div class="field field--format">
              <label>导出格式</label>
              <el-select v-model="shareFormat">
                <el-option label="CSV" value="CSV" />
                <el-option label="文本" value="TEXT" />
              </el-select>
            </div>
          </div>
        </section>

        <div class="share-list-head">
          <div class="share-list-title">
            <b>可共享物资</b>
            <span class="count-chip">共 {{ shareMaterials.length }} 项</span>
          </div>
          <div class="share-list-actions">
            <el-input
              v-model="shareKeyword"
              placeholder="按物资名称、分类、位置、负责人筛选"
              clearable
              :prefix-icon="Search"
              style="width: 260px"
            />
            <span class="picked-chip" :class="{ 'is-active': shareSelection.length > 0 }">
              已选 {{ shareSelection.length }} 项
            </span>
            <el-button v-if="canShare" :icon="Share" @click="buildShareText">生成群消息</el-button>
            <el-button v-if="canShare" :icon="Download" @click="exportShare">导出清单</el-button>
            <el-button
              :icon="Refresh"
              circle
              title="刷新"
              aria-label="刷新"
              :loading="loading"
              @click="reload"
            />
          </div>
        </div>
        <el-table
          ref="tableRef"
          :data="shareMaterials"
          size="small"
          row-key="materialId"
          @selection-change="onShareSelection"
        >
          <el-table-column type="selection" width="46" :reserve-selection="true" />
          <el-table-column prop="materialName" label="物资" min-width="180" />
          <el-table-column prop="categoryName" label="分类" width="110" />
          <el-table-column label="可供共享" width="160">
            <template #default="{ row }">
              <div>{{ shareQty(row) }} {{ row.unit }}</div>
              <div v-if="row.selfReserveQty && row.selfReserveQty > 0" class="muted">
                总库存 {{ row.quantity }} · 自留 {{ row.selfReserveQty }}
              </div>
            </template>
          </el-table-column>
          <el-table-column label="存放位置" min-width="180" show-overflow-tooltip>
            <template #default="{ row }">{{ shareLocation(row) }}</template>
          </el-table-column>
          <el-table-column prop="ownerName" label="负责人" width="90" />
          <template #empty>
            <AppEmptyState compact description="暂无物资" />
          </template>
        </el-table>
      </div>

      <div v-show="shareTab === 'records'" class="tab-pane pane-flex">
        <AppTableToolbar :loading="loading" @refresh="reload">
          <template #left>
            <el-radio-group
              v-model="recordDirection"
              size="small"
              aria-label="共享记录视角"
              @change="onDirectionChange"
            >
              <el-radio-button value="OUTBOUND">我发出的</el-radio-button>
              <el-radio-button value="INBOUND">我收到的</el-radio-button>
            </el-radio-group>
            <span class="muted">共 {{ records.length }} 条共享记录</span>
            <el-input
              v-model="recordKeyword"
              clearable
              size="small"
              placeholder="搜索接收方/来源/内容"
              style="width: 190px"
              @keyup.enter="loadRecords"
            />
            <el-select
              v-model="recordStatus"
              clearable
              size="small"
              placeholder="状态"
              style="width: 110px"
              @change="loadRecords"
            >
              <el-option label="已发送" value="SENT" />
              <el-option label="已确认接收" value="ACKED" />
              <el-option label="发送失败" value="FAILED" />
            </el-select>
            <el-button size="small" :icon="Search" @click="loadRecords">查询</el-button>
          </template>
        </AppTableToolbar>
        <div class="pane-table">
          <el-table :data="records" size="small" row-key="recordId" height="100%">
            <el-table-column
              v-if="recordDirection === 'INBOUND'"
              prop="orgName"
              label="发起机构"
              min-width="130"
            >
              <template #default="{ row }">{{ row.orgName || '—' }}</template>
            </el-table-column>
            <el-table-column v-else prop="target" label="接收方" min-width="130" />
            <el-table-column prop="channel" label="渠道" width="90" />
            <el-table-column label="方式" width="80">
              <template #default="{ row }">{{ shareModeLabel(row.shareMode) }}</template>
            </el-table-column>
            <el-table-column prop="scope" label="共享内容" min-width="130" show-overflow-tooltip />
            <el-table-column label="格式" width="60" align="center">
              <template #default="{ row }">{{ shareFormatLabel(row.format) }}</template>
            </el-table-column>
            <el-table-column prop="operator" label="操作人" width="75" />
            <el-table-column label="状态" width="95" align="center">
              <template #default="{ row }">
                <AppStatusTag
                  :status="row.recordStatus"
                  :label="shareStatusLabel(row.recordStatus)"
                  :type="shareStatusType(row.recordStatus)"
                />
              </template>
            </el-table-column>
            <el-table-column label="确认时间" width="120">
              <template #default="{ row }">{{ formatDateTime(row.ackTime) }}</template>
            </el-table-column>
            <el-table-column label="时间" width="120">
              <template #default="{ row }">{{ formatDateTime(row.shareTime) }}</template>
            </el-table-column>
            <el-table-column
              v-if="recordDirection === 'INBOUND'"
              label="操作"
              width="200"
              fixed="right"
              align="center"
            >
              <template #default="{ row }">
                <el-button link type="primary" @click="openRecordDetail(row)">查看明细</el-button>
                <el-button
                  v-if="canAckRecord(row)"
                  link
                  type="success"
                  @click="confirmReceive(row)"
                  >确认接收</el-button
                >
                <el-button v-if="canApplyInbound" link type="primary" @click="applyInbound(row)"
                  >申请调入</el-button
                >
              </template>
            </el-table-column>
            <template #empty>
              <AppEmptyState compact description="暂无共享记录" />
            </template>
          </el-table>
        </div>
      </div>

      <div v-show="shareTab === 'rules'" class="tab-pane pane-flex">
        <AppTableToolbar :loading="loading" @refresh="reload">
          <template #left>
            <span class="muted"
              >自动/协议共享命中规则后按规则推送外部协作单位；具备规则权限的管理员可直接在此维护。</span
            >
          </template>
          <template #right>
            <el-button v-if="canManageTarget" type="primary" :icon="Plus" @click="openRuleDialog()"
              >新增规则</el-button
            >
          </template>
        </AppTableToolbar>
        <div class="pane-table">
          <el-table :data="rules" size="small" row-key="ruleId" height="100%">
            <el-table-column prop="ruleName" label="规则" min-width="180" />
            <el-table-column prop="target" label="共享对象" min-width="160" />
            <el-table-column prop="categories" label="分类" width="130" />
            <el-table-column label="方式" width="90">
              <template #default="{ row }">{{ shareModeLabel(row.shareMode) }}</template>
            </el-table-column>
            <el-table-column label="启用" width="70" align="center">
              <template #default="{ row }">
                <AppStatusTag :status="row.enabled ? '已启用' : '已停用'" />
              </template>
            </el-table-column>
            <el-table-column prop="note" label="说明" min-width="160" show-overflow-tooltip />
            <el-table-column v-if="canManageTarget" label="操作" width="180" fixed="right" align="center">
              <template #default="{ row }">
                <el-button link type="primary" @click="openRuleDialog(row)">编辑</el-button>
                <el-button link :type="row.enabled ? 'warning' : 'success'" @click="toggleRule(row)">{{
                  row.enabled ? '停用' : '启用'
                }}</el-button>
                <el-button link type="danger" @click="removeRule(row)">删除</el-button>
              </template>
            </el-table-column>
            <template #empty>
              <AppEmptyState compact description="暂无共享规则" />
            </template>
          </el-table>
        </div>
      </div>
    </AppWorkspaceCard>

    <ResourceShareRuleDialog v-model="ruleDialog" :rule="editingRule" @saved="onRuleSaved" />

    <el-drawer v-model="recordDetailVisible" title="共享记录明细" size="var(--drawer-sm)">
      <el-descriptions v-if="recordDetail" :column="1" border size="small">
        <el-descriptions-item label="来源机构">
          {{ recordDetail.orgName || recordDetail.target || '—' }}
        </el-descriptions-item>
        <el-descriptions-item label="接收方">{{ recordDetail.target || '—' }}</el-descriptions-item>
        <el-descriptions-item label="共享渠道">{{ recordDetail.channel || '—' }}</el-descriptions-item>
        <el-descriptions-item label="共享方式">{{ shareModeLabel(recordDetail.shareMode || '') }}</el-descriptions-item>
        <el-descriptions-item label="状态">{{ shareStatusLabel(recordDetail.recordStatus || '') }}</el-descriptions-item>
        <el-descriptions-item label="操作人">{{ recordDetail.operator || '—' }}</el-descriptions-item>
        <el-descriptions-item label="共享时间">{{ formatDateTime(recordDetail.shareTime) }}</el-descriptions-item>
        <el-descriptions-item label="确认时间">{{ formatDateTime(recordDetail.ackTime) }}</el-descriptions-item>
        <el-descriptions-item label="共享内容">
          <div style="white-space: pre-wrap">{{ recordDetail.scope || '—' }}</div>
        </el-descriptions-item>
      </el-descriptions>
    </el-drawer>

    <el-dialog v-model="shareDialog" title="群消息文本" width="560px">
      <el-input v-model="shareTextContent" type="textarea" :rows="10" readonly />
      <template #footer>
        <el-button @click="shareDialog = false">关闭</el-button>
        <el-button @click="saveShareTextFile">保存为文件</el-button>
        <el-button type="primary" @click="copyShareText">复制文本</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="targetDialog" title="维护常用协作单位" width="480px" destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="单位名称" required>
          <el-input v-model="targetForm.targetName" maxlength="120" show-word-limit />
        </el-form-item>
        <el-form-item label="单位类型">
          <el-radio-group v-model="targetForm.targetType">
            <el-radio-button value="NEIGHBOR_PROVINCE">邻省交通厅</el-radio-button>
            <el-radio-button value="EXTERNAL_PARTNER">外部联动单位</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="联系方式（选填）">
          <el-input v-model="targetForm.contactInfo" maxlength="120" placeholder="值班电话 / 联络人" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="targetDialog = false">取消</el-button>
        <el-button type="primary" :loading="targetSaving" @click="submitTarget">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.resource-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.tab-pane {
  min-height: 0;
  flex: 1;
  overflow: auto;
  padding: 14px 16px;
}

.export-pane {
  display: flex;
  flex-direction: column;
}

/* 单表页签：Flex 锁高 + el-table height=100%，实现真表头吸顶 */
.tab-pane.pane-flex {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.tab-pane.pane-flex > .app-table-toolbar {
  flex: 0 0 auto;
}

.pane-table {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}

/* 共享设置面板：紧凑单行配置 + 柔和提示条 */
.share-config {
  padding: 12px 14px 11px;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background:
    radial-gradient(60% 120% at 0% 0%, rgb(var(--primary-rgb) / 5%) 0%, transparent 62%),
    var(--surface-subtle);
}

.share-config__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}

.share-config__title {
  position: relative;
  flex: none;
  padding-left: 9px;
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
}

.share-config__title::before {
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: 0;
  width: 3px;
  border-radius: 2px;
  background: linear-gradient(180deg, var(--brand), #7db9ff);
  content: '';
}

.share-config__body {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
}

.field {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}

.field--target {
  min-width: 280px;
  max-width: 400px;
  flex: 0 1 400px;
}

.field > label {
  flex: none;
  color: var(--ink-3);
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
}

.field > .el-select {
  min-width: 0;
  flex: 1;
}

.field > .el-button {
  flex: none;
}

.field:not(.field--target) > .el-select {
  width: 150px;
  flex: none;
}

.field--format > .el-select {
  width: 108px;
  flex: none;
}

/* 列表头：标题 + 数量 + 筛选 */
.share-list-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 14px 0 10px;
}

.share-list-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.share-list-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.share-list-title b {
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
}

.count-chip,
.picked-chip {
  display: inline-flex;
  height: 22px;
  align-items: center;
  padding: 0 9px;
  border: 1px solid var(--line-2);
  border-radius: 999px;
  background: #fff;
  color: var(--ink-4);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.picked-chip.is-active {
  border-color: var(--primary-line);
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}

.muted {
  color: var(--ink-4);
  font-size: 12px;
}

@media (max-width: 1180px) {
  .field--target {
    max-width: none;
    flex-basis: 100%;
  }
}
</style>

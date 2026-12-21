<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Download, Plus, Refresh, Search, Share } from '@element-plus/icons-vue'
import {
  exportShareResources,
  generateShareText,
  getShareTargets,
  listCategories,
  listMaterials,
  listShareRecords,
  listShareRules,
  pushShareResources,
  saveShareRule,
  saveShareTarget,
  type ShareTargetDirectory,
} from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import type {
  ResourceCategory,
  ResourceMaterial,
  ResourceShareRecord,
  ResourceShareRule,
} from '@/types/resource'
import { downloadBlob, exportTextFile } from '@/utils/download'
import { groupShareTargets, resolveShareTargets } from '@/utils/share'
import { joinMultiValue, splitMultiValue } from '@/utils/multiValue'

const authStore = useAuthStore()
const router = useRouter()
const loading = ref(false)
const shareTab = ref<'export' | 'records' | 'rules'>('export')

const readOnly = computed(() => authStore.readOnly)
const canShare = computed(
  () => !readOnly.value && authStore.hasPermission('resource:share:export'),
)
const canManageTarget = computed(
  () => !readOnly.value && authStore.hasPermission('resource:share:rule'),
)

const materials = ref<ResourceMaterial[]>([])
const categoryOptions = ref<ResourceCategory[]>([])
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
      item.location?.includes(key) ||
      item.ownerName?.includes(key),
  )
})

/** 接收单位：分组多选，平台内机构与外部协作单位分开呈现 */
const targetDirectory = ref<ShareTargetDirectory>({ internalOrgs: [], externalTargets: [] })
const selectedTargets = ref<string[]>([])
const shareChannel = ref('业务版移动端')
const shareFormat = ref('CSV')
const shareTextContent = ref('')
const shareDialog = ref(false)
const shareChannels = ['业务版移动端', 'QQ群', '微信群', '邻省推送']
const tableRef = ref<{ clearSelection: () => void }>()
const canConfig = computed(() => authStore.hasPermission('emg:config:view'))

/** 分组下拉数据：平台内单位与外部协作单位分开呈现 */
const targetGroups = computed(() => groupShareTargets(targetDirectory.value))
/* -------------------------------------------------- 维护常用外部协作单位 */
const targetDialog = ref(false)
const targetSaving = ref(false)
const targetForm = ref({ targetName: '', contactInfo: '', targetType: 'EXTERNAL_PARTNER' })

const records = ref<ResourceShareRecord[]>([])
const rules = ref<ResourceShareRule[]>([])

/* -------------------------------------------------- 共享规则就地维护 */
const ruleDialog = ref(false)
const ruleSaving = ref(false)
const ruleForm = ref<Partial<ResourceShareRule>>({})

const ruleTargetValues = computed({
  get: () => splitMultiValue(ruleForm.value.target),
  set: (val: string[]) => {
    ruleForm.value.target = joinMultiValue(val, '、')
  },
})
const ruleCategoryValues = computed({
  get: () => splitMultiValue(ruleForm.value.categories),
  set: (val: string[]) => {
    ruleForm.value.categories = joinMultiValue(val, ',')
  },
})

function openRule(row?: ResourceShareRule) {
  ruleForm.value = {
    ruleId: row?.ruleId,
    ruleName: row?.ruleName || '',
    target: row?.target || '',
    categories: row?.categories || '',
    shareMode: row?.shareMode || 'AUTO',
    enabled: row?.enabled ?? 1,
    note: row?.note || '',
  }
  ruleDialog.value = true
}

async function submitRule() {
  if (!ruleForm.value.ruleName?.trim()) {
    ElMessage.warning('请填写规则名称')
    return
  }
  ruleSaving.value = true
  try {
    await saveShareRule({ ...ruleForm.value, ruleName: ruleForm.value.ruleName.trim() })
    ElMessage.success(ruleForm.value.ruleId ? '共享规则已更新' : '共享规则已新增')
    ruleDialog.value = false
    await loadRules()
  } catch {
    /* request 层提示 */
  } finally {
    ruleSaving.value = false
  }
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
  SIMULATED: '已推送（模拟）',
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

onMounted(() => {
  void reload()
})

watch(
  () => authStore.scopeVersion,
  () => {
    materials.value = []
    records.value = []
    rules.value = []
    shareSelection.value = []
    selectedTargets.value = []
    targetDirectory.value = { internalOrgs: [], externalTargets: [] }
    categoryOptions.value = []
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
    await Promise.all([loadMaterials(), loadRecords(), loadRules(), loadTargets(), loadCategories()])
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
    records.value = await listShareRecords()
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

async function loadCategories() {
  try {
    categoryOptions.value = await listCategories()
  } catch {
    categoryOptions.value = []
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
    if (result.simulated) parts.push(`模拟推送 ${result.simulated} 家`)
    if (result.failed) parts.push(`失败 ${result.failed} 家`)
    ElMessage.success(`共享已发起：${parts.join('，')}`)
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
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="reload" />
        <template v-if="shareTab === 'export'">
          <el-button v-if="canShare" :icon="Share" @click="buildShareText">生成群消息</el-button>
          <el-button v-if="canShare" :icon="Download" @click="exportShare">导出清单</el-button>
          <el-button v-if="canShare" type="primary" :icon="Share" @click="pushShare"
            >一键发起共享</el-button
          >
        </template>
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <div class="page-card">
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
          <div class="share-list-tools">
            <el-input
              v-model="shareKeyword"
              placeholder="按物资名称、分类、位置、负责人筛选"
              clearable
              :prefix-icon="Search"
            />
            <span class="picked-chip" :class="{ 'is-active': shareSelection.length > 0 }">
              已选 {{ shareSelection.length }} 项
            </span>
          </div>
        </div>
        <el-table
          ref="tableRef"
          :data="shareMaterials"
          size="small"
          row-key="materialId"
          empty-text="暂无物资"
          @selection-change="onShareSelection"
        >
          <el-table-column type="selection" width="46" :reserve-selection="true" />
          <el-table-column prop="materialName" label="物资" min-width="180" />
          <el-table-column prop="categoryName" label="分类" width="110" />
          <el-table-column label="可供共享" width="120">
            <template #default="{ row }">{{ row.quantity }} {{ row.unit }}</template>
          </el-table-column>
          <el-table-column prop="location" label="存放位置" min-width="180" show-overflow-tooltip />
          <el-table-column prop="ownerName" label="负责人" width="90" />
        </el-table>
      </div>

      <div v-show="shareTab === 'records'" class="tab-pane pane-flex">
        <div class="toolbar">
          <span class="muted">共 {{ records.length }} 条共享记录</span>
        </div>
        <div class="pane-table">
          <el-table
            :data="records"
            size="small"
            row-key="recordId"
            empty-text="暂无共享记录"
            height="100%"
          >
            <el-table-column prop="target" label="接收方" min-width="170" />
            <el-table-column prop="channel" label="渠道" width="130" />
            <el-table-column label="方式" width="100">
              <template #default="{ row }">{{ shareModeLabel(row.shareMode) }}</template>
            </el-table-column>
            <el-table-column prop="scope" label="共享内容" min-width="240" show-overflow-tooltip />
            <el-table-column label="格式" width="80" align="center">
              <template #default="{ row }">{{ shareFormatLabel(row.format) }}</template>
            </el-table-column>
            <el-table-column prop="operator" label="操作人" width="90" />
            <el-table-column label="状态" width="120" align="center">
              <template #default="{ row }">
                <el-tag :type="shareStatusType(row.recordStatus)" size="small" effect="light">
                  {{ shareStatusLabel(row.recordStatus) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="时间" width="160">
              <template #default="{ row }">{{ formatDateTime(row.shareTime) }}</template>
            </el-table-column>
          </el-table>
        </div>
      </div>

      <div v-show="shareTab === 'rules'" class="tab-pane pane-flex">
        <div class="toolbar">
          <span class="muted"
            >自动/协议共享命中规则后按规则推送外部协作单位；具备规则权限的管理员可直接在此维护。</span
          >
          <div class="toolbar-right">
            <el-button v-if="canManageTarget" type="primary" :icon="Plus" @click="openRule()"
              >新增规则</el-button
            >
            <el-button v-if="canConfig" @click="router.push('/config?tab=resource')"
              >去业务配置维护</el-button
            >
          </div>
        </div>
        <div class="pane-table">
          <el-table
            :data="rules"
            size="small"
            row-key="ruleId"
            empty-text="暂无共享规则"
            height="100%"
          >
            <el-table-column prop="ruleName" label="规则" min-width="200" />
            <el-table-column prop="target" label="共享对象" min-width="180" />
            <el-table-column prop="categories" label="分类" width="160" />
            <el-table-column label="方式" width="100">
              <template #default="{ row }">{{ shareModeLabel(row.shareMode) }}</template>
            </el-table-column>
            <el-table-column label="启用" width="70" align="center">
              <template #default="{ row }">
                <el-tag size="small" effect="light" :type="row.enabled ? 'success' : 'info'">{{
                  row.enabled ? '已启用' : '已停用'
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="note" label="说明" min-width="200" show-overflow-tooltip />
            <el-table-column v-if="canManageTarget" label="操作" width="150" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" @click="openRule(row)">编辑</el-button>
                <el-button link :type="row.enabled ? 'warning' : 'success'" @click="toggleRule(row)">{{
                  row.enabled ? '停用' : '启用'
                }}</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>
    </div>

    <el-dialog
      v-model="ruleDialog"
      :title="ruleForm.ruleId ? '编辑共享规则' : '新增共享规则'"
      width="520px"
      align-center
      :close-on-click-modal="false"
    >
      <el-form label-position="top">
        <el-form-item label="规则名称" required>
          <el-input v-model="ruleForm.ruleName" maxlength="80" />
        </el-form-item>
        <el-form-item label="共享对象">
          <el-select
            v-model="ruleTargetValues"
            multiple
            filterable
            clearable
            allow-create
            default-first-option
            collapse-tags
            collapse-tags-tooltip
            placeholder="请选择平台内单位 / 外部协作单位，可临时补充"
            style="width: 100%"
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
        </el-form-item>
        <el-form-item label="物资分类">
          <el-select
            v-model="ruleCategoryValues"
            multiple
            filterable
            clearable
            collapse-tags
            collapse-tags-tooltip
            placeholder="请选择物资分类"
            style="width: 100%"
          >
            <el-option
              v-for="item in categoryOptions"
              :key="item.categoryId"
              :label="item.categoryName"
              :value="item.categoryName"
            />
          </el-select>
        </el-form-item>
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="共享方式">
              <el-select v-model="ruleForm.shareMode" style="width: 100%">
                <el-option label="人工导出" value="MANUAL" />
                <el-option label="自动推送" value="AUTO" />
                <el-option label="协议推送" value="AGREEMENT" />
                <el-option label="一键推送" value="PUSH" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="启用状态">
              <el-switch
                v-model="ruleForm.enabled"
                :active-value="1"
                :inactive-value="0"
                active-text="启用"
                inactive-text="停用"
              />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="说明">
          <el-input v-model="ruleForm.note" type="textarea" :rows="2" maxlength="200" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="ruleDialog = false">取消</el-button>
        <el-button type="primary" :loading="ruleSaving" @click="submitRule">保存</el-button>
      </template>
    </el-dialog>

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

.page-card {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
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

.tab-pane.pane-flex > .toolbar {
  flex: 0 0 auto;
  margin-bottom: 10px;
}

.pane-table {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}

.toolbar,
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.toolbar {
  margin-bottom: 12px;
}

.toolbar-right {
  margin-left: auto;
}

/* 共享设置面板：紧凑单行配置 + 柔和提示条 */
.share-config {
  padding: 12px 14px 11px;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background:
    radial-gradient(60% 120% at 0% 0%, rgb(22 119 255 / 5%) 0%, transparent 62%),
    #fafbfd;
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

/* 列表头：标题 + 数量 + 搜索 + 已选统计 */
.share-list-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 14px 0 10px;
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

.share-list-tools {
  display: flex;
  align-items: center;
  gap: 10px;
}

.share-list-tools .el-input {
  width: 300px;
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

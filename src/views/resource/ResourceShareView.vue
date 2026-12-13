<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Download, Refresh, Search } from '@element-plus/icons-vue'
import {
  exportShareResources,
  generateShareText,
  listMaterials,
  listShareRecords,
  listShareRules,
} from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import type { ResourceMaterial, ResourceShareRecord, ResourceShareRule } from '@/types/resource'

const authStore = useAuthStore()
const router = useRouter()
const loading = ref(false)
const shareTab = ref<'export' | 'records' | 'rules'>('export')

const readOnly = computed(() => authStore.readOnly)
const canShare = computed(
  () => !readOnly.value && authStore.hasPermission('resource:share:export'),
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
      item.location?.includes(key) ||
      item.ownerName?.includes(key),
  )
})
const shareTarget = ref('')
const shareChannel = ref('业务版移动端')
const shareFormat = ref('CSV')
const shareTextContent = ref('')
const shareDialog = ref(false)
const shareChannels = ['业务版移动端', 'QQ群', '微信群', '邻省推送']
const tableRef = ref<{ clearSelection: () => void }>()
const canConfig = computed(() => authStore.hasPermission('emg:config:view'))
const channelHint = computed(() => {
  if (shareChannel.value === '邻省推送') {
    return '邻省推送为协议通道：当前先导出清单并生成待推送任务，实际送达以对接情况为准。'
  }
  if (shareChannel.value === '微信群' || shareChannel.value === 'QQ群') {
    return '群消息渠道：生成文本后请复制到对应群，系统仅记录共享台账。'
  }
  return '业务版移动端渠道：导出文件后可在移动端下发，系统记录共享台账。'
})
const records = ref<ResourceShareRecord[]>([])
const rules = ref<ResourceShareRule[]>([])

const SHARE_STATUS: Record<string, string> = {
  SENT: '已推送',
  PENDING: '待确认',
  RECEIVED: '已接收',
  FAILED: '推送失败',
}
const SHARE_MODE: Record<string, string> = {
  MANUAL: '人工导出',
  AUTO: '自动推送',
  AGREEMENT: '协议推送',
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
    tableRef.value?.clearSelection()
    void reload()
  },
)

async function reload() {
  loading.value = true
  try {
    await Promise.all([loadMaterials(), loadRecords(), loadRules()])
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

function onShareSelection(rows: ResourceMaterial[]) {
  shareSelection.value = rows
}

async function exportShare() {
  if (!shareSelection.value.length) {
    ElMessage.warning('请勾选要共享的资源')
    return
  }
  if (!shareTarget.value.trim()) {
    ElMessage.warning('请填写接收方')
    return
  }
  try {
    const blob = await exportShareResources({
      materialIds: shareSelection.value.map((item) => item.materialId),
      target: shareTarget.value.trim(),
      channel: shareChannel.value,
      mode: shareChannel.value === '邻省推送' ? 'AGREEMENT' : 'MANUAL',
      format: shareFormat.value,
    })
    const ext = shareFormat.value === 'TEXT' ? 'txt' : 'csv'
    saveBlob(blob, `应急资源共享-${shareTarget.value.trim()}.${ext}`)
    ElMessage.success(
      shareChannel.value === '邻省推送'
        ? '已生成共享清单并记录推送任务，实际送达以对接情况为准'
        : '已生成共享文件并记录共享台账',
    )
    await loadRecords()
    shareTab.value = 'records'
  } catch {
    /* request 层提示 */
  }
}

async function buildShareText() {
  if (!shareSelection.value.length) {
    ElMessage.warning('请勾选要共享的资源')
    return
  }
  try {
    shareTextContent.value = await generateShareText({
      materialIds: shareSelection.value.map((item) => item.materialId),
      target: shareTarget.value.trim() || undefined,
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

function saveBlob(blob: globalThis.Blob, fileName: string) {
  const url = globalThis.URL.createObjectURL(blob)
  const anchor = globalThis.document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  globalThis.URL.revokeObjectURL(url)
}

function shareStatusLabel(status: string) {
  return SHARE_STATUS[status] || status
}
function shareModeLabel(mode: string) {
  return SHARE_MODE[mode] || mode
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
        <template v-if="shareTab === 'export'">
          <el-button v-if="canShare" @click="buildShareText">生成群消息</el-button>
          <el-button v-if="canShare" type="primary" :icon="Download" @click="exportShare"
            >导出共享</el-button
          >
        </template>
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <div class="page-card">
      <div v-show="shareTab === 'export'" class="tab-pane">
          <div class="toolbar">
            <span class="muted">勾选需要共享的物资，填写接收方后导出或生成群消息文本。</span>
            <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="reload" />
          </div>
          <el-row :gutter="12" class="share-form">
            <el-col :span="8">
              <el-form-item label="接收方">
                <el-input v-model="shareTarget" placeholder="如交投集团 / 山西省交通运输厅" />
              </el-form-item>
            </el-col>
            <el-col :span="8">
              <el-form-item label="共享渠道">
                <el-select v-model="shareChannel" style="width: 100%">
                  <el-option v-for="item in shareChannels" :key="item" :label="item" :value="item" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="8">
              <el-form-item label="导出格式">
                <el-select v-model="shareFormat" style="width: 100%">
                  <el-option label="CSV" value="CSV" />
                  <el-option label="文本" value="TEXT" />
                </el-select>
              </el-form-item>
            </el-col>
          </el-row>
          <p class="muted channel-hint">{{ channelHint }}</p>
          <div class="share-filter">
            <el-input
              v-model="shareKeyword"
              placeholder="按物资名称、分类、位置、负责人筛选"
              clearable
              :prefix-icon="Search"
            />
            <span class="muted">已选 {{ shareSelection.length }} 项</span>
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
            <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="reload" />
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
            <el-table-column prop="format" label="格式" width="70" align="center" />
            <el-table-column prop="operator" label="操作人" width="90" />
            <el-table-column label="状态" width="95" align="center">
              <template #default="{ row }">
                <el-tag
                  :type="
                    row.recordStatus === 'RECEIVED'
                      ? 'success'
                      : row.recordStatus === 'FAILED'
                        ? 'danger'
                        : 'warning'
                  "
                  size="small"
                >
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
            <span class="muted">规则统一在业务配置维护；本期仅做配置与记录，实际推送通道未接入。</span>
            <div class="toolbar-right">
              <el-button
                v-if="canConfig"
                type="primary"
                @click="router.push('/config?tab=resource')"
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
              <template #default="{ row }">{{ row.enabled ? '是' : '否' }}</template>
            </el-table-column>
            <el-table-column prop="note" label="说明" min-width="220" show-overflow-tooltip />
            </el-table>
          </div>
        </div>
    </div>

    <el-dialog v-model="shareDialog" title="群消息文本" width="560px">
      <el-input v-model="shareTextContent" type="textarea" :rows="10" readonly />
      <template #footer>
        <el-button @click="shareDialog = false">关闭</el-button>
        <el-button type="primary" @click="copyShareText">复制文本</el-button>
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
  padding: 10px 16px;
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
.share-form {
  margin-bottom: 8px;
}
.share-filter {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}
.share-filter .el-input {
  max-width: 360px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.channel-hint {
  margin: 0 0 8px;
}
</style>

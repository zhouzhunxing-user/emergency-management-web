<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { getNoticeRules, saveNoticeRule } from '@/api/notice'
import { getRoles, getUserOptions } from '@/api/system'
import { useAuthStore } from '@/stores/auth'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import type { NoticeRule } from '@/types/notice'
import type { Role, UserOption } from '@/types/system'

interface RuleForm {
  sceneCode: string
  sceneName: string
  level: string
  enabled: boolean
  channels: string[]
  receiverRoles: string[]
  receiverUserIds: number[]
  escalateMinutes: number
  escalateRoles: string[]
}

const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)
const canEditNotice = computed(
  () => !readOnly.value && authStore.hasPermission('emg:config:duty:notice:edit'),
)
const currentOrgId = computed(() => authStore.userInfo?.currentOrgId)

const loading = ref(false)
const rules = ref<NoticeRule[]>([])
const roles = ref<Role[]>([])
const users = ref<UserOption[]>([])
const visible = ref(false)
const submitting = ref(false)
const form = reactive<RuleForm>({
  sceneCode: '',
  sceneName: '',
  level: 'WARN',
  enabled: true,
  channels: ['SITE'],
  receiverRoles: [],
  receiverUserIds: [],
  escalateMinutes: 0,
  escalateRoles: [],
})

const orgRoles = computed(() =>
  roles.value.filter((role) => role.orgId === currentOrgId.value && role.status === 1),
)
const orgUsers = computed(() => users.value.filter((user) => user.orgId === currentOrgId.value))
const roleNames = computed(
  () => new Map(orgRoles.value.map((role) => [role.roleCode, role.roleName])),
)
const userNames = computed(
  () => new Map(orgUsers.value.map((user) => [user.userId, user.nickName])),
)

onMounted(() => {
  void load()
  void loadOptions()
})

async function load() {
  loading.value = true
  try {
    rules.value = await getNoticeRules()
  } catch {
    rules.value = []
  } finally {
    loading.value = false
  }
}

async function loadOptions() {
  try {
    const [roleList, userList] = await Promise.all([getRoles(), getUserOptions()])
    roles.value = roleList
    users.value = userList
  } catch {
    roles.value = []
    users.value = []
  }
}

function openEdit(row: NoticeRule) {
  if (readOnly.value) {
    return
  }
  Object.assign(form, {
    sceneCode: row.sceneCode,
    sceneName: row.sceneName,
    level: row.level,
    enabled: row.enabled,
    channels: row.channels?.length ? [...row.channels] : ['SITE'],
    receiverRoles: [...row.receiverRoles],
    receiverUserIds: [...row.receiverUserIds],
    escalateMinutes: row.escalateMinutes || 0,
    escalateRoles: [...row.escalateRoles],
  })
  visible.value = true
}

async function submit() {
  if (submitting.value) {
    return
  }
  submitting.value = true
  try {
    await saveNoticeRule({
      sceneCode: form.sceneCode,
      level: form.level,
      enabled: form.enabled,
      receiverRoles: form.receiverRoles,
      receiverUserIds: form.receiverUserIds,
      channels: form.channels.length ? form.channels : ['SITE'],
      escalateMinutes: form.escalateMinutes,
      escalateRoles: form.escalateMinutes > 0 ? form.escalateRoles : [],
    })
    ElMessage.success('通知规则已保存')
    visible.value = false
    await load()
  } finally {
    submitting.value = false
  }
}

function levelLabel(level: string) {
  if (level === 'DANGER') return '紧急'
  if (level === 'WARN') return '提醒'
  return '提示'
}

function levelType(level: string): 'danger' | 'warning' | 'info' {
  if (level === 'DANGER') return 'danger'
  if (level === 'WARN') return 'warning'
  return 'info'
}

function receiverText(row: NoticeRule) {
  const names = [
    ...row.receiverRoles.map((code) => roleNames.value.get(code)).filter(Boolean),
    ...row.receiverUserIds.map((id) => userNames.value.get(id)).filter(Boolean),
  ]
  return names.length ? names.join('、') : '仅业务经办人'
}

const CHANNEL_LABELS: Record<string, string> = {
  SITE: '站内信',
  SMS: '短信',
  EMAIL: '邮件',
  WECHAT: '企业微信',
}

function channelText(channels: string[]) {
  if (!channels?.length) return '站内信'
  return channels.map((channel) => CHANNEL_LABELS[channel] || channel).join('、')
}

function escalateText(row: NoticeRule) {
  if (!row.escalateMinutes) {
    return '不升级'
  }
  const names = row.escalateRoles.map((code) => roleNames.value.get(code)).filter(Boolean)
  return `${row.escalateMinutes} 分钟后 → ${names.length ? names.join('、') : '未配置角色'}`
}

defineExpose({ load })
</script>

<template>
  <div class="notice-rules">
    <el-table
      v-loading="loading"
      :data="rules"
      row-key="sceneCode"
      size="small"
      height="100%"
    >
      <el-table-column label="通知场景" min-width="230">
        <template #default="{ row }">
          <div class="scene-cell">
            <b>{{ row.sceneName }}</b>
            <em>{{ row.description || row.sceneCode }}</em>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="级别" width="80" align="center">
        <template #default="{ row }">
          <el-tag :type="levelType(row.level)" size="small" effect="plain">
            {{ levelLabel(row.level) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="接收人" min-width="200">
        <template #default="{ row }">
          <span class="receiver-text">{{ receiverText(row) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="通知方式" width="150" align="center">
        <template #default="{ row }">{{ channelText(row.channels) }}</template>
      </el-table-column>
      <el-table-column label="超时升级" min-width="150">
        <template #default="{ row }">
          <span class="receiver-text">{{ escalateText(row) }}</span>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="76" align="center">
        <template #default="{ row }">
          <AppStatusTag :status="row.enabled ? '启用' : '停用'" />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="80" align="center" fixed="right">
        <template #default="{ row }">
          <el-button v-if="canEditNotice" link type="primary" @click="openEdit(row)">
            配置
          </el-button>
        </template>
      </el-table-column>
      <template #empty>
        <AppEmptyState compact description="暂无通知场景" />
      </template>
    </el-table>

    <el-dialog
      v-model="visible"
      :title="`通知配置 · ${form.sceneName}`"
      width="640px"
      :close-on-click-modal="false"
      :close-on-press-escape="!submitting"
      :before-close="(done: () => void) => !submitting && done()"
    >
      <el-form label-position="top" class="rule-form">
        <div class="form-row">
          <el-form-item label="通知级别">
            <el-select v-model="form.level" :disabled="readOnly" style="width: 180px">
              <el-option label="提示" value="INFO" />
              <el-option label="提醒" value="WARN" />
              <el-option label="紧急" value="DANGER" />
            </el-select>
          </el-form-item>
          <el-form-item label="是否启用">
            <el-switch v-model="form.enabled" :disabled="readOnly" />
          </el-form-item>
        </div>

        <el-form-item label="接收角色">
          <el-select
            v-model="form.receiverRoles"
            multiple
            filterable
            collapse-tags
            collapse-tags-tooltip
            :disabled="readOnly"
            placeholder="不选则只发给业务经办人"
            style="width: 100%"
          >
            <el-option
              v-for="role in orgRoles"
              :key="role.roleCode"
              :label="role.roleName"
              :value="role.roleCode"
            />
          </el-select>
          <div class="field-hint">
            审核人、接班值班长、巡查责任人等业务经办人始终会收到，不受这里影响。
          </div>
        </el-form-item>

        <el-form-item label="指定接收人">
          <el-select
            v-model="form.receiverUserIds"
            multiple
            filterable
            collapse-tags
            collapse-tags-tooltip
            :disabled="readOnly"
            placeholder="可选，按人追加"
            style="width: 100%"
          >
            <el-option
              v-for="user in orgUsers"
              :key="user.userId"
              :label="user.nickName"
              :value="user.userId"
            />
          </el-select>
        </el-form-item>

        <el-form-item label="通知方式">
          <el-checkbox-group v-model="form.channels" :disabled="readOnly" class="channel-row">
            <el-checkbox value="SITE">站内信</el-checkbox>
            <el-checkbox value="SMS">短信</el-checkbox>
            <el-checkbox value="EMAIL">邮件</el-checkbox>
            <el-checkbox value="WECHAT">企业微信</el-checkbox>
          </el-checkbox-group>
          <div class="field-hint">
            站内信实时送达；短信、邮件、企业微信需在对接对应消息通道后生效。
          </div>
        </el-form-item>

        <el-form-item label="超时升级">
          <el-input-number
            v-model="form.escalateMinutes"
            :min="0"
            :max="10080"
            :step="10"
            :disabled="readOnly"
          />
          <span class="field-hint inline">分钟，0 表示不升级；仅超时类场景有效。</span>
        </el-form-item>

        <el-form-item v-if="form.escalateMinutes > 0" label="升级接收角色">
          <el-select
            v-model="form.escalateRoles"
            multiple
            filterable
            collapse-tags
            collapse-tags-tooltip
            :disabled="readOnly"
            placeholder="超时后追加通知的角色"
            style="width: 100%"
          >
            <el-option
              v-for="role in orgRoles"
              :key="role.roleCode"
              :label="role.roleName"
              :value="role.roleCode"
            />
          </el-select>
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="visible = false">取消</el-button>
        <el-button
          v-if="!readOnly"
          type="primary"
          :loading="submitting"
          @click="submit"
        >
          保存
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.notice-rules {
  height: 100%;
  padding: 10px 14px;
}

.scene-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.scene-cell b {
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}

.scene-cell em {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 11px;
  font-style: normal;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.receiver-text {
  color: var(--ink-3);
  font-size: 12px;
}

.form-row {
  display: flex;
  gap: 24px;
}

.field-hint {
  margin-top: 4px;
  color: var(--ink-4);
  font-size: 11.5px;
  line-height: 1.5;
}

.field-hint.inline {
  margin: 0 0 0 10px;
}

.channel-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
}
</style>

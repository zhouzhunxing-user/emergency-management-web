<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  listPatrolPlans,
  listPatrolPlanCameras,
  listPatrolPlanOwners,
  savePatrolPlan,
  type PatrolPlanCamera,
  type PatrolPlanForm,
  type PatrolPlanRow,
} from '@/api/dutyPatrolPlan'
import { useAuthStore } from '@/stores/auth'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'

const auth = useAuthStore()
const canEdit = computed(() => !auth.readOnly && auth.hasPermission('emg:config:duty:patrol:edit'))
const days = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const rows = ref<PatrolPlanRow[]>([])
const cameras = ref<PatrolPlanCamera[]>([])
const owners = ref<{ id: number; name: string }[]>([])
const loading = ref(false)
const opening = ref(false)
const saving = ref(false)
const visible = ref(false)
const selected = ref<PatrolPlanRow>()
const form = ref(newForm())

function newForm(): PatrolPlanForm {
  return {
    planName: '',
    pointName: '',
    checklist: '',
    frequency: 'DAILY',
    weekday: 1,
    planAt: '08:30',
    startsOn: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date()),
    enabled: true,
  }
}

/** 选中视频点位自动回填点位名 */
function onCameraPicked(cameraId: number | undefined) {
  const camera = cameras.value.find((item) => item.id === cameraId)
  form.value.pointName = camera?.pointName ?? ''
}

async function load() {
  loading.value = true
  try {
    rows.value = await listPatrolPlans()
  } catch {
    rows.value = []
  } finally {
    loading.value = false
  }
}

defineExpose({ load })
onMounted(load)

async function edit(row?: PatrolPlanRow) {
  if (opening.value) return
  opening.value = true
  const scope = auth.scopeVersion
  try {
    const [options, cameraOptions] = await Promise.all([
      listPatrolPlanOwners(),
      listPatrolPlanCameras(),
    ])
    if (scope !== auth.scopeVersion) return
    owners.value = options
    cameras.value = cameraOptions
    selected.value = row
    form.value = row ? { ...row.plan } : newForm()
    visible.value = true
  } catch {
    /* request 层统一提示 */
  } finally {
    opening.value = false
  }
}

async function save() {
  const value = form.value
  if (
    !value.planName.trim() ||
    !value.cameraId ||
    !value.checklist.trim() ||
    !value.ownerId ||
    !value.planAt ||
    !value.startsOn ||
    (value.frequency === 'WEEKLY' && !value.weekday)
  ) {
    ElMessage.warning('请选择视频点位，并填写计划名称、检查标准、执行人和生效时间')
    return
  }
  saving.value = true
  try {
    await savePatrolPlan({ ...value }, selected.value?.plan.planId)
    ElMessage.success('已保存巡查计划，已派发任务不受影响')
    visible.value = false
    await load()
  } catch {
    /* request 层统一提示 */
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="patrol-plan">
    <div class="plan-intro">
      <div>
        <strong>巡查标准与周期</strong>
        <p>
          按北京时间派发当天任务，并进入日常巡查审批。执行人或视频点位失效时不派发，已派发任务保留原内容。
        </p>
      </div>
      <el-button v-if="canEdit" type="primary" :loading="opening" @click="edit()"
        >新增巡查计划</el-button
      >
    </div>
    <el-table v-loading="loading" :data="rows">
      <el-table-column
        prop="plan.planName"
        label="计划名称"
        min-width="150"
        show-overflow-tooltip
      />
      <el-table-column label="视频点位" min-width="180">
        <template #default="{ row }">
          {{ row.cameraName || row.plan.pointName }}
          <el-tag v-if="!row.cameraAvailable" size="small" type="warning">点位失效</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="检查项" width="85"
        ><template #default="{ row }"
          >{{ row.plan.checklist.split('\n').length }} 项</template
        ></el-table-column
      >
      <el-table-column label="派发周期" min-width="135">
        <template #default="{ row }"
          >{{ row.plan.frequency === 'DAILY' ? '每天' : days[row.plan.weekday - 1] }}
          {{ formatDateTime(row.plan.planAt) }}</template
        >
      </el-table-column>
      <el-table-column prop="plan.startsOn" label="生效日期" width="120" />
      <el-table-column label="执行人" min-width="130">
        <template #default="{ row }"
          >{{ row.ownerName || '—' }}
          <el-tag v-if="!row.ownerAvailable" type="warning" size="small">已失效</el-tag></template
        >
      </el-table-column>
      <el-table-column label="状态" width="92" align="center"><template #default="{ row }"
          ><AppStatusTag :status="row.plan.enabled ? '启用' : '停用'" /></template
        ></el-table-column
      >
      <el-table-column v-if="canEdit" label="操作" width="86" align="center" fixed="right"><template #default="{ row }"
          ><el-button link type="primary" @click="edit(row)">编辑</el-button></template
        ></el-table-column
      >
      <template #empty>
        <AppEmptyState compact description="本级暂无巡查计划" />
      </template>
    </el-table>
    <el-dialog
      v-model="visible"
      :title="selected ? '编辑巡查计划' : '新增巡查计划'"
      width="min(600px, 94vw)"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form label-position="top" @submit.prevent="save">
        <el-form-item label="计划名称" required
          ><el-input v-model="form.planName" maxlength="100"
        /></el-form-item>
        <el-form-item label="视频点位" required>
          <el-select
            v-model="form.cameraId"
            filterable
            placeholder="选择本级视频点位"
            class="selector"
            @change="onCameraPicked"
          >
            <el-option
              v-if="selected?.plan.cameraId && !selected.cameraAvailable"
              :value="selected.plan.cameraId"
              :label="`${selected.plan.pointName || '原视频点位'}（已失效）`"
              disabled
            />
            <el-option
              v-for="camera in cameras"
              :key="camera.id"
              :value="camera.id"
              :label="`${camera.name} · ${camera.pointName}${camera.videoSource === 'DEMO' ? '（站内视频）' : ''}`"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="检查标准" required>
          <el-input
            v-model="form.checklist"
            type="textarea"
            :rows="4"
            maxlength="2000"
            placeholder="每行一项，例如：检查摄像机画面是否清晰"
          />
        </el-form-item>
        <el-form-item label="默认执行人" required>
          <el-select v-model="form.ownerId" filterable placeholder="选择本级人员" class="selector">
            <el-option
              v-if="selected && !selected.ownerAvailable"
              :value="selected.plan.ownerId"
              :label="`${selected.ownerName || '原执行人'}（已失效）`"
              disabled
            />
            <el-option
              v-for="owner in owners"
              :key="owner.id"
              :value="owner.id"
              :label="owner.name"
            />
          </el-select>
        </el-form-item>
        <div class="plan-fields">
          <el-form-item label="频率" required
            ><el-select v-model="form.frequency" class="selector"
              ><el-option label="每天" value="DAILY" /><el-option
                label="每周"
                value="WEEKLY" /></el-select
          ></el-form-item>
          <el-form-item v-if="form.frequency === 'WEEKLY'" label="巡查日" required
            ><el-select v-model="form.weekday" class="selector"
              ><el-option
                v-for="(day, i) in days"
                :key="day"
                :label="day"
                :value="i + 1" /></el-select
          ></el-form-item>
          <el-form-item label="派发时刻" required
            ><el-time-picker
              v-model="form.planAt"
              format="HH:mm"
              value-format="HH:mm"
              :clearable="false"
              class="selector"
          /></el-form-item>
          <el-form-item label="生效日期" required
            ><el-date-picker
              v-model="form.startsOn"
              value-format="YYYY-MM-DD"
              :clearable="false"
              class="selector"
          /></el-form-item>
        </div>
        <el-form-item label="启用计划"><el-switch v-model="form.enabled" /></el-form-item>
      </el-form>
      <template #footer
        ><el-button @click="visible = false">取消</el-button
        ><el-button type="primary" :loading="saving" @click="save">保存计划</el-button></template
      >
    </el-dialog>
  </section>
</template>

<style scoped>
.patrol-plan {
  padding: 16px;
}
.plan-intro {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}
p {
  margin: 6px 0 0;
  color: var(--el-text-color-secondary);
}
.plan-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
}
.selector {
  width: 100%;
}
</style>

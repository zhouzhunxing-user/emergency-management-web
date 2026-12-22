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
import { listDutyPatrolPoints } from '@/api/duty'
import type { DutyPatrolPoint } from '@/types/duty'

const auth = useAuthStore()
const canEdit = computed(() => !auth.readOnly && auth.hasPermission('emg:config:duty:patrol:edit'))
const days = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const rows = ref<PatrolPlanRow[]>([])
const cameras = ref<PatrolPlanCamera[]>([])
/** 现场巡查点位来源：标准点位 / 临时自定义地点 */
const pointSource = ref<'STANDARD' | 'TEMP'>('STANDARD')
const points = ref<DutyPatrolPoint[]>([])
const patrolMode = ref<'FIELD' | 'VIDEO'>('FIELD')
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
    pointId: null,
    checklist: '',
    frequency: 'DAILY',
    weekday: 1,
    planAt: '08:30',
    startsOn: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date()),
    enabled: true,
  }
}

/** 选中标准点位自动回填点位名 */
function onStandardPointPicked(pointId: number | undefined) {
  const point = points.value.find((item) => item.pointId === pointId)
  form.value.pointId = point?.pointId ?? null
  form.value.pointName = point?.pointName ?? ''
}

/** 切换点位来源时清空已选点位，避免标准点位与临时地点混用 */
function onPointSourceChange() {
  form.value.pointId = null
  form.value.pointName = ''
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
    const [options, cameraOptions, pointOptions] = await Promise.all([
      listPatrolPlanOwners(),
      listPatrolPlanCameras(),
      listDutyPatrolPoints(),
    ])
    if (scope !== auth.scopeVersion) return
    owners.value = options
    cameras.value = cameraOptions
    points.value = pointOptions.filter((item) => item.status === 1)
    selected.value = row
    form.value = row ? { ...row.plan } : newForm()
    patrolMode.value = form.value.cameraId ? 'VIDEO' : 'FIELD'
    pointSource.value = form.value.pointId ? 'STANDARD' : 'TEMP'
    visible.value = true
  } catch {
    /* request 层统一提示 */
  } finally {
    opening.value = false
  }
}

async function save() {
  const value = form.value
  const pointMissing =
    patrolMode.value === 'FIELD' &&
    (pointSource.value === 'STANDARD' ? !value.pointId : !value.pointName.trim())
  if (
    !value.planName.trim() ||
    pointMissing ||
    (patrolMode.value === 'VIDEO' && !value.cameraId) ||
    !value.checklist.trim() ||
    !value.ownerId ||
    !value.planAt ||
    !value.startsOn ||
    (value.frequency === 'WEEKLY' && !value.weekday)
  ) {
    ElMessage.warning('请填写计划名称、点位、检查标准、执行人和生效时间')
    return
  }
  saving.value = true
  try {
    const fieldStandardPoint =
      patrolMode.value === 'FIELD' && pointSource.value === 'STANDARD'
    await savePatrolPlan(
      {
        ...value,
        cameraId: patrolMode.value === 'VIDEO' ? value.cameraId : null,
        pointId: fieldStandardPoint ? value.pointId : null,
      },
      selected.value?.plan.planId,
    )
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
    <el-table v-loading="loading" :data="rows" empty-text="本级暂无巡查计划">
      <el-table-column
        prop="plan.planName"
        label="计划名称"
        min-width="150"
        show-overflow-tooltip
      />
      <el-table-column label="方式 / 点位" min-width="180">
        <template #default="{ row }">
          <el-tag size="small" :type="row.plan.cameraId ? 'primary' : 'info'">{{
            row.plan.cameraId ? '视频' : '现场'
          }}</el-tag>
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
      <el-table-column label="状态" width="92"
        ><template #default="{ row }"
          ><el-tag :type="row.plan.enabled ? 'success' : 'info'" size="small">{{
            row.plan.enabled ? '启用' : '停用'
          }}</el-tag></template
        ></el-table-column
      >
      <el-table-column v-if="canEdit" label="操作" width="86"
        ><template #default="{ row }"
          ><el-button link type="primary" @click="edit(row)">编辑</el-button></template
        ></el-table-column
      >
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
        <el-form-item label="巡查方式" required>
          <el-radio-group v-model="patrolMode">
            <el-radio-button value="FIELD">现场巡查</el-radio-button>
            <el-radio-button value="VIDEO">视频巡查</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="patrolMode === 'FIELD'" label="点位来源">
          <el-radio-group v-model="pointSource" @change="onPointSourceChange">
            <el-radio-button value="STANDARD">标准点位</el-radio-button>
            <el-radio-button value="TEMP">临时地点</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="patrolMode === 'FIELD' && pointSource === 'STANDARD'" label="标准点位" required>
          <el-select
            v-model="form.pointId"
            filterable
            clearable
            placeholder="选择本级标准点位"
            class="selector"
            @change="onStandardPointPicked"
          >
            <el-option
              v-if="selected?.plan.pointId && !points.some((item) => item.pointId === selected?.plan.pointId)"
              :key="`selected-point-${selected.plan.pointId}`"
              :value="selected.plan.pointId"
              :label="`${selected.plan.pointName || '原标准点位'}（已停用）`"
              disabled
            />
            <el-option
              v-for="item in points"
              :key="item.pointId"
              :label="`${item.pointName}${item.address ? ` · ${item.address}` : ''}`"
              :value="item.pointId"
            />
          </el-select>
        </el-form-item>
        <el-form-item v-else-if="patrolMode === 'FIELD'" label="巡查点位" required>
          <el-input v-model="form.pointName" maxlength="200" placeholder="填写现场巡查地点" />
        </el-form-item>
        <el-form-item v-else label="摄像点位" required>
          <el-select
            v-model="form.cameraId"
            filterable
            placeholder="选择本级摄像点位"
            class="selector"
          >
            <el-option
              v-if="selected?.plan.cameraId && !selected.cameraAvailable"
              :value="selected.plan.cameraId"
              label="原摄像点位（已失效）"
              disabled
            />
            <el-option
              v-for="camera in cameras"
              :key="camera.id"
              :value="camera.id"
              :label="`${camera.name} · ${camera.pointName}${camera.videoSource === 'DEMO' ? '（演练）' : ''}`"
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

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { MapLocation } from '@element-plus/icons-vue'
import { addPlanEvent, editPlanEvent } from '@/api/plan'
import { validateWarehouseCoordPair } from '@/utils/resource'
import WarehouseCoordPicker from '@/views/resource/WarehouseCoordPicker.vue'
import type { VisualRegionOption } from '@/composables/useVisualRegions'
import type { VisualRegion } from '@/types/visualization'
import type { PlanEvent } from '@/types/plan'
import { nowText } from '@/composables/usePlanGenerateHelpers'

const visible = defineModel<boolean>({ required: true })
const props = defineProps<{
  event?: PlanEvent
  eventTypes: string[]
  levels: string[]
  impacts: string[]
  scopes: string[]
  directions: string[]
  roadOptions: string[]
  regionOptions: VisualRegionOption[]
  regions: VisualRegion[]
}>()
const emit = defineEmits<{
  saved: [payload: { eventId: number; editing: boolean }]
}>()

const eventCoordPickerVisible = ref(false)
const submitting = ref(false)
const editingEventId = ref<number | null>(null)
const registerForm = reactive({
  title: '',
  category: '',
  eventType: '',
  level: '',
  impactDegree: '',
  impactScope: '',
  road: '',
  direction: '',
  region: '',
  regionId: null as number | null,
  longitude: null as number | null,
  latitude: null as number | null,
  location: '',
  occurredAt: '',
  sourceSystem: '',
  reporter: '',
  description: '',
  keywords: '',
  casualties: '',
  weather: '',
  vehicles: '',
})

watch(visible, (open) => {
  if (open) initForm()
})

function initForm() {
  const event = props.event
  if (event?.eventId) {
    editingEventId.value = event.eventId
    Object.assign(registerForm, {
      title: event.title || '',
      category: event.category || '',
      eventType: event.eventType || '',
      level: event.level || '',
      impactDegree: event.impactDegree || '',
      impactScope: event.impactScope || '',
      road: event.road || '',
      direction: event.direction || '',
      region: event.region || '',
      regionId: event.regionId ?? null,
      longitude: event.longitude == null ? null : Number(event.longitude),
      latitude: event.latitude == null ? null : Number(event.latitude),
      location: event.location || '',
      occurredAt: event.occurredAt || '',
      sourceSystem: event.sourceSystem || '',
      reporter: event.reporter || '',
      description: event.description || '',
      keywords: event.keywords || '',
      casualties: event.casualties || '',
      weather: event.weather || '',
      vehicles: event.vehicles || '',
    })
    return
  }
  editingEventId.value = null
  Object.assign(registerForm, {
    title: '',
    category: '',
    eventType: '',
    level: '',
    impactDegree: '',
    impactScope: '',
    road: '',
    direction: '',
    region: '',
    regionId: null,
    longitude: null,
    latitude: null,
    location: '',
    occurredAt: nowText(),
    sourceSystem: '',
    reporter: '',
    description: '',
    keywords: '',
    casualties: '',
    weather: '',
    vehicles: '',
  })
}

/** 选中标准区域：写入 regionId，路线为空时带出区域默认路线；手输名称不关联 */
function onRegionPicked(name: string) {
  const hit = props.regionOptions.find((item) => item.regionName === name)
  registerForm.regionId = hit ? hit.regionId : null
  if (hit?.road && !registerForm.road.trim()) {
    registerForm.road = hit.road
  }
}

/** 采用标准区域中心坐标，免去逐点录入 */
function applyRegionCoordinate() {
  const hit = props.regions.find((item) => item.regionName === registerForm.region)
  if (!hit) {
    ElMessage.warning('请先选择标准区域')
    return
  }
  registerForm.longitude = Number(hit.lng)
  registerForm.latitude = Number(hit.lat)
}

function clearEventCoordinate() {
  registerForm.longitude = null
  registerForm.latitude = null
}

function onEventCoordPicked(coords: { lng: number | null; lat: number | null }) {
  registerForm.longitude = coords.lng
  registerForm.latitude = coords.lat
}

async function submitRegister() {
  if (!registerForm.title.trim()) {
    ElMessage.warning('请填写事件标题')
    return
  }
  if (!registerForm.category) {
    ElMessage.warning('请选择事件类别')
    return
  }
  const coordinate = validateWarehouseCoordPair(registerForm.longitude, registerForm.latitude)
  if (!coordinate.ok) {
    ElMessage.warning(coordinate.message)
    return
  }
  submitting.value = true
  try {
    const payload: PlanEvent = {
      title: registerForm.title.trim(),
      category: registerForm.category,
      eventType: registerForm.eventType || undefined,
      level: registerForm.level || undefined,
      impactDegree: registerForm.impactDegree || undefined,
      impactScope: registerForm.impactScope || undefined,
      road: registerForm.road.trim() || undefined,
      direction: registerForm.direction || undefined,
      region: registerForm.region.trim() || undefined,
      regionId: registerForm.regionId ?? undefined,
      longitude: coordinate.longitude ?? undefined,
      latitude: coordinate.latitude ?? undefined,
      location: registerForm.location.trim() || undefined,
      occurredAt: registerForm.occurredAt || undefined,
      sourceSystem: registerForm.sourceSystem.trim() || undefined,
      reporter: registerForm.reporter.trim() || undefined,
      description: registerForm.description.trim() || undefined,
      keywords: registerForm.keywords.trim() || undefined,
      casualties: registerForm.casualties.trim() || undefined,
      weather: registerForm.weather.trim() || undefined,
      vehicles: registerForm.vehicles.trim() || undefined,
    }
    if (editingEventId.value) {
      const targetId = editingEventId.value
      // 编辑时显式回传空白串：后端据此清空已确认的事件级别与影响程度
      payload.level = registerForm.level || ''
      payload.impactDegree = registerForm.impactDegree || ''
      await editPlanEvent(targetId, payload)
      ElMessage.success('事件信息已更新')
      visible.value = false
      emit('saved', { eventId: targetId, editing: true })
    } else {
      const eventId = await addPlanEvent(payload)
      ElMessage.success('事件已登记，请确认级别后匹配预案')
      visible.value = false
      emit('saved', { eventId, editing: false })
    }
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <!-- 登记 / 编辑事件 -->
  <el-dialog
    v-model="visible"
    :title="editingEventId ? '编辑事件信息' : '登记事件'"
    width="min(860px, 96vw)"
    top="8vh"
  >
    <el-form label-position="top">
      <el-row :gutter="12">
        <el-col :span="12">
          <el-form-item label="事件标题" required>
            <el-input v-model="registerForm.title" maxlength="150" />
          </el-form-item>
        </el-col>
        <el-col :span="6">
          <el-form-item label="事件类别" required>
            <el-select v-model="registerForm.category" filterable style="width: 100%">
              <el-option v-for="item in eventTypes" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="6">
          <el-form-item label="事件细类">
            <el-input v-model="registerForm.eventType" placeholder="如 车辆追尾" />
          </el-form-item>
        </el-col>
        <el-col :span="6">
          <el-form-item label="事件级别">
            <el-select v-model="registerForm.level" clearable style="width: 100%">
              <el-option v-for="item in levels" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="6">
          <el-form-item label="影响程度">
            <el-select v-model="registerForm.impactDegree" clearable style="width: 100%">
              <el-option v-for="item in impacts" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="6">
          <el-form-item label="影响范围">
            <el-select v-model="registerForm.impactScope" clearable style="width: 100%">
              <el-option v-for="item in scopes" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="6">
          <el-form-item label="发生时间">
            <el-date-picker
              v-model="registerForm.occurredAt"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="路线">
            <el-select
              v-model="registerForm.road"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="选择或录入路线"
              style="width: 100%"
            >
              <el-option v-for="item in roadOptions" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="5">
          <el-form-item label="方向">
            <el-select
              v-model="registerForm.direction"
              clearable
              filterable
              allow-create
              style="width: 100%"
            >
              <el-option v-for="item in directions" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="5">
          <el-form-item label="区域">
            <el-select
              v-model="registerForm.region"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="选择或录入区域"
              style="width: 100%"
              @change="onRegionPicked"
            >
              <el-option
                v-for="item in regionOptions"
                :key="item.regionId"
                :label="item.regionName"
                :value="item.regionName"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="6">
          <el-form-item label="具体位置">
            <el-input v-model="registerForm.location" placeholder="如 K245+300" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="来源系统">
            <el-input v-model="registerForm.sourceSystem" placeholder="如 路网监测预警平台" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="上报人">
            <el-input v-model="registerForm.reporter" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="关键字（逗号分隔）">
            <el-input v-model="registerForm.keywords" placeholder="如 追尾,占道,缓行" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="伤亡情况">
            <el-input v-model="registerForm.casualties" placeholder="如 1 人轻伤" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="天气">
            <el-input v-model="registerForm.weather" placeholder="如 大雾 / 暴雨" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="车辆">
            <el-input v-model="registerForm.vehicles" placeholder="如 2 辆小客车" />
          </el-form-item>
        </el-col>
        <el-col :span="24">
          <el-form-item label="事发坐标（可选）">
            <div class="event-coord-row">
              <el-input-number
                v-model="registerForm.longitude"
                :precision="6"
                :min="-180"
                :max="180"
                placeholder="经度"
                controls-position="right"
              />
              <el-input-number
                v-model="registerForm.latitude"
                :precision="6"
                :min="-90"
                :max="90"
                placeholder="纬度"
                controls-position="right"
              />
              <el-button size="small" @click="applyRegionCoordinate">采用区域坐标</el-button>
              <el-button size="small" :icon="MapLocation" @click="eventCoordPickerVisible = true"
                >地图选点</el-button
              >
              <el-button size="small" @click="clearEventCoordinate">清空坐标</el-button>
            </div>
          </el-form-item>
        </el-col>
        <el-col :span="24">
          <el-form-item label="事件描述">
            <el-input
              v-model="registerForm.description"
              type="textarea"
              :rows="3"
              maxlength="600"
            />
          </el-form-item>
        </el-col>
      </el-row>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitRegister">{{
        editingEventId ? '保存修改' : '登记'
      }}</el-button>
    </template>
  </el-dialog>

  <WarehouseCoordPicker
    v-model="eventCoordPickerVisible"
    title="事发坐标选点"
    :lng="registerForm.longitude"
    :lat="registerForm.latitude"
    :subject-name="registerForm.title"
    @confirm="onEventCoordPicked"
  />
</template>

<style scoped>
.event-coord-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  width: 100%;
}

.event-coord-row :deep(.el-input-number) {
  width: 170px;
}
</style>

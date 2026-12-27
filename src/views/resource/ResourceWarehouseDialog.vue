<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Location } from '@element-plus/icons-vue'
import { saveWarehouse } from '@/api/resource'
import { getUserOptions } from '@/api/system'
import { useAuthStore } from '@/stores/auth'
import { useDictOptions } from '@/composables/useDictOptions'
import { validateWarehouseCoordPair } from '@/utils/resource'
import type { UserOption } from '@/types/system'
import type { ResourceWarehouse } from '@/types/resource'
import WarehouseCoordPicker from './WarehouseCoordPicker.vue'

/**
 * 仓库新增/编辑公共弹窗：物资管理页与业务配置页共用，
 * 完整承载面积、负责人、坐标与启用状态，避免两处内联表单口径分裂。
 */
const props = withDefaults(
  defineProps<{
    modelValue: boolean
    warehouse?: ResourceWarehouse | null
  }>(),
  { warehouse: null },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [warehouseId?: number]
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const authStore = useAuthStore()
const submitting = ref(false)
const coordPickerVisible = ref(false)
const userOptions = ref<UserOption[]>([])
const { dictOptions, loadDictOptions } = useDictOptions(['emg_warehouse_type'])

const form = reactive<Partial<ResourceWarehouse>>({})

/** 负责人下拉：优先本机构用户，本机构无人时回退全部用户 */
const localUserOptions = computed(() => {
  const currentOrgId = authStore.userInfo?.currentOrgId
  const scoped = userOptions.value.filter((item) => item.orgId === currentOrgId)
  return scoped.length ? scoped : userOptions.value
})

function resetForm() {
  Object.assign(form, {
    warehouseId: undefined,
    warehouseName: '',
    warehouseType: '',
    address: '',
    manager: '',
    phone: '',
    longitude: null,
    latitude: null,
    area: null,
    usedArea: null,
    status: 1,
  })
}

function fillForm(row: ResourceWarehouse) {
  Object.assign(form, {
    warehouseId: row.warehouseId,
    warehouseName: row.warehouseName || '',
    warehouseType: row.warehouseType || '',
    address: row.address || '',
    manager: row.manager || '',
    phone: row.phone || '',
    longitude: row.longitude ?? null,
    latitude: row.latitude ?? null,
    area: row.area ?? null,
    usedArea: row.usedArea ?? null,
    status: row.status ?? 1,
  })
}

async function loadUsers() {
  if (userOptions.value.length) return
  try {
    userOptions.value = await getUserOptions()
  } catch {
    userOptions.value = []
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    if (props.warehouse) fillForm(props.warehouse)
    else resetForm()
    void loadDictOptions()
    void loadUsers()
  },
  { immediate: true },
)

// 切换机构后清空负责人缓存，重新打开时按新机构作用域拉取
watch(
  () => authStore.scopeVersion,
  () => {
    userOptions.value = []
  },
)

function onManagerChange(name: string) {
  const matched = localUserOptions.value.find((item) => item.nickName === name)
  if (matched?.phone) form.phone = matched.phone
}

/** 地图选点回传：确认坐标写入表单，清空则同步置空 */
function onCoordConfirm(coords: { lng: number | null; lat: number | null }) {
  form.longitude = coords.lng
  form.latitude = coords.lat
}

function clearCoord() {
  form.longitude = null
  form.latitude = null
}

async function submit() {
  if (!form.warehouseName?.trim()) {
    ElMessage.warning('请填写仓库名称')
    return
  }
  const coordinate = validateWarehouseCoordPair(form.longitude, form.latitude)
  if (!coordinate.ok) {
    ElMessage.warning(coordinate.message)
    return
  }
  if (form.area != null && form.area < 0) {
    ElMessage.warning('仓库总面积不能小于0')
    return
  }
  if (form.usedArea != null && form.usedArea < 0) {
    ElMessage.warning('已用面积不能小于0')
    return
  }
  if (form.area != null && form.usedArea != null && form.usedArea > form.area) {
    ElMessage.warning('已用面积不能大于仓库总面积')
    return
  }
  submitting.value = true
  try {
    const id = await saveWarehouse({
      ...form,
      warehouseName: form.warehouseName.trim(),
      area: form.area ?? null,
      usedArea: form.usedArea ?? null,
      longitude: coordinate.longitude,
      latitude: coordinate.latitude,
    })
    ElMessage.success(form.warehouseId ? '仓库已更新' : '仓库已新增')
    emit('saved', id)
    visible.value = false
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

defineExpose({ form, submit, fillForm })
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="form.warehouseId ? '编辑仓库' : '新增仓库'"
    width="580px"
    align-center
    :close-on-click-modal="false"
  >
    <el-form label-position="top">
      <el-row :gutter="16">
        <el-col :span="12">
          <el-form-item label="仓库名称" required>
            <el-input v-model="form.warehouseName" maxlength="80" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="仓库类型">
            <el-select
              v-model="form.warehouseType"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择仓库类型"
              style="width: 100%"
            >
              <el-option
                v-for="item in dictOptions.emg_warehouse_type"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="负责人">
            <el-select
              v-model="form.manager"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择或录入负责人"
              style="width: 100%"
              @change="onManagerChange"
            >
              <el-option
                v-for="item in localUserOptions"
                :key="item.userId"
                :label="item.phone ? `${item.nickName}（${item.phone}）` : item.nickName"
                :value="item.nickName"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="联系电话">
            <el-input v-model="form.phone" maxlength="30" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="仓库总面积（㎡）">
            <el-input-number
              v-model="form.area"
              :min="0"
              :precision="2"
              :controls="false"
              placeholder="如 1200.00"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="已用面积（㎡）">
            <el-input-number
              v-model="form.usedArea"
              :min="0"
              :precision="2"
              :controls="false"
              placeholder="如 450.00"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="24">
          <el-form-item label="地址">
            <el-input v-model="form.address" maxlength="200" />
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item label="坐标（仓库为唯一地图锚点，经纬度须成对填写）">
        <el-row :gutter="12" class="coord-row">
          <el-col :span="11">
            <el-input-number
              v-model="form.longitude"
              :min="-180"
              :max="180"
              :precision="6"
              :step="0.001"
              :controls="false"
              placeholder="经度 如 114.514860"
              class="coord-input"
            />
          </el-col>
          <el-col :span="11">
            <el-input-number
              v-model="form.latitude"
              :min="-90"
              :max="90"
              :precision="6"
              :step="0.001"
              :controls="false"
              placeholder="纬度 如 38.042307"
              class="coord-input"
            />
          </el-col>
          <el-col :span="2">
            <el-button link type="primary" @click="clearCoord">清空</el-button>
          </el-col>
        </el-row>
        <div class="coord-actions">
          <el-button size="small" :icon="Location" @click="coordPickerVisible = true">地图选点</el-button>
          <span class="muted">未标注坐标的仓库不上图，仅计入未上图统计</span>
        </div>
      </el-form-item>
      <el-form-item label="启用状态">
        <el-switch
          v-model="form.status"
          :active-value="1"
          :inactive-value="0"
          active-text="启用"
          inactive-text="停用"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submit">保存</el-button>
    </template>
  </el-dialog>

  <WarehouseCoordPicker
    v-model="coordPickerVisible"
    :lng="form.longitude ?? null"
    :lat="form.latitude ?? null"
    :warehouse-name="form.warehouseName"
    @confirm="onCoordConfirm"
  />
</template>

<style scoped>
.coord-row {
  width: 100%;
}

.coord-input {
  width: 100%;
}

.coord-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
}

.muted {
  color: var(--ink-4);
  font-size: 12px;
}
</style>

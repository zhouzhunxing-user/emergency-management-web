<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveVehicle } from '@/api/resource'
import type {
  ResourceWarehouse,
  TransportCompany,
  TransportDriver,
  TransportVehicle,
} from '@/types/resource'
import type { DictOption } from '@/composables/useDictOptions'
import { mountWarehouseOptions, normalizeWarehouseId } from '@/composables/useResourceLedgerWarehouse'

const props = defineProps<{
  vehicle?: TransportVehicle
  allCompanies: TransportCompany[]
  allDrivers: TransportDriver[]
  allWarehouses: ResourceWarehouse[]
  currentOrgId?: number
  vehicleTypeOptions: DictOption[]
  canAudit: boolean
}>()

const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const submitting = ref(false)
const vehicleForm = reactive<Partial<TransportVehicle>>({})
// 记录当前编辑对象原为已审核且操作人具备审核权，保存后后端自动复核保持生效
const editingApproved = ref(false)

function markApprovedEdit(row: { auditStatus?: string | null } | undefined, canAudit: boolean) {
  editingApproved.value = Boolean(row && row.auditStatus === 'APPROVED' && canAudit)
}

function initForm() {
  const row = props.vehicle
  Object.assign(vehicleForm, {
    vehicleId: row?.vehicleId,
    plate: row?.plate || '',
    vehicleType: row?.vehicleType || '',
    capacity: row?.capacity || '',
    companyId: row?.companyId,
    driver: row?.driver || '',
    vehicleStatus: row?.vehicleStatus || 'AVAILABLE',
    location: row?.location || '',
    warehouseId: row?.warehouseId ?? null,
    mileage: row?.mileage ?? 0,
    insuranceExpire: row?.insuranceExpire || '',
    inspectionExpire: row?.inspectionExpire || '',
  })
  markApprovedEdit(row, props.canAudit)
}

watch(visible, (open) => {
  if (open) initForm()
})

/** 车辆驾驶员下拉：已选企业时严格仅展示该企业驾驶员（空则提示可手动录入），未选企业展示全部 */
const vehicleDriverOptions = computed(() => {
  const companyId = vehicleForm.companyId
  if (companyId != null) {
    return props.allDrivers.filter((item) => item.companyId === companyId)
  }
  return props.allDrivers
})

/** 切换企业：当前已选驾驶员不属于新企业时清空，避免跨企业错挂驾驶员 */
function onVehicleCompanyChange(companyId?: number) {
  if (companyId == null || !vehicleForm.driver) return
  const belongs = props.allDrivers.some(
    (item) => item.companyId === companyId && item.driverName === vehicleForm.driver,
  )
  if (!belongs) vehicleForm.driver = ''
}

function warehouseOptions(currentWarehouseId?: number | null) {
  return mountWarehouseOptions(props.allWarehouses, props.currentOrgId, currentWarehouseId)
}

async function submitVehicle() {
  if (!vehicleForm.plate?.trim() || !vehicleForm.vehicleType?.trim()) {
    ElMessage.warning('请填写车牌号和车辆类型')
    return
  }
  submitting.value = true
  try {
    await saveVehicle({ ...vehicleForm, warehouseId: normalizeWarehouseId(vehicleForm.warehouseId) })
    ElMessage.success(
      vehicleForm.vehicleId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '车辆已更新，需重新审核'
        : props.canAudit
          ? '车辆已新建并自动审核生效'
          : '车辆已提交审核',
    )
    visible.value = false
    emit('saved')
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog v-model="visible" :title="vehicleForm.vehicleId ? '编辑车辆' : '新增车辆'" width="580px" align-center>
    <el-form label-position="top">
      <el-row :gutter="12">
        <el-col :span="10"
          ><el-form-item label="车牌号" required><el-input v-model="vehicleForm.plate" /></el-form-item
        ></el-col>
        <el-col :span="14"
          ><el-form-item label="车辆类型" required>
            <el-select
              v-model="vehicleForm.vehicleType"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择车辆类型"
              style="width: 100%"
            >
              <el-option
                v-for="item in vehicleTypeOptions"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="载重/能力"><el-input v-model="vehicleForm.capacity" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="所属企业">
            <el-select
              v-model="vehicleForm.companyId"
              clearable
              style="width: 100%"
              @change="onVehicleCompanyChange"
            >
              <el-option v-for="item in allCompanies" :key="item.companyId" :label="item.companyName" :value="item.companyId" />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="驾驶员">
            <el-select
              v-model="vehicleForm.driver"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择或录入驾驶员"
              :no-data-text="vehicleForm.companyId != null ? '该企业暂无驾驶员，可手动录入' : '暂无驾驶员'"
              style="width: 100%"
            >
              <el-option
                v-for="item in vehicleDriverOptions"
                :key="item.driverId"
                :label="item.driverName"
                :value="item.driverName"
              />
            </el-select>
            <div
              v-if="vehicleForm.companyId != null && !vehicleDriverOptions.length"
              class="muted"
            >
              该企业暂无驾驶员，可手动录入
            </div>
          </el-form-item>
        </el-col>
        <el-col :span="12"
          ><el-form-item label="车辆状态">
            <el-select v-model="vehicleForm.vehicleStatus" style="width: 100%">
              <el-option label="可用" value="AVAILABLE" /><el-option label="在用" value="IN_USE" />
              <el-option label="维修" value="REPAIR" /><el-option label="停用" value="DISABLED" />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="24"
          ><el-form-item label="当前位置"><el-input v-model="vehicleForm.location" /></el-form-item
        ></el-col>
        <el-col :span="24"
          ><el-form-item label="挂载仓库（可选）">
            <el-select
              v-model="vehicleForm.warehouseId"
              clearable
              filterable
              placeholder="选择后将在资源总览地图对应仓库点位展示"
              style="width: 100%"
            >
              <el-option
                v-for="item in warehouseOptions(vehicleForm.warehouseId)"
                :key="item.value"
                :label="item.label"
                :value="item.value"
                :disabled="item.disabled"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="保险到期"
            ><el-date-picker v-model="vehicleForm.insuranceExpire" type="date" value-format="YYYY-MM-DD" style="width: 100%"
          /></el-form-item>
        </el-col>
        <el-col :span="12"
          ><el-form-item label="年检到期"
            ><el-date-picker v-model="vehicleForm.inspectionExpire" type="date" value-format="YYYY-MM-DD" style="width: 100%"
          /></el-form-item>
        </el-col>
      </el-row>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitVehicle">保存</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>

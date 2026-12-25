import { ref } from 'vue'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import {
  deleteCompany,
  deleteDriver,
  deleteVehicle,
  downloadVehicleTemplate,
  exportDrivers,
  exportVehicleCsv,
  importVehicleCsv,
  listCompanies,
  listDrivers,
  listVehicles,
} from '@/api/resource'
import type { TransportCompany, TransportDriver, TransportVehicle } from '@/types/resource'
import { downloadBlob } from '@/utils/download'

export function useResourceLedgerTransport() {
  const companies = ref<TransportCompany[]>([])
  const vehicles = ref<TransportVehicle[]>([])
  const drivers = ref<TransportDriver[]>([])
  // 全量驾驶员：不受运力关键词与审核状态过滤影响，专供车辆驾驶员下拉
  const allDrivers = ref<TransportDriver[]>([])
  const transportKeyword = ref('')
  const transportAudit = ref('')
  // 全量企业：不受运输关键词过滤影响，专供车辆/驾驶员回显与编辑下拉
  const allCompanies = ref<TransportCompany[]>([])
  const companyDialog = ref(false)
  const editingCompany = ref<TransportCompany>()
  const vehicleDialog = ref(false)
  const editingVehicle = ref<TransportVehicle>()
  const driverDialog = ref(false)
  const editingDriver = ref<TransportDriver>()

  function reset() {
    companies.value = []
    allCompanies.value = []
    vehicles.value = []
    drivers.value = []
    allDrivers.value = []
    companyDialog.value = false
    vehicleDialog.value = false
    driverDialog.value = false
    editingCompany.value = undefined
    editingVehicle.value = undefined
    editingDriver.value = undefined
  }

  async function loadTransport() {
    const keyword = transportKeyword.value.trim()
    try {
      const [companyRows, vehicleRows, driverRows, allRows] = await Promise.all([
        listCompanies({ keyword, auditStatus: transportAudit.value }),
        listVehicles({ keyword, auditStatus: transportAudit.value }),
        listDrivers({ keyword, auditStatus: transportAudit.value }),
        listCompanies({}),
      ])
      companies.value = companyRows
      vehicles.value = vehicleRows
      drivers.value = driverRows
      allCompanies.value = allRows
    } catch {
      companies.value = []
      vehicles.value = []
      drivers.value = []
      allCompanies.value = []
    }
  }

  async function loadAllDrivers() {
    try {
      allDrivers.value = await listDrivers({})
    } catch {
      allDrivers.value = []
    }
  }

  async function importVehicleRows(options: UploadRequestOptions) {
    try {
      const count = await importVehicleCsv(options.file)
      ElMessage.success(`已导入 ${count} 辆车，待审核`)
      await loadTransport()
    } catch {
      /* request 层提示 */
    }
  }

  async function downloadVehicleTemplateFile() {
    try {
      saveBlob(await downloadVehicleTemplate(), '车辆导入模板.csv')
    } catch {
      /* request 层提示 */
    }
  }

  async function exportVehicleFile() {
    try {
      saveBlob(await exportVehicleCsv(), '应急运输车辆.csv')
    } catch {
      /* request 层提示 */
    }
  }

  async function exportDriverFile() {
    try {
      saveBlob(await exportDrivers(), '应急运输驾驶员.csv')
    } catch {
      /* request 层提示 */
    }
  }

  function openCompany(row?: TransportCompany) {
    editingCompany.value = row
    companyDialog.value = true
  }

  function openVehicle(row?: TransportVehicle) {
    editingVehicle.value = row
    vehicleDialog.value = true
  }

  function openDriver(row?: TransportDriver) {
    editingDriver.value = row
    driverDialog.value = true
  }

  async function removeCompany(row: TransportCompany) {
    const confirmed = await ElMessageBox.confirm(`确认删除企业「${row.companyName}」？`, '删除企业', {
      type: 'warning',
    }).catch(() => false)
    if (!confirmed) return
    try {
      await deleteCompany(row.companyId)
      ElMessage.success('已删除')
      await loadTransport()
    } catch {
      /* request 层提示 */
    }
  }

  async function removeVehicle(row: TransportVehicle) {
    const confirmed = await ElMessageBox.confirm(`确认删除车辆「${row.plate}」？`, '删除车辆', {
      type: 'warning',
    }).catch(() => false)
    if (!confirmed) return
    try {
      await deleteVehicle(row.vehicleId)
      ElMessage.success('已删除')
      await loadTransport()
    } catch {
      /* request 层提示 */
    }
  }

  async function removeDriver(row: TransportDriver) {
    const confirmed = await ElMessageBox.confirm(`确认删除驾驶员「${row.driverName}」？`, '删除驾驶员', {
      type: 'warning',
    }).catch(() => false)
    if (!confirmed) return
    try {
      await deleteDriver(row.driverId)
      ElMessage.success('已删除')
      await Promise.all([loadTransport(), loadAllDrivers()])
    } catch {
      /* request 层提示 */
    }
  }

  function saveBlob(blob: globalThis.Blob, fileName: string) {
    downloadBlob(blob, fileName)
  }

  return {
    companies,
    vehicles,
    drivers,
    allDrivers,
    transportKeyword,
    transportAudit,
    allCompanies,
    companyDialog,
    editingCompany,
    vehicleDialog,
    editingVehicle,
    driverDialog,
    editingDriver,
    reset,
    loadTransport,
    loadAllDrivers,
    importVehicleRows,
    downloadVehicleTemplateFile,
    exportVehicleFile,
    exportDriverFile,
    openCompany,
    openVehicle,
    openDriver,
    removeCompany,
    removeVehicle,
    removeDriver,
  }
}

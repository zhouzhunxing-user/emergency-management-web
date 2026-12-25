import { ref } from 'vue'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import {
  acceptRescueTask,
  cancelRescueTask,
  completeRescueTask,
  deleteRescueStaff,
  deleteRescueTeam,
  downloadStaffTemplate,
  exportStaffCsv,
  importStaffCsv,
  listRescueStaff,
  listRescueTasks,
  listRescueTeams,
} from '@/api/resource'
import type { RescueStaff, RescueTask, RescueTeam } from '@/types/resource'
import { downloadBlob } from '@/utils/download'

export function useResourceLedgerStaff() {
  const teams = ref<RescueTeam[]>([])
  // 全量队伍：不受队伍页签搜索/审核状态过滤影响，专供人员表单所属队伍下拉与名称回显
  const allTeams = ref<RescueTeam[]>([])
  const teamKeyword = ref('')
  const teamAudit = ref('')
  const teamDialog = ref(false)
  const editingTeam = ref<RescueTeam>()
  const staff = ref<RescueStaff[]>([])
  // 全量人员：不受人员页签搜索与审核状态过滤影响，专供队长等表单下拉
  const allStaff = ref<RescueStaff[]>([])
  const staffKeyword = ref('')
  const staffCert = ref('')
  const staffAudit = ref('')
  const staffDialog = ref(false)
  const editingStaff = ref<RescueStaff>()
  const certDrawer = ref(false)
  const certStaff = ref<RescueStaff>()
  const tasks = ref<RescueTask[]>([])
  const taskDialog = ref(false)

  function reset() {
    teams.value = []
    allTeams.value = []
    staff.value = []
    allStaff.value = []
    tasks.value = []
    certStaff.value = undefined
    teamDialog.value = false
    staffDialog.value = false
    certDrawer.value = false
    taskDialog.value = false
    editingTeam.value = undefined
    editingStaff.value = undefined
  }

  async function loadTeams() {
    try {
      teams.value = await listRescueTeams({
        keyword: teamKeyword.value.trim(),
        auditStatus: teamAudit.value,
      })
    } catch {
      teams.value = []
    }
  }

  async function loadAllTeams() {
    try {
      allTeams.value = await listRescueTeams({})
    } catch {
      allTeams.value = []
    }
  }

  async function loadStaff() {
    try {
      staff.value = await listRescueStaff({
        keyword: staffKeyword.value.trim(),
        certState: staffCert.value,
        auditStatus: staffAudit.value,
      })
    } catch {
      staff.value = []
    }
  }

  async function loadAllStaff() {
    try {
      allStaff.value = await listRescueStaff({})
    } catch {
      allStaff.value = []
    }
  }

  async function importStaffRows(options: UploadRequestOptions) {
    try {
      const count = await importStaffCsv(options.file)
      ElMessage.success(`已导入 ${count} 名人员，待审核`)
      await Promise.all([loadStaff(), loadAllStaff()])
    } catch {
      /* request 层提示 */
    }
  }

  async function downloadStaffTemplateFile() {
    try {
      saveBlob(await downloadStaffTemplate(), '人员导入模板.csv')
    } catch {
      /* request 层提示 */
    }
  }

  async function exportStaffFile() {
    try {
      saveBlob(await exportStaffCsv(), '应急人员.csv')
    } catch {
      /* request 层提示 */
    }
  }

  async function loadTasks() {
    try {
      tasks.value = await listRescueTasks()
    } catch {
      tasks.value = []
    }
  }

  function openTeam(row?: RescueTeam) {
    editingTeam.value = row
    teamDialog.value = true
  }

  function openStaff(row?: RescueStaff) {
    editingStaff.value = row
    staffDialog.value = true
  }

  async function removeTeam(row: RescueTeam) {
    const confirmed = await ElMessageBox.confirm(`确认删除「${row.teamName}」？`, '删除队伍', {
      type: 'warning',
    }).catch(() => false)
    if (!confirmed) return
    try {
      await deleteRescueTeam(row.teamId)
      ElMessage.success('已删除')
      await Promise.all([loadTeams(), loadAllTeams()])
    } catch {
      /* request 层提示 */
    }
  }

  async function removeStaff(row: RescueStaff) {
    const confirmed = await ElMessageBox.confirm(`确认删除人员「${row.staffName}」？`, '删除人员', {
      type: 'warning',
    }).catch(() => false)
    if (!confirmed) return
    try {
      await deleteRescueStaff(row.staffId)
      ElMessage.success('已删除')
      await Promise.all([loadStaff(), loadAllStaff()])
    } catch {
      /* request 层提示 */
    }
  }

  async function openCerts(row: RescueStaff) {
    certStaff.value = row
    certDrawer.value = true
  }

  function openTask() {
    taskDialog.value = true
  }

  async function acceptTask(row: RescueTask) {
    try {
      await acceptRescueTask(row.taskId)
      ElMessage.success('已接受任务')
      await Promise.all([loadTasks(), loadStaff(), loadAllStaff()])
    } catch {
      /* request 层提示 */
    }
  }

  async function completeTask(row: RescueTask) {
    try {
      await completeRescueTask(row.taskId)
      ElMessage.success('任务已完成')
      await Promise.all([loadTasks(), loadStaff(), loadAllStaff()])
    } catch {
      /* request 层提示 */
    }
  }

  async function cancelTask(row: RescueTask) {
    const confirmed = await ElMessageBox.confirm(
      `确认取消任务「${row.title}」？取消后将释放人员占用。`,
      '取消任务',
      {
        type: 'warning',
      },
    ).catch(() => false)
    if (!confirmed) return
    try {
      await cancelRescueTask(row.taskId)
      ElMessage.success('任务已取消，人员已释放')
      await Promise.all([loadTasks(), loadStaff(), loadAllStaff()])
    } catch {
      /* request 层提示 */
    }
  }

  function saveBlob(blob: globalThis.Blob, fileName: string) {
    downloadBlob(blob, fileName)
  }

  return {
    teams,
    allTeams,
    teamKeyword,
    teamAudit,
    teamDialog,
    editingTeam,
    staff,
    allStaff,
    staffKeyword,
    staffCert,
    staffAudit,
    staffDialog,
    editingStaff,
    certDrawer,
    certStaff,
    tasks,
    taskDialog,
    reset,
    loadTeams,
    loadAllTeams,
    loadStaff,
    loadAllStaff,
    importStaffRows,
    downloadStaffTemplateFile,
    exportStaffFile,
    loadTasks,
    openTeam,
    openStaff,
    removeTeam,
    removeStaff,
    openCerts,
    openTask,
    acceptTask,
    completeTask,
    cancelTask,
  }
}

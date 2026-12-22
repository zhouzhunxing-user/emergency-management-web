export type AuditStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export interface ResourceCategory {
  categoryId: number
  orgId: number
  categoryName: string
  description: string | null
  unitHint: string | null
  techSupport?: number
  sortOrder: number
  status: number
}

export interface ResourceWarehouse {
  warehouseId: number
  orgId: number
  warehouseName: string
  warehouseType: string | null
  address: string | null
  longitude: number | null
  latitude: number | null
  area: number | null
  usedArea: number | null
  manager: string | null
  phone: string | null
  iotStatus: string
  lastSync: string | null
  status: number
}

export interface ResourceMaterial {
  materialId: number
  orgId: number
  categoryId: number
  materialName: string
  spec: string | null
  unit: string
  quantity: number
  warnThreshold: number
  warehouseId: number | null
  location: string | null
  ownerName: string | null
  ownerPhone: string | null
  batchNo: string | null
  refPrice: number | null
  dataSource: string
  returnable: number
  monthUse: number
  status: number
  categoryName?: string
  warehouseName?: string
  orgName?: string
  warn?: boolean
  /** 以下为可选生命周期与调拨约束字段（未填写为 null / 不生效） */
  productionDate?: string | null
  expireDate?: string | null
  expireWarnDays?: number | null
  expireState?: 'NONE' | 'VALID' | 'EXPIRING' | 'EXPIRED'
  expireDaysLeft?: number | null
  selfReserveQty?: number | null
  transferableQty?: number
}

export interface ResourceStockMove {
  moveId: number
  orgId: number
  moveNo: string
  moveType: 'IN' | 'OUT' | 'CHECK'
  materialId: number
  quantity: number
  batchNo: string | null
  warehouseId: number | null
  eventId?: number | null
  eventNo?: string | null
  eventTitle?: string | null
  supplier: string | null
  operator: string | null
  applicantId?: number | null
  moveTime: string | null
  status: string
  note: string | null
  attachmentName: string | null
  materialName?: string
  unit?: string
  warehouseName?: string
}

export interface ResourceTransfer {
  transferId: number
  orgId: number
  fromOrgId?: number
  toOrgId?: number
  fromOrgName?: string
  toOrgName?: string
  /** 调拨场景：本机构内 / 跨机构调出 / 跨机构调入 / 上级只读视图跨机构 */
  transferScope?: 'INTERNAL' | 'CROSS_OUT' | 'CROSS_IN' | 'CROSS'
  toMaterialId?: number | null
  eventId?: number | null
  eventNo?: string | null
  eventTitle?: string | null
  transferNo: string
  materialId: number
  /** 调出仓库ID与名称，用于双行展示调出位置 */
  fromWarehouseId?: number | null
  fromWarehouseName?: string | null
  /** 目标去向类型：WAREHOUSE-调入仓库 / LOCATION-具体地点 */
  targetType?: 'WAREHOUSE' | 'LOCATION'
  quantity: number
  fromLocation: string | null
  toLocation: string
  receiveWarehouseId?: number | null
  receiveWarehouseName?: string | null
  receiveLocation?: string | null
  reason: string | null
  priority: string
  applicant: string | null
  applicantId?: number | null
  approver: string | null
  status: string
  planTime: string | null
  logistics: string | null
  cost: number | null
  outTime: string | null
  signTime: string | null
  returnTime: string | null
  rejectReason: string | null
  exceptionNote?: string | null
  materialName?: string
  unit?: string
  returnable?: number
}

export interface ResourceStockCheck {
  checkId: number
  orgId: number
  checkNo: string
  warehouseId: number
  checkDate: string
  checkMethod?: string
  checker: string | null
  assignee?: string | null
  status: string
  approver: string | null
  approvedAt: string | null
  note: string | null
  warehouseName?: string
  itemCount?: number
  diffCount?: number
}

export interface ResourceStockCheckItem {
  itemId: number
  checkId: number
  materialId: number
  materialName: string
  bookQty: number
  realQty: number
  diffQty: number
  unit: string | null
}

export interface EmergencyOrg {
  emergencyOrgId: number
  orgId: number
  /** 挂载仓库ID：资源总览地图的唯一空间坐标锚点 */
  warehouseId?: number | null
  /** 挂载仓库名称（列表回填） */
  warehouseName?: string | null
  orgName: string
  orgType: string
  creditCode: string | null
  address: string | null
  longitude: number | null
  latitude: number | null
  phone: string | null
  leader: string | null
  leaderTitle: string | null
  duties: string | null
  coverage: string | null
  eventTypes: string | null
  staffCount: number
  auditStatus: AuditStatus
  auditRemark: string | null
  dataSource: string
}

export interface EmergencyOrgLink {
  linkId: number
  orgId: number
  fromOrgId: number
  toOrgId: number
  linkName: string
  triggerCondition: string | null
  actionDesc: string | null
  enabled: number
  fromName?: string
  toName?: string
}

export interface RescueTeam {
  teamId: number
  orgId: number
  /** 挂载仓库ID：资源总览地图的唯一空间坐标锚点 */
  warehouseId?: number | null
  /** 挂载仓库名称（列表回填） */
  warehouseName?: string | null
  teamName: string
  teamType: string
  peopleCount: number
  leader: string | null
  phone: string | null
  location: string | null
  longitude: number | null
  latitude: number | null
  eventTypes: string | null
  equipment: string | null
  expertNames: string | null
  techLevel: string | null
  teamStatus: string
  auditStatus: AuditStatus
  auditRemark?: string | null
  emergencyOrgId?: number | null
  emergencyOrgName?: string | null
}

export interface RescueStaff {
  staffId: number
  orgId: number
  teamId: number | null
  staffName: string
  idCard: string | null
  gender: string | null
  birthMonth: string | null
  phone: string | null
  post: string | null
  staffStatus: string
  leaveEndDate?: string | null
  leaveActive?: boolean
  taskBusy?: number
  auditStatus: AuditStatus
  auditRemark?: string | null
  teamName?: string
  certState?: string
  /** 今日值守可用性提示：值守请假中 / 今日值班 / 今日轮休 / 可用 */
  dutyAvailabilityHint?: string | null
  certs?: StaffCert[]
}

export interface StaffCert {
  certId: number
  orgId: number
  staffId: number
  certName: string
  certNo: string | null
  issuedDate: string | null
  expireDate: string | null
  issuer: string | null
  state?: string
  daysLeft?: number | null
  warnDays?: number | null
}

export interface RescueTask {
  taskId: number
  orgId: number
  eventType: string
  title: string
  staffId: number | null
  teamId: number | null
  post: string | null
  taskStatus: string
  source: string
  staffName?: string
  teamName?: string
  createTime?: string
}

export interface EmergencyExpert {
  expertId: number
  orgId: number
  /** 挂载仓库ID：资源总览地图的唯一空间坐标锚点 */
  warehouseId?: number | null
  /** 挂载仓库名称（列表回填） */
  warehouseName?: string | null
  expertName: string
  unit: string | null
  birthMonth: string | null
  gender: string | null
  title: string | null
  post: string | null
  phone: string | null
  address: string | null
  field: string | null
  specialties: string | null
  auditStatus: AuditStatus
  auditRemark?: string | null
  dataSource: string
}

export interface TransportCompany {
  companyId: number
  orgId: number
  companyName: string
  creditCode: string | null
  companyType: string | null
  routes: string | null
  contact: string | null
  phone: string | null
  address: string | null
  longitude: number | null
  latitude: number | null
  vehicleCount: number
  driverCount: number
  auditStatus: AuditStatus
  auditNote: string | null
}

export interface TransportVehicle {
  vehicleId: number
  orgId: number
  /** 挂载仓库ID：资源总览地图的唯一空间坐标锚点 */
  warehouseId?: number | null
  /** 挂载仓库名称（列表回填） */
  warehouseName?: string | null
  plate: string
  vehicleType: string
  capacity: string | null
  companyId: number | null
  driver: string | null
  vehicleStatus: string
  auditStatus: AuditStatus
  auditRemark?: string | null
  location: string | null
  longitude: number | null
  latitude: number | null
  mileage: number | null
  insuranceExpire: string | null
  inspectionExpire: string | null
}

export interface TransportDriver {
  driverId: number
  orgId: number
  driverName: string
  companyId: number | null
  phone: string | null
  licenseType: string | null
  skillType: string | null
  licenseNo: string | null
  licenseExpire: string | null
  driverStatus: string
  auditStatus: AuditStatus
  auditRemark?: string | null
  trips: number
}

export interface KnowledgeDoc {
  docId: number
  orgId: number
  title: string
  category: string
  tags: string | null
  version: string
  ownerName: string | null
  docStatus: string
  shared: number
  summary: string | null
  content: string | null
  dataSource: string
  downloads: number
  reviewer: string | null
  reviewNote: string | null
  publishTime: string | null
  updateTime?: string
  publishNow?: boolean
}

export interface KnowledgeVersion {
  versionId: number
  docId: number
  version: string
  changeNote: string | null
  operator: string | null
  versionStatus: string | null
  createTime?: string
}

export interface ResourceShareRule {
  ruleId: number
  orgId: number
  ruleName: string
  target: string | null
  categories: string | null
  shareMode: string
  enabled: number
  note: string | null
}

export interface ResourceShareRecord {
  recordId: number
  orgId: number
  target: string
  targetOrgId?: number | null
  channel: string | null
  shareMode: string | null
  scope: string | null
  materialIds?: string | null
  format: string | null
  shareTime: string | null
  recordStatus: string
  operator: string | null
  ackTime: string | null
  orgName?: string | null
}

export interface ResourceAttachment {
  attachmentId: number
  bizType: string
  bizId: number
  fileName: string
  fileSize: number
  contentType: string | null
  uploaderName?: string | null
  /** 后端按「本人上传或具备该业务类型管理权限」计算，控制删除按钮显隐 */
  canDelete?: boolean
  createTime: string
}

export interface CommonAttachment {
  attachmentId: number
  bizType: string
  bizId: number
  fileName: string
  fileSize: number
  contentType: string | null
  category: string | null
  uploadUserName: string | null
  createTime: string
}

export interface ResourceTransferLog {
  logId: number
  transferId: number
  action: string
  operator: string | null
  remark: string | null
  createTime: string
}

export interface ResourceSetting {
  settingId?: number
  orgId?: number
  certWarnDays: number
  checkCycle: 'NONE' | 'MONTHLY' | 'QUARTERLY'
  lastCheckDate?: string | null
}

export interface ResourceTemplate {
  templateId: number
  orgId: number
  templateType: 'NOTICE' | 'IMPORT' | 'PLAN' | 'REPORT'
  templateCode: string
  templateName: string
  titleTemplate: string | null
  contentTemplate: string | null
  headers: string | null
  description: string | null
  enabled: number
}

/** 仓库五类挂载资源计数 */
export interface WarehouseResourceCounts {
  material: number
  materialWarn: number
  org: number
  team: number
  vehicle: number
  expert: number
  /** 五类挂载资源合计 */
  total: number
}

export interface WarehouseMaterialItem {
  id: number
  name: string
  categoryName: string | null
  spec: string | null
  quantity: number | null
  warnThreshold: number | null
  unit: string | null
  location: string | null
  warn: boolean
}

export interface WarehouseOrgItem {
  id: number
  name: string
  type: string | null
  leader: string | null
  phone: string | null
  staffCount: number | null
}

export interface WarehouseTeamItem {
  id: number
  name: string
  type: string | null
  leader: string | null
  phone: string | null
  peopleCount: number | null
  status: string | null
  location: string | null
}

export interface WarehouseVehicleItem {
  id: number
  plate: string
  type: string | null
  capacity: string | null
  driver: string | null
  status: string | null
  location: string | null
}

export interface WarehouseExpertItem {
  id: number
  name: string
  unit: string | null
  title: string | null
  field: string | null
  phone: string | null
}

/** 单仓库五类挂载资源明细 */
export interface WarehouseResourceItems {
  materials: WarehouseMaterialItem[]
  orgs: WarehouseOrgItem[]
  teams: WarehouseTeamItem[]
  vehicles: WarehouseVehicleItem[]
  experts: WarehouseExpertItem[]
}

/** 资源总览地图仓库聚合锚点 */
export interface WarehouseMapHub {
  warehouseId: number
  warehouseName: string
  warehouseType: string | null
  orgId: number
  orgName: string
  address: string | null
  manager: string | null
  phone: string | null
  iotStatus: string
  iotStatusLabel: string
  lastSync: string | null
  lng: number
  lat: number
  /** 仓库物联告警或仓内物资库存预警 */
  warn: boolean
  counts: WarehouseResourceCounts
  items: WarehouseResourceItems
}

/** 图层合计：有坐标仓库数与已挂入仓库的五类资源条数 */
export interface ResourceLayerTotals {
  warehouse: number
  material: number
  org: number
  team: number
  vehicle: number
  expert: number
}

/** 未上图统计：启用但无坐标的仓库数与未挂载/挂载失效的五类资源条数 */
export interface ResourceUnmountedTotals {
  warehouseWithoutCoord: number
  material: number
  org: number
  team: number
  vehicle: number
  expert: number
  /** 五类未上图资源合计，不含 warehouseWithoutCoord */
  total: number
}

/** 资源总览地图聚合响应 */
export interface ResourceDistributionResponse {
  warehouses: WarehouseMapHub[]
  layerTotals: ResourceLayerTotals
  unmounted: ResourceUnmountedTotals
}

export interface ResourceSummary {
  kpi: Record<string, number>
  todo: Record<string, number>
  certWarnDays?: number
  categories: {
    categoryId: number
    categoryName: string
    materialCount: number
    totalQuantity: number
  }[]
  warehouses: {
    warehouseId: number
    warehouseName: string
    orgName: string
    address: string | null
    iotStatus: string
    iotStatusLabel: string
    lastSync: string | null
    longitude: number | null
    latitude: number | null
  }[]
}

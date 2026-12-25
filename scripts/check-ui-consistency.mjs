import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import console from 'node:console'

const ROOT = process.cwd()
const SRC = path.join(ROOT, 'src')
const STYLES_DIR = path.join(SRC, 'styles')
const VIEWS_DIR = path.join(SRC, 'views')

function walk(dir, exts) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue
      out.push(...walk(full, exts))
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      if (entry.name.endsWith('.test.ts') || entry.name.endsWith('.spec.ts')) continue
      out.push(full)
    }
  }
  return out.sort()
}

function rel(file) {
  return path.relative(ROOT, file).replace(/\\/g, '/')
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length
}

function isPreview(file) {
  return rel(file).startsWith('src/views/preview/')
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
}

function normalizeSelector(sel) {
  return sel.replace(/\s+/g, ' ').trim()
}

function collectTopLevelSelectors(css) {
  const cleaned = stripCssComments(css)
  const results = []
  let i = 0
  let depth = 0
  let bufStart = 0
  let inAtRuleSkip = false
  let skipDepth = 0

  while (i < cleaned.length) {
    const ch = cleaned[i]
    if (ch === '{') {
      if (inAtRuleSkip) {
        skipDepth++
      } else if (depth === 0) {
        const header = cleaned.slice(bufStart, i).trim()
        if (header.startsWith('@')) {
          inAtRuleSkip = true
          skipDepth = 1
        } else if (header) {
          results.push({ selector: normalizeSelector(header), line: lineOf(cleaned, bufStart + header.search(/\S|$/)) })
          depth = 1
        }
      } else {
        depth++
      }
      bufStart = i + 1
    } else if (ch === '}') {
      if (inAtRuleSkip) {
        skipDepth--
        if (skipDepth === 0) inAtRuleSkip = false
      } else if (depth > 0) {
        depth--
      }
      bufStart = i + 1
    } else if (ch === ';' && depth === 0 && !inAtRuleSkip) {
      bufStart = i + 1
    }
    i++
  }
  return results
}

const checks = []
function addCheck(name, violations) {
  checks.push({ name, violations })
}

/* Rule 1: CSS 分层防重复（src/styles/*.css 顶层选择器严格唯一） */
{
  const violations = []
  const seen = new Map()
  const cssFiles = walk(STYLES_DIR, ['.css'])
  for (const file of cssFiles) {
    const text = fs.readFileSync(file, 'utf8')
    for (const { selector, line } of collectTopLevelSelectors(text)) {
      const prev = seen.get(selector)
      if (prev) {
        violations.push(`${rel(file)}:${line} 重复选择器 "${selector}"（首次定义于 ${prev}）`)
      } else {
        seen.set(selector, `${rel(file)}:${line}`)
      }
    }
  }
  addCheck('Rule 1: CSS 分层零重复顶层选择器', violations)
}

/* Rule 2: 禁用历史旧蓝色值 */
{
  const violations = []
  const oldColorRe = /(#1677ff|#1487fe|#0958d9|22[\s,]+119[\s,]+255|20[\s,]+135[\s,]+254)/gi
  for (const file of walk(SRC, ['.vue', '.ts', '.css'])) {
    const text = fs.readFileSync(file, 'utf8')
    for (const m of text.matchAll(oldColorRe)) {
      violations.push(`${rel(file)}:${lineOf(text, m.index ?? 0)} 残留旧色值 "${m[0]}"`)
    }
  }
  addCheck('Rule 2: 全站零残留历史旧蓝', violations)
}

/* Rule 3: 禁止页面私自篡改表格表头/单元格高度 */
{
  const violations = []
  const badDeepRe = /:deep\([^)]*\.el-table\s+(th|td)\.el-table__cell[^)]*\)/g
  for (const file of walk(VIEWS_DIR, ['.vue'])) {
    if (isPreview(file)) continue
    const text = fs.readFileSync(file, 'utf8')
    const styleMatch = text.match(/<style[^>]*>([\s\S]*?)<\/style>/)
    if (!styleMatch) continue
    const styleOffset = styleMatch.index ?? 0
    for (const m of styleMatch[1].matchAll(badDeepRe)) {
      violations.push(`${rel(file)}:${lineOf(text, styleOffset + (m.index ?? 0))} 私自覆盖表格单元样式 "${m[0]}"`)
    }
  }
  addCheck('Rule 3: 禁止页面私自覆盖全局表格单元格样式', violations)
}

/* Rule 4: AppPageHeader #tabs 必须统一使用 <el-radio-group> */
{
  const violations = []
  for (const file of walk(VIEWS_DIR, ['.vue'])) {
    if (isPreview(file)) continue
    const text = fs.readFileSync(file, 'utf8')
    for (const headerMatch of text.matchAll(/<AppPageHeader\b[\s\S]*?<\/AppPageHeader>/g)) {
      const header = headerMatch[0]
      const tabsMatch = header.match(/<template\s+#tabs>([\s\S]*?)<\/template>/)
      if (!tabsMatch) continue
      const tabsContent = tabsMatch[1]
      const absPos = (headerMatch.index ?? 0) + (tabsMatch.index ?? 0)
      if (/<el-tabs\b/.test(tabsContent)) {
        violations.push(`${rel(file)}:${lineOf(text, absPos)} AppPageHeader #tabs 禁止使用 <el-tabs>`)
      } else if (!/<el-radio-group\b/.test(tabsContent)) {
        violations.push(`${rel(file)}:${lineOf(text, absPos)} AppPageHeader #tabs 必须使用 <el-radio-group>`)
      }
    }
  }
  addCheck('Rule 4: 页头一级页签统一为 el-radio-group', violations)
}

/* Rule 5: 查询按钮统一为 primary + :icon="Search" + 非 plain */
{
  const violations = []
  for (const file of walk(VIEWS_DIR, ['.vue'])) {
    if (isPreview(file)) continue
    const text = fs.readFileSync(file, 'utf8')
    for (const m of text.matchAll(/<el-button\b([^>]*[^/])>([\s\S]*?)<\/el-button>/g)) {
      const attrs = m[1]
      const inner = m[2].replace(/<[^>]+>/g, '').trim()
      if (inner !== '查询') continue
      const ln = lineOf(text, m.index ?? 0)
      const issues = []
      if (!/type\s*=\s*["']primary["']/.test(attrs)) issues.push('缺少 type="primary"')
      if (!/:icon\s*=\s*["']Search["']/.test(attrs)) issues.push('缺少 :icon="Search"')
      if (/\bplain\b/.test(attrs)) issues.push('不应包含 plain')
      if (issues.length) {
        violations.push(`${rel(file)}:${ln} 查询按钮不规范（${issues.join('、')}）`)
      }
    }
  }
  addCheck('Rule 5: 查询按钮统一 primary + Search 图标', violations)
}

/* Rule 6: 表格规范（无 stripe/border；操作列 align="right"；状态/审核列 align="center"） */
{
  const violations = []
  const centerLabels = new Set(['状态', '审核', '审核状态', '审批状态'])
  for (const file of walk(VIEWS_DIR, ['.vue'])) {
    if (isPreview(file)) continue
    const text = fs.readFileSync(file, 'utf8')
    for (const m of text.matchAll(/<el-table\b([^>]*)>/g)) {
      const attrs = m[1]
      const ln = lineOf(text, m.index ?? 0)
      if (/\bstripe\b/.test(attrs)) {
        violations.push(`${rel(file)}:${ln} <el-table> 禁止使用 stripe`)
      }
      if (/\bborder\b/.test(attrs)) {
        violations.push(`${rel(file)}:${ln} <el-table> 禁止使用 border`)
      }
    }
    for (const m of text.matchAll(/<el-table-column\b([^>]*)>/g)) {
      const attrs = m[1]
      const labelMatch = attrs.match(/\blabel\s*=\s*["']([^"']+)["']/)
      if (!labelMatch) continue
      const label = labelMatch[1].trim()
      const ln = lineOf(text, m.index ?? 0)
      if (label === '操作' && !/align\s*=\s*["']right["']/.test(attrs)) {
        violations.push(`${rel(file)}:${ln} 「操作」列缺少 align="right"`)
      }
      if (centerLabels.has(label) && !/align\s*=\s*["']center["']/.test(attrs)) {
        violations.push(`${rel(file)}:${ln} 「${label}」列缺少 align="center"`)
      }
    }
  }
  addCheck('Rule 6: 表格无竖线斑马纹且操作/状态列对齐统一', violations)
}

/* Rule 7: AppKpiStrip 统一 compact */
{
  const violations = []
  for (const file of walk(VIEWS_DIR, ['.vue'])) {
    if (isPreview(file)) continue
    const text = fs.readFileSync(file, 'utf8')
    for (const m of text.matchAll(/<AppKpiStrip\b([^>]*)>/g)) {
      const attrs = m[1]
      if (!/\bcompact\b/.test(attrs)) {
        violations.push(`${rel(file)}:${lineOf(text, m.index ?? 0)} <AppKpiStrip> 缺少 compact 属性`)
      }
    }
  }
  addCheck('Rule 7: AppKpiStrip 统一启用 compact', violations)
}

/* Rule 8: 禁止在 AppPageHeader #meta 中放置交互按钮或自绘胶囊 */
{
  const violations = []
  for (const file of walk(VIEWS_DIR, ['.vue'])) {
    if (isPreview(file)) continue
    const text = fs.readFileSync(file, 'utf8')
    for (const headerMatch of text.matchAll(/<AppPageHeader\b[\s\S]*?<\/AppPageHeader>/g)) {
      const header = headerMatch[0]
      const metaMatch = header.match(/<template\s+#meta>([\s\S]*?)<\/template>/)
      if (!metaMatch) continue
      const metaContent = metaMatch[1]
      const absPos = (headerMatch.index ?? 0) + (metaMatch.index ?? 0)
      if (/<(el-)?button\b/.test(metaContent)) {
        violations.push(
          `${rel(file)}:${lineOf(text, absPos)} AppPageHeader #meta 禁止放置交互按钮/自绘胶囊，请统一迁入 #tabs 使用 <el-radio-group>`,
        )
      }
    }
  }
  addCheck('Rule 8: 页头 #meta 禁止放置交互按钮或自绘胶囊', violations)
}

/* Rule 9: 表格操作列禁止手写原生 <button> */
{
  const violations = []
  for (const file of walk(VIEWS_DIR, ['.vue'])) {
    if (isPreview(file)) continue
    const text = fs.readFileSync(file, 'utf8')
    for (const colMatch of text.matchAll(
      /<el-table-column\b[^>]*\blabel\s*=\s*["']操作["'][^>]*>([\s\S]*?)<\/el-table-column>/g,
    )) {
      const inner = colMatch[1]
      if (/<button\b/.test(inner)) {
        violations.push(
          `${rel(file)}:${lineOf(text, colMatch.index ?? 0)} 表格「操作」列禁止手写原生 <button>，请使用 <el-button link>`,
        )
      }
    }
  }
  addCheck('Rule 9: 表格操作列禁止手写原生 <button>', violations)
}

/* Rule 10: 业务视图禁止使用原生表单输入标签（file 输入除外） */
{
  const violations = []
  for (const file of walk(VIEWS_DIR, ['.vue'])) {
    if (isPreview(file)) continue
    const text = fs.readFileSync(file, 'utf8')
    const tplMatch = text.match(/<template>([\s\S]*?)<\/template>/)
    if (!tplMatch) continue
    const tpl = tplMatch[1]
    const tplOffset = tplMatch.index ?? 0
    for (const m of tpl.matchAll(/<(input|select|textarea)\b[^>]*>/g)) {
      const tag = m[0]
      if (m[1] === 'input' && /type\s*=\s*["']file["']/.test(tag)) continue
      violations.push(
        `${rel(file)}:${lineOf(text, tplOffset + (m.index ?? 0))} 禁止使用原生 <${m[1]}>，请统一使用 Element Plus 表单组件`,
      )
    }
  }
  addCheck('Rule 10: 业务视图禁止使用原生表单输入标签', violations)
}

/* Rule 11: 禁止页面私自覆盖全局 .el-button 高度/内边距 */
{
  const violations = []
  for (const file of walk(VIEWS_DIR, ['.vue'])) {
    if (isPreview(file)) continue
    const text = fs.readFileSync(file, 'utf8')
    const styleMatch = text.match(/<style[^>]*>([\s\S]*?)<\/style>/)
    if (!styleMatch) continue
    const styleOffset = styleMatch.index ?? 0
    for (const bm of styleMatch[1].matchAll(/([^{}]*:deep\(\.el-button\)[^{]*)\{([^}]*)\}/g)) {
      if (/\b(height|padding)\s*:/.test(bm[2])) {
        violations.push(
          `${rel(file)}:${lineOf(text, styleOffset + (bm.index ?? 0))} 禁止页面私自覆盖 .el-button 高度或内边距 "${bm[1].trim()}"`,
        )
      }
    }
  }
  addCheck('Rule 11: 禁止页面私自覆盖全局按钮高度或内边距', violations)
}

let failed = 0
for (const c of checks) {
  if (c.violations.length === 0) {
    console.log(`PASS  ${c.name}`)
  } else {
    failed++
    console.log(`FAIL  ${c.name} (${c.violations.length})`)
    for (const v of c.violations) {
      console.log(`  - ${v}`)
    }
  }
}

if (failed > 0) {
  console.error(`\nUI consistency check failed: ${failed}/${checks.length} rules violated.`)
  process.exit(1)
}
console.log(`\nUI consistency check passed: ${checks.length}/${checks.length} rules.`)

/**
 * 多值文本字段（逗号/顿号分隔）统一拆分与拼接工具。
 * 资源台账事件类别、专家名单、技能分类、共享规则对象/分类等多选字段统一复用。
 */
export function splitMultiValue(raw?: string | null): string[] {
  if (!raw) return []
  return raw
    .split(/[,，、]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

export function joinMultiValue(values?: string[] | null, sep = ','): string {
  if (!values?.length) return ''
  const result: string[] = []
  const seen = new Set<string>()
  for (const value of values) {
    const text = (value ?? '').trim()
    if (!text || seen.has(text)) continue
    seen.add(text)
    result.push(text)
  }
  return result.join(sep)
}

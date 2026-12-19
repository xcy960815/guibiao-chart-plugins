import type { SankeySeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig } from '../../src/sdk-types'

export type PluginConfig = { showLabel?: boolean }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount, chartName) =>
  measureCount !== 1 || dimensionCount !== 2 ? `${chartName}需要两个分组和一个值` : ''

/**
 * 渲染桑基图。
 * 第一个分组是来源，第二个分组是去向，第一个值字段是流量。同名节点合并，来源与去向相同的行跳过。
 * @param {ChartRenderConfig} config - 图表配置
 * @param {PluginConfig} chartConfig - 桑基图特有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；缺少两个分组、值字段、数据或有效连线时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { format, resolveFieldDisplayName, chartTitleOption, formatChartValue, resolveChartColors } = sdk
  const { showLabel = true } = chartConfig
  const sourceField = config.xAxisFields[0]
  const targetField = config.xAxisFields[1]
  const valueFieldOption = config.yAxisFields[0]
  const sourceName = sourceField?.columnName
  const targetName = targetField?.columnName
  const valueField = valueFieldOption?.columnName
  if (!sourceName || !targetName || !valueField || !config.data || config.data.length === 0) return null

  const valueDisplayName = resolveFieldDisplayName(valueFieldOption)
  const displayFormat = valueFieldOption.measureRule?.displayFormat
  const nodeNames = new Set<string>()
  const linkValues = new Map<string, number>()

  for (const item of config.data) {
    const source = String(item[sourceName] ?? '')
    const target = String(item[targetName] ?? '')
    if (!source || !target || source === target) continue
    nodeNames.add(source)
    nodeNames.add(target)
    const key = `${source}\0${target}`
    linkValues.set(key, (linkValues.get(key) || 0) + Number(item[valueField] || 0))
  }

  if (nodeNames.size === 0 || linkValues.size === 0) return null

  const seriesOption: SankeySeriesOption = {
    type: 'sankey',
    data: Array.from(nodeNames).map((name) => ({ name })),
    links: Array.from(linkValues.entries()).map(([key, value]) => {
      const [source, target] = key.split('\0')
      return { source, target, value }
    }),
    emphasis: { focus: 'adjacency' },
    lineStyle: { color: 'gradient', curveness: 0.5 },
    label: { show: showLabel },
    left: 24,
    right: 120,
    top: 48,
    bottom: 24
  }

  const tooltipFormatter = (params: CallbackDataParams | CallbackDataParams[]) => {
    const param = Array.isArray(params) ? params[0] : params
    if (!param) return ''
    const numeric = typeof param.value === 'number' ? param.value : Number(param.value) || 0
    return `${format.encodeHTML(param.name || '')}<br/>${format.encodeHTML(valueDisplayName)}: ${formatChartValue(numeric, displayFormat)}`
  }

  const palette = config.commonChartConfig?.palette
  const colors = palette && palette !== 'default' ? resolveChartColors(palette) : undefined
  const option: EChartsCoreOption = {
    title: chartTitleOption(config.title),
    tooltip: { trigger: 'item', formatter: tooltipFormatter },
    series: [seriesOption]
  }
  if (colors) option.color = colors
  return option
}

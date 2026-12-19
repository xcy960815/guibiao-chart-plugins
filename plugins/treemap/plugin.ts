import type { TreemapSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig } from '../../src/sdk-types'

export type PluginConfig = { showLabel?: boolean }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount, chartName) => {
  if (measureCount === 0 || dimensionCount === 0) return `${chartName}至少需要一个值和一个分组`
  if (measureCount > 1) return `${chartName}只能有一个值，全部分组都用于层级`
  return ''
}

/**
 * 渲染矩形树图。
 * 分组字段从外到内切块，第一个值字段决定面积。
 * 只接受一个值，面积用这个值；多出来的值由配置校验拒绝。
 * @param {ChartRenderConfig} config - 图表配置
 * @param {PluginConfig} chartConfig - 矩形树图特有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；缺少分组、值字段或数据时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { format, resolveFieldDisplayName, chartTitleOption, formatChartValue, resolveChartColors, buildChartHierarchy } = sdk
  const { showLabel = true } = chartConfig
  const dimensionFields = config.xAxisFields.map((item) => item.columnName).filter(Boolean)
  const valueFieldOption = config.yAxisFields[0]
  const valueField = valueFieldOption?.columnName
  if (dimensionFields.length === 0 || !valueField || !config.data || config.data.length === 0) return null

  const valueDisplayName = resolveFieldDisplayName(valueFieldOption)
  const displayFormat = valueFieldOption.measureRule?.displayFormat
  const tree = buildChartHierarchy(config.data, dimensionFields, valueField)
  if (tree.length === 0) return null

  const seriesOption: TreemapSeriesOption = {
    name: valueDisplayName,
    type: 'treemap',
    data: tree,
    breadcrumb: { show: true },
    roam: false,
    nodeClick: 'zoomToNode',
    label: { show: showLabel },
    upperLabel: { show: showLabel, height: 24 },
    itemStyle: { borderColor: '#fff', borderWidth: 2, gapWidth: 2 }
  }

  const tooltipFormatter = (params: CallbackDataParams | CallbackDataParams[]) => {
    const param = Array.isArray(params) ? params[0] : params
    if (!param) return ''
    const numeric = typeof param.value === 'number' ? param.value : Number(param.value) || 0
    return `${format.encodeHTML(param.name || '')}<br/>${format.encodeHTML(valueDisplayName)}: ${formatChartValue(numeric, displayFormat)}`
  }

  const option: EChartsCoreOption = {
    title: chartTitleOption(config.title),
    tooltip: { trigger: 'item', formatter: tooltipFormatter },
    color: resolveChartColors(config.commonChartConfig?.palette),
    series: [seriesOption]
  }
  return option
}

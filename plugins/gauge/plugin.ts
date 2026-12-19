import type { GaugeSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig } from '../../src/sdk-types'

export type PluginConfig = { showLabel?: boolean; autoMax?: boolean; min?: number; max?: number }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount, chartName) => {
  if (measureCount === 0) return `${chartName}至少需要一个值`
  if (measureCount > 1 || dimensionCount > 0) return `${chartName}需要一个值，不能有分组`
  return ''
}

/**
 * 渲染仪表盘。
 * 常规配置是一个值、零个分组，查询结果应只有一行；使用第一行的第一个值，多行时不在这里合计。
 * 自动上限时，刻度至少包住该数值。
 * @param {ChartRenderConfig} config - 图表配置
 * @param {PluginConfig} chartConfig - 仪表盘特有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；缺少值字段、数据或数值无效时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { format, resolveFieldDisplayName, chartTitleOption, formatChartValue } = sdk
  const { showLabel = true, autoMax = true, min = 0, max = 100 } = chartConfig
  const valueFieldOption = config.yAxisFields[0]
  const valueField = valueFieldOption?.columnName
  const row = config.data?.[0]
  if (!valueField || !row) return null

  const value = Number(row[valueField] || 0)
  if (!Number.isFinite(value)) return null
  const valueDisplayName = resolveFieldDisplayName(valueFieldOption)
  const displayFormat = valueFieldOption.measureRule?.displayFormat

  let scaleMin = min
  let scaleMax = max
  if (autoMax) {
    scaleMin = Math.min(min, value)
    scaleMax = Math.max(value, scaleMin)
    if (scaleMax <= scaleMin) scaleMax = scaleMin + 1
    else if (value > scaleMin) scaleMax = scaleMin + (value - scaleMin) * 1.2
  }
  if (scaleMax <= scaleMin) scaleMax = scaleMin + 1

  const seriesOption: GaugeSeriesOption = {
    name: valueDisplayName,
    type: 'gauge',
    min: scaleMin,
    max: scaleMax,
    progress: { show: true, width: 16 },
    axisLine: { lineStyle: { width: 16 } },
    pointer: { width: 6 },
    detail: {
      show: showLabel,
      valueAnimation: false,
      formatter: (current: number) => formatChartValue(current, displayFormat)
    },
    data: [{ value, name: valueDisplayName }]
  }

  const tooltipFormatter = (params: CallbackDataParams | CallbackDataParams[]) => {
    const param = Array.isArray(params) ? params[0] : params
    if (!param) return ''
    const numeric = typeof param.value === 'number' ? param.value : Number(param.value) || 0
    return `${format.encodeHTML(valueDisplayName)}: ${formatChartValue(numeric, displayFormat)}`
  }

  const option: EChartsCoreOption = {
    title: chartTitleOption(config.title),
    tooltip: { trigger: 'item', formatter: tooltipFormatter },
    series: [seriesOption]
  }
  return option
}

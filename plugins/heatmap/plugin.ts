import type { HeatmapSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig } from '../../src/sdk-types'

export type PluginConfig = { showLabel?: boolean }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount, chartName) =>
  measureCount !== 1 || dimensionCount !== 2 ? `${chartName}需要两个分组和一个值` : ''

/**
 * 渲染热力图。
 * 第一个分组作横轴，第二个分组作纵轴，第一个值字段作色块深浅；同一坐标多行时数值相加。
 * @param {ChartRenderConfig} config - 图表配置
 * @param {PluginConfig} chartConfig - 热力图特有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；缺少两个分组、值字段或数据时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { format, resolveFieldDisplayName, chartTitleOption, formatChartValue, resolveChartColors } = sdk
  const { showLabel = false } = chartConfig
  const xField = config.xAxisFields[0]
  const yField = config.xAxisFields[1]
  const valueFieldOption = config.yAxisFields[0]
  const xFieldName = xField?.columnName
  const yFieldName = yField?.columnName
  const valueField = valueFieldOption?.columnName
  if (!xFieldName || !yFieldName || !valueField || !config.data || config.data.length === 0) {
    return null
  }

  const xDisplayName = resolveFieldDisplayName(xField)
  const yDisplayName = resolveFieldDisplayName(yField)
  const valueDisplayName = resolveFieldDisplayName(valueFieldOption)
  const displayFormat = valueFieldOption.measureRule?.displayFormat

  const xLabels: string[] = []
  const yLabels: string[] = []
  const xIndex = new Map<string, number>()
  const yIndex = new Map<string, number>()
  const cells = new Map<string, number>()

  for (const item of config.data) {
    const xName = String(item[xFieldName] ?? '')
    const yName = String(item[yFieldName] ?? '')
    if (!xIndex.has(xName)) {
      xIndex.set(xName, xLabels.length)
      xLabels.push(xName)
    }
    if (!yIndex.has(yName)) {
      yIndex.set(yName, yLabels.length)
      yLabels.push(yName)
    }
    const key = `${xName}\0${yName}`
    cells.set(key, (cells.get(key) || 0) + Number(item[valueField] || 0))
  }

  const data = Array.from(cells.entries()).map(([key, value]) => {
    const [xName, yName] = key.split('\0')
    return [xIndex.get(xName) ?? 0, yIndex.get(yName) ?? 0, value]
  })
  const values = data.map((item) => item[2])
  let min = Math.min(...values)
  let max = Math.max(...values)
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null
  if (min === max) max = min + 1

  const seriesOption: HeatmapSeriesOption = {
    name: valueDisplayName,
    type: 'heatmap',
    data,
    label: {
      show: showLabel,
      formatter: (params: CallbackDataParams) => {
        const raw = params.value
        const numeric = Array.isArray(raw) ? Number(raw[2] || 0) : Number(raw || 0)
        return formatChartValue(numeric, displayFormat)
      }
    },
    emphasis: { itemStyle: { shadowBlur: 8, shadowColor: 'rgba(0, 0, 0, 0.2)' } }
  }

  const tooltipFormatter = (params: CallbackDataParams | CallbackDataParams[]) => {
    const param = Array.isArray(params) ? params[0] : params
    if (!param) return ''
    const raw = param.value
    const xIdx = Array.isArray(raw) ? Number(raw[0]) : 0
    const yIdx = Array.isArray(raw) ? Number(raw[1]) : 0
    const numeric = Array.isArray(raw) ? Number(raw[2] || 0) : Number(raw || 0)
    return [
      `${format.encodeHTML(xDisplayName)}: ${format.encodeHTML(xLabels[xIdx] || '')}`,
      `${format.encodeHTML(yDisplayName)}: ${format.encodeHTML(yLabels[yIdx] || '')}`,
      `${format.encodeHTML(valueDisplayName)}: ${formatChartValue(numeric, displayFormat)}`
    ].join('<br/>')
  }

  const palette = config.commonChartConfig?.palette
  const colors = palette && palette !== 'default' ? resolveChartColors(palette) : undefined
  const option: EChartsCoreOption = {
    title: chartTitleOption(config.title),
    tooltip: { trigger: 'item', formatter: tooltipFormatter },
    grid: { top: 60, left: 80, right: 24, bottom: 70 },
    xAxis: { type: 'category', data: xLabels, name: xDisplayName, splitArea: { show: true } },
    yAxis: { type: 'category', data: yLabels, name: yDisplayName, splitArea: { show: true } },
    visualMap: {
      min,
      max,
      calculable: true,
      orient: 'horizontal',
      left: 'center',
      bottom: 8,
      inRange: { color: colors ?? ['#E8F3FF', '#5B8FF9', '#E86452'] }
    },
    series: [seriesOption]
  }
  return option
}

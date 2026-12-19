import type { BarSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig } from '../../src/sdk-types'

export type PluginConfig = { showLabel?: boolean; showTotal?: boolean }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount, chartName) =>
  measureCount !== 1 || dimensionCount !== 1 ? `${chartName}需要一个分组和一个值` : ''

type WaterfallBarValue = number | '-'

/**
 * 渲染瀑布图。
 * 第一个分组是分类，第一个值字段是相对上一柱的增减；透明占位柱把可见柱抬到累计位置。
 * 同名分类的增减先相加，只画一根柱，累计顺序按分类第一次出现。
 * @param {ChartRenderConfig} config - 图表配置
 * @param {PluginConfig} chartConfig - 瀑布图特有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；缺少分组、值字段或数据时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { format, resolveFieldDisplayName, chartTitleOption, formatChartValue, resolveChartColors } = sdk
  const { showLabel = true, showTotal = true } = chartConfig
  const categoryField = config.xAxisFields[0]
  const valueFieldOption = config.yAxisFields[0]
  const categoryName = categoryField?.columnName
  const valueField = valueFieldOption?.columnName
  if (!categoryName || !valueField || !config.data || config.data.length === 0) return null

  const valueDisplayName = resolveFieldDisplayName(valueFieldOption)
  const displayFormat = valueFieldOption.measureRule?.displayFormat
  const categories: string[] = []
  const bases: number[] = []
  const increases: WaterfallBarValue[] = []
  const decreases: WaterfallBarValue[] = []
  const totals: WaterfallBarValue[] = []
  const signed: number[] = []
  let cumulative = 0

  // 同名分类的增减相加，顺序按第一次出现
  const deltaByCategory = new Map<string, number>()
  for (const item of config.data) {
    const name = String(item[categoryName] ?? '')
    deltaByCategory.set(name, (deltaByCategory.get(name) ?? 0) + Number(item[valueField] || 0))
  }

  for (const [name, value] of deltaByCategory) {
    categories.push(name)
    signed.push(value)
    if (value >= 0) {
      bases.push(cumulative)
      increases.push(value)
      decreases.push('-')
    } else {
      bases.push(cumulative + value)
      increases.push('-')
      decreases.push(Math.abs(value))
    }
    totals.push('-')
    cumulative += value
  }

  if (showTotal) {
    categories.push('合计')
    increases.push('-')
    decreases.push('-')
    if (cumulative >= 0) {
      bases.push(0)
      totals.push(cumulative)
    } else {
      bases.push(cumulative)
      totals.push(Math.abs(cumulative))
    }
    signed.push(cumulative)
  }

  const labelFormatter = (params: CallbackDataParams) => {
    const raw = params.value
    if (raw === '-' || raw == null || params.seriesName === '占位') return ''
    const numeric = Number(raw)
    if (!Number.isFinite(numeric)) return ''
    if (params.seriesName === '减少') return formatChartValue(-numeric, displayFormat)
    if (params.seriesName === '合计') return formatChartValue(signed[params.dataIndex] ?? numeric, displayFormat)
    return formatChartValue(numeric, displayFormat)
  }

  const visibleSeries = (name: string, data: WaterfallBarValue[], color: string): BarSeriesOption => ({
    name,
    type: 'bar',
    stack: 'waterfall',
    data,
    itemStyle: { color },
    label: { show: showLabel, position: 'top', formatter: labelFormatter }
  })

  const placeholder: BarSeriesOption = {
    name: '占位',
    type: 'bar',
    stack: 'waterfall',
    data: bases,
    itemStyle: { color: 'transparent' },
    emphasis: { itemStyle: { color: 'transparent' } },
    silent: true,
    tooltip: { show: false }
  }

  const tooltipFormatter = (params: CallbackDataParams | CallbackDataParams[]) => {
    const list = Array.isArray(params) ? params : [params]
    const index = list[0]?.dataIndex ?? 0
    const delta = signed[index] ?? 0
    return `${format.encodeHTML(categories[index] || '')}<br/>${format.encodeHTML(valueDisplayName)}: ${formatChartValue(delta, displayFormat)}`
  }

  const palette = config.commonChartConfig?.palette
  const colors = palette && palette !== 'default' ? resolveChartColors(palette) : undefined
  const option: EChartsCoreOption = {
    title: chartTitleOption(config.title),
    tooltip: { trigger: 'axis', formatter: tooltipFormatter },
    legend: { top: 36, data: showTotal ? ['增加', '减少', '合计'] : ['增加', '减少'] },
    grid: { top: 80, left: 48, right: 24, bottom: 40 },
    xAxis: { type: 'category', data: categories },
    yAxis: { type: 'value' },
    series: [
      placeholder,
      visibleSeries('增加', increases, colors?.[0] ?? '#5AD8A6'),
      visibleSeries('减少', decreases, colors?.[1] ?? '#E86452'),
      ...(showTotal ? [visibleSeries('合计', totals, colors?.[2] ?? '#5B8FF9')] : [])
    ]
  }
  return option
}

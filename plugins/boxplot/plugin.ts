import type { BoxplotSeriesOption, ScatterSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig } from '../../src/sdk-types'

export type PluginConfig = { showOutliers?: boolean }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount, chartName) =>
  dimensionCount < 2 || measureCount !== 1
    ? `${chartName}需要至少两个分组和一个值。分布的是子组聚合值，不是原始行`
    : ''

/**
 * 线性插值分位数。样本只有一个时直接返回该值。
 * @param {number[]} sorted - 已升序排列的样本
 * @param {number} q - 分位，0 到 1
 * @returns {number} 分位值
 */
const quantile = (sorted: number[], q: number): number => {
  if (sorted.length === 1) return sorted[0]
  const position = (sorted.length - 1) * q
  const lowerIndex = Math.floor(position)
  const upperIndex = Math.ceil(position)
  if (lowerIndex === upperIndex) return sorted[lowerIndex]
  const weight = position - lowerIndex
  return sorted[lowerIndex] * (1 - weight) + sorted[upperIndex] * weight
}

/**
 * 渲染箱线图。
 * 按第一个分组汇总第一个值字段，收集到的是子组聚合值而不是原始行；
 * 至少两个分组才能把一类拆开成更多子组样本，每个分组只有一个聚合值时五数会重合。
 * 开启异常值时，须线停在 1.5 倍四分位距内，外侧样本另画散点。
 * @param {ChartRenderConfig} config - 图表配置
 * @param {PluginConfig} chartConfig - 箱线图特有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；缺少分组、值字段或有效数值时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { format, resolveFieldDisplayName, chartTitleOption, formatChartValue, resolveChartColors } = sdk
  const { showOutliers = true } = chartConfig
  const categoryField = config.xAxisFields[0]
  const valueFieldOption = config.yAxisFields[0]
  const categoryName = categoryField?.columnName
  const valueField = valueFieldOption?.columnName
  if (!categoryName || !valueField || !config.data || config.data.length === 0) return null

  const valueDisplayName = resolveFieldDisplayName(valueFieldOption)
  const displayFormat = valueFieldOption.measureRule?.displayFormat
  const groups = new Map<string, number[]>()
  for (const item of config.data) {
    const name = String(item[categoryName] ?? '')
    const numeric = Number(item[valueField] || 0)
    if (!Number.isFinite(numeric)) continue
    const bucket = groups.get(name)
    if (bucket) bucket.push(numeric)
    else groups.set(name, [numeric])
  }
  if (groups.size === 0) return null

  const categories: string[] = []
  const boxes: number[][] = []
  const outliers: Array<[number, number]> = []
  for (const [name, samples] of groups) {
    const sorted = [...samples].sort((left, right) => left - right)
    const q1 = quantile(sorted, 0.25)
    const median = quantile(sorted, 0.5)
    const q3 = quantile(sorted, 0.75)
    const iqr = q3 - q1
    let whiskerMin = sorted[0]
    let whiskerMax = sorted[sorted.length - 1]
    if (showOutliers && sorted.length >= 4 && iqr > 0) {
      const lower = q1 - 1.5 * iqr
      const upper = q3 + 1.5 * iqr
      const inliers = sorted.filter((value) => value >= lower && value <= upper)
      if (inliers.length > 0) {
        whiskerMin = inliers[0]
        whiskerMax = inliers[inliers.length - 1]
      }
      const categoryIndex = categories.length
      sorted.filter((value) => value < lower || value > upper).forEach((value) => outliers.push([categoryIndex, value]))
    }
    categories.push(name)
    boxes.push([whiskerMin, q1, median, q3, whiskerMax])
  }

  const palette = config.commonChartConfig?.palette
  const colors = palette && palette !== 'default' ? resolveChartColors(palette) : undefined
  const boxSeries: BoxplotSeriesOption = {
    name: valueDisplayName,
    type: 'boxplot',
    data: boxes,
    itemStyle: { color: colors?.[0] ?? '#E8F3FF', borderColor: colors?.[1] ?? '#5B8FF9' }
  }
  const series: Array<BoxplotSeriesOption | ScatterSeriesOption> = [boxSeries]
  if (showOutliers && outliers.length > 0) {
    const outlierSeries: ScatterSeriesOption = {
      name: '异常值',
      type: 'scatter',
      data: outliers,
      itemStyle: { color: colors?.[2] ?? '#E86452' }
    }
    series.push(outlierSeries)
  }

  const tooltipFormatter = (params: CallbackDataParams | CallbackDataParams[]) => {
    const param = Array.isArray(params) ? params[0] : params
    if (!param) return ''
    const raw = param.value
    if (param.seriesType === 'scatter' && Array.isArray(raw)) {
      const numeric = Number(raw[1] || 0)
      return `${format.encodeHTML(param.name || categories[Number(raw[0])] || '')}<br/>异常值: ${formatChartValue(numeric, displayFormat)}`
    }
    if (!Array.isArray(raw)) return ''
    const numbers = raw.slice(-5).map((item) => Number(item) || 0)
    const [whiskerMin, q1, median, q3, whiskerMax] = numbers
    return [
      format.encodeHTML(categories[param.dataIndex] || param.name || ''),
      `最小值: ${formatChartValue(whiskerMin, displayFormat)}`,
      `下四分位: ${formatChartValue(q1, displayFormat)}`,
      `中位数: ${formatChartValue(median, displayFormat)}`,
      `上四分位: ${formatChartValue(q3, displayFormat)}`,
      `最大值: ${formatChartValue(whiskerMax, displayFormat)}`
    ].join('<br/>')
  }

  const option: EChartsCoreOption = {
    title: chartTitleOption(config.title),
    tooltip: { trigger: 'item', formatter: tooltipFormatter },
    legend: { top: 36, data: series.map((item) => item.name).filter((name): name is string => !!name) },
    grid: { top: 80, left: 48, right: 24, bottom: 40 },
    xAxis: { type: 'category', data: categories },
    yAxis: { type: 'value', name: valueDisplayName },
    series
  }
  return option
}

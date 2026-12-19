import type { FunnelSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig } from '../../src/sdk-types'

export type PluginConfig = { showLabel?: boolean; showPercentage?: boolean; sort?: "descending" | "ascending" | "none"; funnelAlign?: "left" | "center" | "right" }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount, chartName) =>
  measureCount !== 1 || dimensionCount !== 1 ? `${chartName}需要一个分组和一个值` : ''

/**
 * 渲染漏斗图
 * - 一个分组 + 一个度量；同名分类的值先相加，再排序，只留一段
 * - 按度量值降序排列，展示各阶段的转化
 * @param {ChartRenderConfig} config - 图表配置
 * @param {PluginConfig} chartConfig - 漏斗图特有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；缺少维度/度量字段或无数据时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { format, resolveFieldDisplayName, chartTitleOption, formatChartValue, resolveChartColors } = sdk
  const { showLabel = true, showPercentage = true, sort = 'descending', funnelAlign = 'center' } = chartConfig

  const categoryField = config.xAxisFields[0]?.columnName
  const categoryDisplayName = resolveFieldDisplayName(config.xAxisFields[0])
  const valueField = config.yAxisFields[0]?.columnName
  const valueDisplayName = resolveFieldDisplayName(config.yAxisFields[0])

  if (!categoryField || !valueField || !config.data || config.data.length === 0) {
    return null
  }

  // 处理漏斗图数据：排序前先把同名分类的值相加，顺序按第一次出现
  const valueByCategory = new Map<string, number>()
  for (const item of config.data) {
    const name = String(item[categoryField] || '')
    valueByCategory.set(name, (valueByCategory.get(name) ?? 0) + Number(item[valueField] || 0))
  }
  let funnelData = Array.from(valueByCategory, ([name, value]) => ({ value, name }))

  const measureDisplayFormatMap = new Map(config.yAxisFields.map((m) => [m.columnName, m.measureRule?.displayFormat]))

  // 排序
  if (sort === 'descending') {
    funnelData.sort((a, b) => b.value - a.value)
  } else if (sort === 'ascending') {
    funnelData.sort((a, b) => a.value - b.value)
  }

  // 计算总数（用于百分比）
  const total = funnelData.reduce((sum, item) => sum + item.value, 0)

  // 构建系列配置
  const colors = resolveChartColors(config.commonChartConfig?.palette)

  const seriesOption: FunnelSeriesOption = {
    name: categoryDisplayName,
    type: 'funnel',
    left: '10%',
    top: 80,
    bottom: 30,
    width: '80%',
    sort,
    funnelAlign,
    gap: 2,
    label: {
      show: showLabel,
      position: 'inside',
      formatter: (params: CallbackDataParams) => {
        const name = params.name || ''
        const value = typeof params.value === 'number' ? params.value : Number(params.value) || 0
        if (showPercentage && total > 0) {
          const pct = ((value / total) * 100).toFixed(1)
          return `${name}\n${pct}%`
        }
        return `${name}\n${formatChartValue(value, measureDisplayFormatMap.get(valueField ?? ''))}`
      },
      fontSize: 13
    },
    labelLine: {
      show: false
    },
    itemStyle: {
      borderColor: '#fff',
      borderWidth: 1
    },
    emphasis: {
      label: {
        fontSize: 16
      }
    },
    data: funnelData
  }

  /**
   * 生成 item 触发模式的 tooltip 内容：名称 + 度量值（可选百分比），非首阶段附加相对上一阶段的转化率
   * @param {CallbackDataParams | CallbackDataParams[]} params - ECharts tooltip 回调数据参数（单个或数组）
   * @returns {string} 格式化后的 tooltip HTML 文本
   */
  const tooltipFormatter = (params: CallbackDataParams | CallbackDataParams[]) => {
    const param = Array.isArray(params) ? params[0] : params
    if (!param) return ''

    const value = typeof param.value === 'number' ? param.value : Number(param.value) || 0
    const pct = total > 0 ? ((value / total) * 100).toFixed(1) : '0.0'
    const marker = (param as CallbackDataParams & { marker?: string }).marker || ''
    const name = param.name || ''

    let result = `${name}<br/>${marker}${format.encodeHTML(valueDisplayName)}: ${formatChartValue(value, measureDisplayFormatMap.get(valueField ?? ''))}`
    if (showPercentage) {
      result += ` (${pct}%)`
    }

    // 计算转化率（相对于上一阶段）
    const currentIndex = funnelData.findIndex((d) => d.name === name)
    if (currentIndex > 0) {
      const prevValue = funnelData[currentIndex - 1].value
      if (prevValue > 0) {
        const conversionRate = ((value / prevValue) * 100).toFixed(1)
        result += `<br/>转化率: ${conversionRate}%`
      }
    }

    return result
  }

  // 构建 ECharts 配置
  const option: EChartsCoreOption = {
    title: chartTitleOption(config.title, true),
    tooltip: {
      trigger: 'item',
      formatter: tooltipFormatter
    },
    legend: {
      orient: 'vertical',
      left: 'left',
      top: 50,
      data: funnelData.map((item) => item.name)
    },
    color: colors,
    series: [seriesOption]
  }

  return option
}

import type { RadarSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig } from '../../src/sdk-types'

export type PluginConfig = { showLabel?: boolean; shape?: "polygon" | "circle" }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount, chartName) => {
  if (measureCount < 2) return `${chartName}至少需要两个值`
  if (dimensionCount > 1) return `${chartName}分组最多一个`
  return ''
}

/**
 * 渲染雷达图。
 * 每个值字段是一条轴；有分组时按第 1 个分组的值合并系列，同名系列的每个轴相加，
 * 不拆出两个同名系列；没有分组时只用第一行画一个系列。
 * @param {ChartRenderConfig} config - 图表配置
 * @param {PluginConfig} chartConfig - 雷达图特有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；值字段少于两个或无数据时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { format, resolveFieldDisplayName, chartTitleOption, formatChartValue, resolveChartColors } = sdk
  const { showLabel = false, shape = 'polygon' } = chartConfig
  const measures = config.yAxisFields.filter((item) => item.columnName)
  const categoryField = config.xAxisFields[0]
  if (measures.length < 2 || !config.data || config.data.length === 0) return null

  // 系列名到各轴数值；有分组时同名分组的各行按轴相加
  const seriesValueMap = new Map<string, number[]>()
  const rows = categoryField ? config.data : config.data.slice(0, 1)
  for (const row of rows) {
    const key = categoryField ? String(row[categoryField.columnName] ?? '') : ''
    const values = measures.map((measure) => Number(row[measure.columnName] || 0))
    const existing = seriesValueMap.get(key)
    if (existing) {
      values.forEach((value, measureIndex) => {
        existing[measureIndex] += value
      })
    } else {
      seriesValueMap.set(key, values)
    }
  }

  const indicatorStats = measures.map((measure, measureIndex) => {
    const values = Array.from(seriesValueMap.values(), (seriesValues) => seriesValues[measureIndex])
    const maxValue = Math.max(...values, 0)
    const minValue = Math.min(...values, 0)
    return {
      name: resolveFieldDisplayName(measure),
      min: minValue < 0 ? minValue * 1.2 : 0,
      max: maxValue <= 0 ? 1 : maxValue * 1.2
    }
  })

  const colors = resolveChartColors(config.commonChartConfig?.palette)
  const seriesData = Array.from(seriesValueMap.entries()).map(([key, values], index) => {
    const categoryName = categoryField ? key : config.title || '指标'
    return {
      name: categoryName || `系列${index + 1}`,
      value: values,
      itemStyle: { color: colors[index % colors.length] },
      lineStyle: { color: colors[index % colors.length] },
      areaStyle: { opacity: 0.12 }
    }
  })

  const seriesOption: RadarSeriesOption = {
    type: 'radar',
    label: { show: showLabel },
    data: seriesData
  }

  const tooltipFormatter = (params: CallbackDataParams | CallbackDataParams[]) => {
    const param = Array.isArray(params) ? params[0] : params
    if (!param || !Array.isArray(param.value)) return ''
    const lines = param.value.map((item, index) => {
      const measure = measures[index]
      const displayName = resolveFieldDisplayName(measure)
      const numeric = typeof item === 'number' ? item : Number(item) || 0
      return `${format.encodeHTML(displayName)}: ${formatChartValue(numeric, measure?.measureRule?.displayFormat)}`
    })
    return `${format.encodeHTML(param.name || '')}<br/>${lines.join('<br/>')}`
  }

  const option: EChartsCoreOption = {
    title: chartTitleOption(config.title),
    tooltip: { trigger: 'item', formatter: tooltipFormatter },
    legend: { type: 'scroll', bottom: 0, left: 'center', data: seriesData.map((item) => item.name) },
    // 轴名画在雷达外侧。半径过大时，最下方轴名会压住底部图例，预览这类矮容器尤其明显。
    radar: {
      shape,
      indicator: indicatorStats,
      center: ['50%', '48%'],
      radius: '54%',
      axisNameGap: 8
    },
    series: [seriesOption]
  }
  return option
}

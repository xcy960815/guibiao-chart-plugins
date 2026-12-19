import type { BarSeriesOption, LineSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig } from '../../src/sdk-types'

export type PluginConfig = { showPoint?: boolean; showLabel?: boolean; smooth?: boolean; horizontalBar?: boolean; barMeasures?: string[]; lineMeasures?: string[]; stackBar?: boolean }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount, chartName) =>
  measureCount < 2 || dimensionCount < 1 || dimensionCount > 2 ? `${chartName}至少需要两个值，分组一到两个` : ''

/**
 * 扩展 CallbackDataParams 以包含 axisValue 属性（在 axis trigger 模式下可用）
 * 用于 tooltip 首行展示当前悬停位置对应的 X 轴值
 */
interface TooltipCallbackDataParams extends CallbackDataParams {
  /** 当前数据项对应的 X 轴值 */
  axisValue?: string | number
}

/**
 * 解析渲染和编辑面板共用的度量分配，避免配置过期或重复时丢失度量。
 * @param {string[]} measureFields - 当前选中的度量列名
 * @param {PluginConfig} chartConfig - 保存的分配配置，未分配时首项为柱，其余为线
 * @returns {{ barMeasures: string[]; lineMeasures: string[] }} 左右轴的度量，同一度量只归一侧
 */
export const resolveComboMeasures = (measureFields: string[], chartConfig: PluginConfig) => {
  const barMeasures = [...new Set(chartConfig.barMeasures)].filter((field) => measureFields.includes(field))
  const lineMeasures = [...new Set(chartConfig.lineMeasures)].filter(
    (field) => measureFields.includes(field) && !barMeasures.includes(field)
  )
  if (measureFields.length > 1 && barMeasures.length === measureFields.length) {
    const lastMeasure = measureFields[measureFields.length - 1]
    return { barMeasures: barMeasures.filter((field) => field !== lastMeasure), lineMeasures: [lastMeasure] }
  }
  if (barMeasures.length === 0 || lineMeasures.length === 0) {
    return { barMeasures: measureFields.slice(0, 1), lineMeasures: measureFields.slice(1) }
  }
  const unassigned = measureFields.filter((field) => !barMeasures.includes(field) && !lineMeasures.includes(field))
  return { barMeasures, lineMeasures: [...lineMeasures, ...unassigned] }
}

/**
 * 渲染双轴组合图，柱状走左轴，折线走右轴，有第二分组时按该分组拆系列。
 * 同一分类、同一度量的多行直接相加，避免折叠时覆盖与分组列同名的字段。
 * @param {ChartRenderConfig} config - 图表配置
 * @param {PluginConfig} chartConfig - 组合图特有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；无数据、缺少 X 轴字段或少于两个度量时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { format, chartTitleOption, formatChartValue, resolveChartColors, processChartData } = sdk
  const { showPoint = true, showLabel = false, smooth = false, horizontalBar = false, stackBar = false } = chartConfig
  const { xFieldName, measureFields, measureDisplayNameMap, seriesDimensionFieldName, xAxisTitle } =
    processChartData(config)
  if (!config.data.length || !xFieldName || measureFields.length < 2) return null

  const { barMeasures, lineMeasures } = resolveComboMeasures(measureFields, chartConfig)
  const assignedMeasures = [...barMeasures, ...lineMeasures]
  const measureDisplayFormatMap = new Map(config.yAxisFields.map((m) => [m.columnName, m.measureRule?.displayFormat]))
  const xAxisDataSet = new Set<string>()
  for (const item of config.data) {
    const xValue = String(item[xFieldName] || '')
    if (xValue) xAxisDataSet.add(xValue)
  }
  const xAxisData = Array.from(xAxisDataSet)
  const xAxisIndices = new Map(xAxisData.map((value, index) => [value, index]))
  const seriesMap = new Map<string, number[]>()
  const seriesMeasureMap = new Map<string, string>()
  const seriesDisplayNameMap = new Map<string, string>()

  for (const item of config.data) {
    const index = xAxisIndices.get(String(item[xFieldName] || ''))
    if (index === undefined) continue

    const group = seriesDimensionFieldName ? String(item[seriesDimensionFieldName] || '') : ''
    for (const measureField of assignedMeasures) {
      // 用分组与列名共同标识系列，避免别名相同或包含分隔符时合并。
      const name = seriesDimensionFieldName ? JSON.stringify([group, measureField]) : measureField
      let data = seriesMap.get(name)
      if (!data) {
        data = new Array<number>(xAxisData.length).fill(0)
        const displayName = measureDisplayNameMap.get(measureField) ?? measureField
        seriesMap.set(name, data)
        seriesMeasureMap.set(name, measureField)
        seriesDisplayNameMap.set(name, seriesDimensionFieldName ? `${group}-${displayName}` : displayName)
      }
      data[index] += Number(item[measureField] || 0)
    }
  }

  const formatSeriesValue = (params: CallbackDataParams) =>
    formatChartValue(
      Number(Array.isArray(params.value) ? params.value[0] : params.value),
      measureDisplayFormatMap.get(seriesMeasureMap.get(params.seriesName ?? '') ?? '')
    )
  const barLabel = showLabel
    ? ({
        show: true,
        position: stackBar ? 'inside' : 'top',
        formatter: formatSeriesValue
      } satisfies BarSeriesOption['label'])
    : undefined
  const lineLabel = showLabel
    ? ({ show: true, position: 'top', formatter: formatSeriesValue } satisfies LineSeriesOption['label'])
    : undefined
  const barSeries: BarSeriesOption[] = []
  const lineSeries: LineSeriesOption[] = []
  for (const [name, data] of seriesMap) {
    if (barMeasures.includes(seriesMeasureMap.get(name) ?? '')) {
      barSeries.push({
        name,
        data,
        label: barLabel,
        type: 'bar',
        yAxisIndex: 0,
        stack: stackBar ? 'combo-bar' : undefined
      })
      continue
    }
    lineSeries.push({
      name,
      data,
      label: lineLabel,
      type: 'line',
      yAxisIndex: 1,
      smooth,
      symbol: showPoint ? 'circle' : 'none',
      symbolSize: showPoint ? 6 : 0,
      lineStyle: { width: 2 }
    })
  }
  const series = [...barSeries, ...lineSeries]
  const colors = resolveChartColors(config.commonChartConfig?.palette)
  series.forEach((item, index) => {
    item.itemStyle = { color: colors[index % colors.length] }
  })

  const tooltipFormatter = (params: TooltipCallbackDataParams | TooltipCallbackDataParams[]) => {
    const paramsArray = Array.isArray(params) ? params : [params]
    if (paramsArray.length === 0) return ''

    const firstParam = paramsArray[0]
    const axisValue = firstParam.axisValue ?? firstParam.name ?? ''
    let result = `<div style="padding: 8px;"><div style="margin-bottom: 4px; font-weight: bold;">${format.encodeHTML(String(axisValue))}</div>`

    for (const param of paramsArray) {
      const seriesName = param.seriesName ?? ''
      const displayName = seriesDisplayNameMap.get(seriesName) ?? seriesName
      result += `<div style="display: flex; align-items: center; padding: 4px 0;">
            <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background-color: ${param.color}; margin-right: 8px;"></span>
            <span style="margin-right: 12px;">${format.encodeHTML(displayName)}</span>
            <span style="font-weight: bold;">${formatSeriesValue(param)}</span>
          </div>`
    }
    result += '</div>'
    return result
  }

  return {
    title: chartTitleOption(config.title, true),
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      formatter: tooltipFormatter
    },
    legend: {
      data: [...seriesMap.keys()],
      formatter: (name: string) => seriesDisplayNameMap.get(name) ?? name,
      top: 50,
      left: 'center'
    },
    grid: {
      left: '5%',
      right: '5%',
      bottom: '8%',
      top: '15%',
      outerBoundsMode: 'same',
      outerBoundsContain: 'axisLabel'
    },
    xAxis: {
      type: 'category',
      data: xAxisData,
      name: xAxisTitle,
      nameLocation: 'middle',
      nameGap: 30
    },
    yAxis: [barMeasures, lineMeasures].map((fields, index) => ({
      type: 'value',
      name: fields.map((field) => measureDisplayNameMap.get(field)).join('、'),
      nameLocation: 'middle',
      nameGap: 40,
      position: index === 0 ? 'left' : 'right',
      axisLabel: {
        formatter: (value: number) => formatChartValue(value, measureDisplayFormatMap.get(fields[0]))
      }
    })),
    dataZoom: horizontalBar
      ? [
          {
            type: 'slider',
            show: true,
            xAxisIndex: [0],
            start: 0,
            end: 100,
            bottom: 10
          }
        ]
      : undefined,
    series
  } satisfies EChartsCoreOption
}

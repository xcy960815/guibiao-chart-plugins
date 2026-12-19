import type { LineSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig, AnalysisAxisRange, AnalysisDateFillMode } from '../../src/sdk-types'

export type PluginConfig = { showPoint?: boolean; showLabel?: boolean; smooth?: boolean; opacity?: number; horizontalBar?: boolean; yAxisRange?: AnalysisAxisRange; fillDateType?: AnalysisDateFillMode }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount, chartName) => {
  if (measureCount === 0 || dimensionCount === 0) return `${chartName}至少需要一个值和一个分组`
  if (dimensionCount > 2) return `${chartName}分组最多两个`
  return ''
}

/**
 * 渲染面积图
 * - 本质是折线图 + areaStyle
 * - 支持平滑曲线、堆叠面积等配置
 * @param {ChartRenderConfig} config - 图表配置
 * @param {PluginConfig} chartConfig - 面积图特有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；无数据或缺少 X 轴/度量字段时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { chartTitleOption, formatChartValue, resolveChartColors, fillCategorySeries, categoryNumericValue, createLineTooltipFormatter, applyDateFillToCategorySeries, resolveNumericAxisBounds } = sdk
  const { showPoint = false, showLabel = false, smooth = true, opacity = 0.3, horizontalBar = false } = chartConfig

  const filled = fillCategorySeries(config)
  if (!filled) {
    return null
  }

  const { seriesMeasureMap, seriesDisplayNameMap, legendData, useFold, measureFields, xAxisTitle, yAxisTitle } = filled
  const { xAxisData, seriesMap, connectNulls } = applyDateFillToCategorySeries(
    filled.xAxisData,
    filled.seriesMap,
    chartConfig.fillDateType
  )
  const measureDisplayFormatMap = new Map(config.yAxisFields.map((m) => [m.columnName, m.measureRule?.displayFormat]))

  // 构建 ECharts 系列配置
  const colors = resolveChartColors(config.commonChartConfig?.palette)
  const series: LineSeriesOption[] = Array.from(seriesMap.entries()).map(([name, data], index) => {
    const color = colors[index % colors.length]

    const seriesOption: LineSeriesOption = {
      name,
      type: 'line',
      data,
      ...(connectNulls !== undefined && { connectNulls }),
      smooth,
      symbol: showPoint ? 'circle' : 'none',
      symbolSize: showPoint ? 6 : 0,
      lineStyle: { width: 2 },
      areaStyle: {
        opacity,
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: color },
            { offset: 1, color: 'rgba(255,255,255,0.1)' }
          ]
        }
      }
    }

    if (showLabel) {
      seriesOption.label = {
        show: true,
        position: 'top',
        formatter: (params: CallbackDataParams) => {
          const numericValue = categoryNumericValue(params.value)
          return formatChartValue(numericValue, measureDisplayFormatMap.get(seriesMeasureMap.get(name) ?? ''))
        }
      }
    }

    seriesOption.itemStyle = { color }

    return seriesOption
  })

  return {
    title: chartTitleOption(config.title, true),
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'line' },
      formatter: createLineTooltipFormatter(filled, measureDisplayFormatMap)
    },
    legend: {
      data: legendData,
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
      boundaryGap: false,
      data: xAxisData,
      name: xAxisTitle,
      nameLocation: 'middle',
      nameGap: 30
    },
    yAxis: {
      type: 'value',
      ...resolveNumericAxisBounds(chartConfig.yAxisRange),
      name: yAxisTitle,
      nameLocation: 'middle',
      nameGap: 40,
      axisLabel: {
        formatter: (value: number) =>
          formatChartValue(value, !useFold ? measureDisplayFormatMap.get(measureFields[0]) : undefined)
      }
    },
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

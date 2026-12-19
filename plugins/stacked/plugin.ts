import type { BarSeriesOption, LineSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig, AxisTooltipParams } from '../../src/sdk-types'

export type PluginConfig = { displayMode?: string; showPercentage?: boolean; showLabel?: boolean; smooth?: boolean; horizontalBar?: boolean }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount, chartName) => {
  if (measureCount === 0 || dimensionCount === 0) return `${chartName}至少需要一个值和一个分组`
  if (dimensionCount > 2) return `${chartName}分组最多两个`
  return ''
}

/**
 * 渲染堆叠图（支持堆叠柱状图和堆叠面积图）
 * - displayMode: 'stackBar' → 堆叠柱状图
 * - displayMode: 'stackArea' → 堆叠面积图
 * - showPercentage: 百分比堆叠
 * 无数据、缺少 X 轴字段或度量字段时返回 null；同一分类、同一系列的多行数值相加。
 * @param {ChartRenderConfig} config - 图表配置
 * @param {PluginConfig} chartConfig - 堆叠图特有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；无数据或缺少 X 轴/度量字段时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { format, chartTitleOption, formatChartValue, resolveChartColors, fillCategorySeries, categoryNumericValue } = sdk
  const {
    displayMode = 'stackBar',
    showPercentage = false,
    showLabel = false,
    smooth = false,
    horizontalBar = false
  } = chartConfig

  const filled = fillCategorySeries(config)
  if (!filled) {
    return null
  }

  const {
    xAxisData,
    seriesMap,
    seriesMeasureMap,
    seriesDisplayNameMap,
    legendData,
    useFold,
    measureFields,
    xAxisTitle,
    yAxisTitle
  } = filled

  const measureDisplayFormatMap = new Map(config.yAxisFields.map((m) => [m.columnName, m.measureRule?.displayFormat]))

  // 百分比堆叠处理
  if (showPercentage) {
    const totals = new Array(xAxisData.length).fill(0)
    for (const seriesData of seriesMap.values()) {
      for (let i = 0; i < seriesData.length; i++) {
        totals[i] += seriesData[i]
      }
    }
    for (const seriesData of seriesMap.values()) {
      for (let i = 0; i < seriesData.length; i++) {
        if (totals[i] > 0) {
          seriesData[i] = (seriesData[i] / totals[i]) * 100
        }
      }
    }
  }

  // 根据 displayMode 构建不同类型的系列
  const colors = resolveChartColors(config.commonChartConfig?.palette)
  const isAreaMode = displayMode === 'stackArea'

  const series: (BarSeriesOption | LineSeriesOption)[] = Array.from(seriesMap.entries()).map(([name, data], index) => {
    if (isAreaMode) {
      // 堆叠面积图
      const seriesOption: LineSeriesOption = {
        name,
        type: 'line',
        data,
        stack: 'stack',
        smooth,
        areaStyle: {
          opacity: 0.6
        },
        symbol: 'none',
        lineStyle: { width: 1 },
        // focus: 'none' 禁用 hover 时其他 series 变灰的 blur 效果
        emphasis: {
          focus: 'none',
          areaStyle: { opacity: 0.8 }
        },
        blur: {
          areaStyle: { opacity: 0.6 },
          lineStyle: { opacity: 1 }
        }
      }

      if (showLabel) {
        seriesOption.label = {
          show: true,
          position: 'top',
          formatter: (params: CallbackDataParams) => {
            const numericValue = categoryNumericValue(params.value)
            return formatChartValue(
              numericValue,
              measureDisplayFormatMap.get(seriesMeasureMap.get(name) ?? ''),
              showPercentage
            )
          }
        }
      }

      seriesOption.itemStyle = {
        color: colors[index % colors.length]
      }

      return seriesOption
    } else {
      // 堆叠柱状图
      const seriesOption: BarSeriesOption = {
        name,
        type: 'bar',
        data,
        stack: 'stack',
        // focus: 'none' 禁用 hover 时其他 series 变灰的 blur 效果
        emphasis: {
          focus: 'none'
        },
        blur: {
          itemStyle: { opacity: 1 }
        }
      }

      if (showLabel) {
        seriesOption.label = {
          show: true,
          position: 'inside',
          formatter: (params: CallbackDataParams) => {
            const numericValue = categoryNumericValue(params.value)
            return formatChartValue(
              numericValue,
              measureDisplayFormatMap.get(seriesMeasureMap.get(name) ?? ''),
              showPercentage
            )
          }
        }
      }

      seriesOption.itemStyle = {
        color: colors[index % colors.length]
      }

      return seriesOption
    }
  })

  /**
   * 生成 axis 触发模式的 tooltip 内容：首行为 X 轴值，逐系列输出格式化值（非百分比模式附加占比），多系列时输出合计
   * @param {AxisTooltipParams | AxisTooltipParams[]} params - ECharts tooltip 回调数据参数（单个或数组）
   * @returns {string} 格式化后的 tooltip HTML 文本
   */
  const tooltipFormatter = (params: AxisTooltipParams | AxisTooltipParams[]) => {
    const paramsArray = Array.isArray(params) ? params : [params]
    if (paramsArray.length === 0) return ''

    const firstParam = paramsArray[0]
    const axisValue = firstParam.axisValue ?? firstParam.name ?? ''
    let result = `<div style="padding: 8px;"><div style="margin-bottom: 4px; font-weight: bold;">${format.encodeHTML(String(axisValue))}</div>`

    // 计算合计值
    let total = 0
    for (const param of paramsArray) {
      const numericValue = categoryNumericValue(param.value)
      total += numericValue
    }

    for (const param of paramsArray) {
      const numericValue = categoryNumericValue(param.value)
      const value = formatChartValue(
        numericValue,
        measureDisplayFormatMap.get(seriesMeasureMap.get(String(param.seriesName || '')) ?? ''),
        showPercentage
      )
      const pct = !showPercentage && total > 0 ? ` (${((numericValue / total) * 100).toFixed(1)}%)` : ''
      result += `<div style="display: flex; align-items: center; padding: 4px 0;">
            <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background-color: ${param.color}; margin-right: 8px;"></span>
            <span style="margin-right: 12px;">${format.encodeHTML(seriesDisplayNameMap.get(String(param.seriesName || '')) ?? param.seriesName ?? '')}</span>
            <span style="font-weight: bold;">${value}${pct}</span>
          </div>`
    }

    // 显示合计
    if (paramsArray.length > 1) {
      result += `<div style="border-top: 1px solid #eee; margin-top: 4px; padding-top: 4px; font-weight: bold;">
            合计: ${formatChartValue(total, !useFold ? measureDisplayFormatMap.get(measureFields[0]) : undefined, showPercentage)}
          </div>`
    }

    result += '</div>'
    return result
  }

  // 构建 ECharts 配置
  const option: EChartsCoreOption = {
    title: chartTitleOption(config.title, true),
    tooltip: {
      trigger: 'axis',
      axisPointer: {
        type: isAreaMode ? 'line' : 'shadow'
      },
      formatter: tooltipFormatter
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
      boundaryGap: !isAreaMode,
      data: xAxisData,
      name: xAxisTitle,
      nameLocation: 'middle',
      nameGap: 30
    },
    yAxis: {
      type: 'value',
      name: showPercentage ? '百分比 (%)' : yAxisTitle,
      nameLocation: 'middle',
      nameGap: 40,
      max: showPercentage ? 100 : undefined,
      axisLabel: {
        formatter: (value: number) =>
          formatChartValue(value, !useFold ? measureDisplayFormatMap.get(measureFields[0]) : undefined, showPercentage)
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
  }

  return option
}

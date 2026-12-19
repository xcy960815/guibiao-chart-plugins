import type { LineSeriesOption, ScatterSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig } from '../../src/sdk-types'

export type PluginConfig = { showLabel?: boolean; symbolSize?: number; showTrendLine?: boolean }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount, chartName) =>
  measureCount < 2 || measureCount > 3 || dimensionCount > 2 ? `${chartName}需要二到三个值，分组最多两个` : ''

/**
 * 渲染散点图
 * - 值 1 为数值 X 轴，值 2 为数值 Y 轴，值 3 为气泡大小；值不是 2 或 3 个时返回 null
 * - 有第 2 个分组时按它着色，否则按第 1 个分组；无分组时系列名为「数据」
 * @param {ChartRenderConfig} config - 图表配置
 * @param {PluginConfig} chartConfig - 散点图特有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；无数据、值字段不是 2~3 个或缺少值字段时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { resolveFieldDisplayName, chartTitleOption, formatChartValue, resolveChartColors } = sdk
  const { showLabel = false, symbolSize = 10, showTrendLine = false } = chartConfig

  if (!config.data || config.data.length === 0) {
    return null
  }

  // 散点图需要 2~3 个度量字段（X 轴、Y 轴，可选气泡大小）
  const measureFields = config.yAxisFields.map((item) => item.columnName).filter(Boolean) as string[]

  const measureDisplayFormatMap = new Map(config.yAxisFields.map((m) => [m.columnName, m.measureRule?.displayFormat]))

  if (measureFields.length < 2 || measureFields.length > 3) {
    return null
  }

  const xMeasure = measureFields[0]
  const yMeasure = measureFields[1]
  // 第三个度量作为气泡大小（如果有）
  const sizeMeasure = measureFields.length >= 3 ? measureFields[2] : null

  const xFieldOption = config.yAxisFields.find((f) => f.columnName === xMeasure)
  const yFieldOption = config.yAxisFields.find((f) => f.columnName === yMeasure)
  const sizeFieldOption = sizeMeasure ? config.yAxisFields.find((f) => f.columnName === sizeMeasure) : null

  const xDisplayName = resolveFieldDisplayName(xFieldOption)
  const yDisplayName = resolveFieldDisplayName(yFieldOption)
  const sizeDisplayName = resolveFieldDisplayName(sizeFieldOption)

  // 按系列维度分组
  const seriesDimensionFieldName = config.xAxisFields[1]?.columnName || config.xAxisFields[0]?.columnName
  const seriesMap = new Map<string, Array<[number, number] | [number, number, number]>>()
  const legendData: string[] = []

  // 计算 sizeMeasure 的范围（用于映射气泡大小）
  let sizeMin = Infinity
  let sizeMax = -Infinity
  if (sizeMeasure) {
    for (const item of config.data) {
      const sizeVal = Number(item[sizeMeasure] || 0)
      sizeMin = Math.min(sizeMin, sizeVal)
      sizeMax = Math.max(sizeMax, sizeVal)
    }
    if (sizeMin === sizeMax) {
      sizeMax = sizeMin + 1
    }
  }

  for (const item of config.data) {
    const xValue = Number(item[xMeasure] || 0)
    const yValue = Number(item[yMeasure] || 0)
    const seriesName = seriesDimensionFieldName ? String(item[seriesDimensionFieldName] || '') : '数据'

    if (!seriesMap.has(seriesName)) {
      seriesMap.set(seriesName, [])
      legendData.push(seriesName)
    }

    if (sizeMeasure) {
      const sizeVal = Number(item[sizeMeasure] || 0)
      seriesMap.get(seriesName)!.push([xValue, yValue, sizeVal])
    } else {
      seriesMap.get(seriesName)!.push([xValue, yValue])
    }
  }

  /**
   * 将第三个度量的原始值线性映射为气泡大小（5 ~ 40）
   * @param {number} sizeVal - 第三度量的原始值
   * @returns {number} 映射后的气泡大小；未绑定第三度量时返回默认 symbolSize
   */
  const mapSymbolSize = (sizeVal: number): number => {
    if (!sizeMeasure) return symbolSize
    const minSize = 5
    const maxSize = 40
    const ratio = (sizeVal - sizeMin) / (sizeMax - sizeMin)
    return minSize + ratio * (maxSize - minSize)
  }

  const colors = resolveChartColors(config.commonChartConfig?.palette)
  const series: (ScatterSeriesOption | LineSeriesOption)[] = Array.from(seriesMap.entries()).map(
    ([name, data], index) => {
      const seriesOption: ScatterSeriesOption = {
        name,
        type: 'scatter',
        data,
        symbolSize: sizeMeasure ? (val: number[]) => mapSymbolSize(val[2] || 0) : symbolSize,
        itemStyle: {
          color: colors[index % colors.length],
          opacity: 0.75
        },
        emphasis: {
          itemStyle: {
            shadowBlur: 10,
            shadowColor: 'rgba(0, 0, 0, 0.3)'
          }
        }
      }

      if (showLabel) {
        seriesOption.label = {
          show: true,
          position: 'top',
          formatter: (params: CallbackDataParams) => {
            const val = Array.isArray(params.value) ? params.value[1] : params.value
            return formatChartValue(Number(val) || 0, measureDisplayFormatMap.get(yMeasure ?? ''))
          }
        }
      }

      return seriesOption
    }
  )

  // 趋势线（简单线性回归）
  if (showTrendLine) {
    // 汇总所有数据点做回归
    const allPoints: Array<[number, number]> = []
    for (const data of seriesMap.values()) {
      for (const point of data) {
        allPoints.push([point[0], point[1]])
      }
    }

    if (allPoints.length >= 2) {
      // 简单最小二乘法
      const n = allPoints.length
      let sumX = 0
      let sumY = 0
      let sumXY = 0
      let sumXX = 0

      for (const [x, y] of allPoints) {
        sumX += x
        sumY += y
        sumXY += x * y
        sumXX += x * x
      }

      const denom = n * sumXX - sumX * sumX
      if (denom !== 0) {
        const slope = (n * sumXY - sumX * sumY) / denom
        const intercept = (sumY - slope * sumX) / n

        const xMin = Math.min(...allPoints.map((p) => p[0]))
        const xMax = Math.max(...allPoints.map((p) => p[0]))

        const lineSeries: LineSeriesOption = {
          name: '趋势线',
          type: 'line',
          data: [
            [xMin, slope * xMin + intercept],
            [xMax, slope * xMax + intercept]
          ],
          symbol: 'none',
          lineStyle: {
            width: 2,
            type: 'dashed',
            color: '#999'
          },
          itemStyle: { color: '#999' }
        }
        series.push(lineSeries)

        legendData.push('趋势线')
      }
    }
  }

  /**
   * 生成标准散点/气泡模式的 item tooltip 内容：系列名 + X/Y 度量（及第三度量）的格式化值
   * @param {CallbackDataParams | CallbackDataParams[]} params - ECharts tooltip 回调数据参数（单个或数组）
   * @returns {string} 格式化后的 tooltip HTML 文本
   */
  const tooltipFormatter = (params: CallbackDataParams | CallbackDataParams[]) => {
    const param = Array.isArray(params) ? params[0] : params
    if (!param) return ''

    const data = param.value as number[]
    const marker = (param as CallbackDataParams & { marker?: string }).marker || ''
    let result = `${param.seriesName}<br/>`
    result += `${marker}${xDisplayName}: ${formatChartValue(Number(data[0]) || 0, measureDisplayFormatMap.get(xMeasure ?? ''))}<br/>`
    result += `${marker}${yDisplayName}: ${formatChartValue(Number(data[1]) || 0, measureDisplayFormatMap.get(yMeasure ?? ''))}`

    if (sizeMeasure && data.length >= 3) {
      result += `<br/>${marker}${sizeDisplayName}: ${formatChartValue(Number(data[2]) || 0, measureDisplayFormatMap.get(sizeMeasure ?? ''))}`
    }

    return result
  }

  const option: EChartsCoreOption = {
    title: chartTitleOption(config.title, true),
    tooltip: {
      trigger: 'item',
      formatter: tooltipFormatter
    },
    legend: {
      data: legendData,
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
      type: 'value',
      name: xDisplayName,
      nameLocation: 'middle',
      nameGap: 30,
      axisLabel: {
        formatter: (value: number) => formatChartValue(value, measureDisplayFormatMap.get(xMeasure ?? ''))
      }
    },
    yAxis: {
      type: 'value',
      name: yDisplayName,
      nameLocation: 'middle',
      nameGap: 40,
      axisLabel: {
        formatter: (value: number) => formatChartValue(value, measureDisplayFormatMap.get(yMeasure ?? ''))
      }
    },
    series
  }

  return option
}

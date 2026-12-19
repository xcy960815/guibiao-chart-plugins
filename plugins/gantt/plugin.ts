import type { CustomSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams, CustomSeriesRenderItem, CustomSeriesRenderItemParams, CustomSeriesRenderItemReturn } from 'echarts/types/dist/shared'
import type { AnalysisDataCellValue, AnalysisMeasureDisplayFormat, ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig } from '../../src/sdk-types'

export type PluginConfig = { showLabel?: boolean; barHeightRatio?: number }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount) => {
  const hasMeasureInterval = dimensionCount >= 1 && dimensionCount <= 2 && measureCount === 2
  const hasDimensionInterval = dimensionCount === 3 && measureCount >= 1 && measureCount <= 2
  return !hasMeasureInterval && !hasDimensionInterval
    ? '甘特图需要1-2个分组与2个值（开始/结束），或3个分组（任务/开始/结束）与1-2个值'
    : ''
}

/** 甘特图单点解析结果：支持有限数值或日期时间字符串。 */
export type GanttPointValue = {
  numeric: number
  isTime: boolean
}

type GanttBarRecord = {
  taskName: string
  startText: string
  endText: string
  groupName?: string
  metricText?: string
  barLabel: string
  color: string
}

/**
 * 将甘特图的起止字段值解析为可比较的数值（有限数值或时间戳）及是否为时间轴标记。
 * 优先识别纯数字（含数字字符串），其次识别可被 Date.parse 解析的日期时间字符串。
 * @param {AnalysisDataCellValue | Date} value - 单元格原始值
 * @returns {GanttPointValue | null} 解析成功返回数值与时间标记；空值、布尔、对象或非法值返回 null
 */
export const parseGanttPoint = (value: AnalysisDataCellValue | Date): GanttPointValue | null => {
  if (value instanceof Date) {
    const timestamp = value.getTime()
    return Number.isFinite(timestamp) ? { numeric: timestamp, isTime: true } : null
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? { numeric: value, isTime: false } : null
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    const asNumber = Number(trimmed)
    if (Number.isFinite(asNumber)) {
      return { numeric: asNumber, isTime: false }
    }
    const timestamp = Date.parse(trimmed)
    if (Number.isFinite(timestamp)) {
      return { numeric: timestamp, isTime: true }
    }
    return null
  }
  return null
}

/** 将用于展示的起止原始值格式化为文本。 */
const formatGanttPointText = (
  raw: AnalysisDataCellValue | Date,
  point: GanttPointValue,
  formatChartValue: ChartPluginSdk['formatChartValue'],
  displayFormat?: AnalysisMeasureDisplayFormat
): string => {
  if (point.isTime) {
    if (typeof raw === 'string') return raw.trim()
    return new Date(point.numeric).toISOString().slice(0, 19).replace('T', ' ')
  }
  return formatChartValue(point.numeric, displayFormat)
}

/** 收窄 CustomSeries 的 cartesian2d coordSys 矩形边界，避免使用 any/unknown 断言。 */
const isCartesianCoordSysRect = (
  coordSys: CustomSeriesRenderItemParams['coordSys']
): coordSys is CustomSeriesRenderItemParams['coordSys'] & {
  x: number
  y: number
  width: number
  height: number
} =>
  'x' in coordSys &&
  typeof coordSys.x === 'number' &&
  'y' in coordSys &&
  typeof coordSys.y === 'number' &&
  'width' in coordSys &&
  typeof coordSys.width === 'number' &&
  'height' in coordSys &&
  typeof coordSys.height === 'number'

/**
 * 渲染甘特图。
 * 支持两种字段布局：
 * 1. 3 个分组（任务/开始/结束）+ 1~2 个值（可选进度/指标展示）；
 * 2. 1~2 个分组（任务/可选类别）+ 2 个值（开始/结束）。
 * @param {ChartRenderConfig} config - 图表渲染配置
 * @param {PluginConfig} chartConfig - 甘特图私有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；字段不足或无有效区间数据时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { format, graphic, resolveFieldDisplayName, chartTitleOption, formatChartValue, resolveChartColors } = sdk
  if (!config.data || config.data.length === 0) return null

  const useDimensionInterval = config.xAxisFields.length >= 3
  const useMeasureInterval = !useDimensionInterval && config.xAxisFields.length >= 1 && config.yAxisFields.length >= 2
  if (!useDimensionInterval && !useMeasureInterval) return null

  const taskField = config.xAxisFields[0]
  const startField = useDimensionInterval ? config.xAxisFields[1] : config.yAxisFields[0]
  const endField = useDimensionInterval ? config.xAxisFields[2] : config.yAxisFields[1]
  const groupField = !useDimensionInterval ? config.xAxisFields[1] : undefined
  const metricField = useDimensionInterval ? config.yAxisFields[0] : undefined

  if (!taskField?.columnName || !startField?.columnName || !endField?.columnName) return null

  const rawRatio =
    typeof chartConfig.barHeightRatio === 'number' && Number.isFinite(chartConfig.barHeightRatio)
      ? chartConfig.barHeightRatio
      : 0.6
  const barHeightRatio = Math.min(0.9, Math.max(0.2, rawRatio))
  const showLabel = Boolean(chartConfig.showLabel)
  const colors = resolveChartColors(config.commonChartConfig?.palette)

  const startDisplayFormat = 'measureRule' in startField ? startField.measureRule?.displayFormat : undefined
  const endDisplayFormat = 'measureRule' in endField ? endField.measureRule?.displayFormat : undefined
  const metricDisplayFormat = metricField?.measureRule?.displayFormat

  const startLabel = resolveFieldDisplayName(startField)
  const endLabel = resolveFieldDisplayName(endField)
  const groupLabel = groupField ? resolveFieldDisplayName(groupField) : ''
  const metricLabel = metricField ? resolveFieldDisplayName(metricField) : ''

  const categories: string[] = []
  const categoryIndexMap = new Map<string, number>()
  const groupColorMap = new Map<string, string>()
  const seriesData: Array<[number, number, number]> = []
  const records: GanttBarRecord[] = []
  let hasTimeAxis = false

  for (const row of config.data) {
    const rawTask = row[taskField.columnName]
    if (rawTask === null || rawTask === undefined || typeof rawTask === 'object') continue
    const taskName = String(rawTask).trim()
    if (!taskName) continue

    const rawStart = row[startField.columnName]
    const rawEnd = row[endField.columnName]
    const startPoint = parseGanttPoint(rawStart)
    const endPoint = parseGanttPoint(rawEnd)
    if (!startPoint || !endPoint) continue

    if (startPoint.isTime || endPoint.isTime) {
      hasTimeAxis = true
    }

    const inverted = startPoint.numeric > endPoint.numeric
    const startVal = inverted ? endPoint.numeric : startPoint.numeric
    const endVal = inverted ? startPoint.numeric : endPoint.numeric
    const rawStartText = formatGanttPointText(rawStart, startPoint, formatChartValue, startDisplayFormat)
    const rawEndText = formatGanttPointText(rawEnd, endPoint, formatChartValue, endDisplayFormat)
    const startText = inverted ? rawEndText : rawStartText
    const endText = inverted ? rawStartText : rawEndText

    let yIndex = categoryIndexMap.get(taskName)
    if (yIndex === undefined) {
      yIndex = categories.length
      categoryIndexMap.set(taskName, yIndex)
      categories.push(taskName)
    }

    let groupName: string | undefined
    if (groupField?.columnName) {
      const rawGroup = row[groupField.columnName]
      if (rawGroup !== null && rawGroup !== undefined && typeof rawGroup !== 'object') {
        const cleanedGroup = String(rawGroup).trim()
        if (cleanedGroup) groupName = cleanedGroup
      }
    }

    let metricText: string | undefined
    if (metricField?.columnName) {
      const rawMetric = row[metricField.columnName]
      if (rawMetric !== null && rawMetric !== undefined && rawMetric !== '' && typeof rawMetric !== 'object') {
        const numericMetric = typeof rawMetric === 'number' ? rawMetric : Number(rawMetric)
        metricText = Number.isFinite(numericMetric)
          ? formatChartValue(numericMetric, metricDisplayFormat)
          : String(rawMetric)
      }
    }

    let color: string
    if (groupName) {
      let mapped = groupColorMap.get(groupName)
      if (!mapped) {
        mapped = colors[groupColorMap.size % colors.length]
        groupColorMap.set(groupName, mapped)
      }
      color = mapped
    } else {
      color = colors[yIndex % colors.length]
    }

    const barLabel = metricText ?? groupName ?? `${startText} ~ ${endText}`
    seriesData.push([yIndex, startVal, endVal])
    records.push({ taskName, startText, endText, groupName, metricText, barLabel, color })
  }

  if (seriesData.length === 0) return null

  const renderItem: CustomSeriesRenderItem = (params, api) => {
    const yIndex = Number(api.value(0))
    const startCoord = api.coord([Number(api.value(1)), yIndex])
    const endCoord = api.coord([Number(api.value(2)), yIndex])
    const sizeResult = api.size?.([0, 1])
    const bandHeight = Array.isArray(sizeResult) ? Number(sizeResult[1] || 20) : 20
    const barHeight = Math.max(4, bandHeight * barHeightRatio)
    const barWidth = Math.max(2, endCoord[0] - startCoord[0])

    const rawRect = {
      x: startCoord[0],
      y: startCoord[1] - barHeight / 2,
      width: barWidth,
      height: barHeight
    }

    const rectShape = isCartesianCoordSysRect(params.coordSys)
      ? graphic.clipRectByRect(rawRect, {
          x: params.coordSys.x,
          y: params.coordSys.y,
          width: params.coordSys.width,
          height: params.coordSys.height
        })
      : rawRect

    if (!rectShape) return null

    const record = records[params.dataIndex]
    const fillColor = record?.color ?? colors[0]

    const rectElement: NonNullable<CustomSeriesRenderItemReturn> = {
      type: 'rect',
      transition: ['shape'],
      shape: { ...rectShape, r: 3 },
      style: { fill: fillColor }
    }

    if (!showLabel || !record || rectShape.width < 24) {
      return rectElement
    }

    return {
      type: 'group',
      children: [
        rectElement,
        {
          type: 'text',
          style: {
            text: record.barLabel,
            x: rectShape.x + rectShape.width / 2,
            y: rectShape.y + rectShape.height / 2,
            textAlign: 'center',
            textVerticalAlign: 'middle',
            fill: '#ffffff',
            fontSize: 11,
            overflow: 'truncate',
            width: Math.max(0, rectShape.width - 8)
          }
        }
      ]
    }
  }

  const tooltipFormatter = (params: CallbackDataParams | CallbackDataParams[]) => {
    const param = Array.isArray(params) ? params[0] : params
    if (!param) return ''
    const record = records[param.dataIndex]
    if (!record) return ''
    const lines = [`<strong>${format.encodeHTML(record.taskName)}</strong>`]
    if (record.groupName && groupLabel) {
      lines.push(`${format.encodeHTML(groupLabel)}: ${format.encodeHTML(record.groupName)}`)
    }
    lines.push(`${format.encodeHTML(startLabel)}: ${format.encodeHTML(record.startText)}`)
    lines.push(`${format.encodeHTML(endLabel)}: ${format.encodeHTML(record.endText)}`)
    if (record.metricText !== undefined && metricLabel) {
      lines.push(`${format.encodeHTML(metricLabel)}: ${format.encodeHTML(record.metricText)}`)
    }
    return lines.join('<br/>')
  }

  const seriesOption: CustomSeriesOption = {
    name: resolveFieldDisplayName(taskField),
    type: 'custom',
    renderItem,
    encode: { x: [1, 2], y: 0 },
    data: seriesData
  }

  return {
    title: chartTitleOption(config.title),
    tooltip: { trigger: 'item', formatter: tooltipFormatter },
    grid: {
      top: config.title ? 52 : 24,
      left: 24,
      right: 24,
      bottom: 36,
      outerBoundsMode: 'same',
      outerBoundsContain: 'axisLabel'
    },
    dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'weakFilter' }],
    xAxis: hasTimeAxis ? { type: 'time' } : { type: 'value', scale: true },
    yAxis: { type: 'category', data: categories, inverse: true },
    series: [seriesOption]
  }
}

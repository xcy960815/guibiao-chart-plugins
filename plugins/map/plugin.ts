import type { MapSeriesOption } from 'echarts/charts'
import type { EChartsCoreOption } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'
import type { ChartPluginDefinition, ChartPluginSdk, ChartRenderConfig } from '../../src/sdk-types'

export type PluginConfig = { showLabel?: boolean; roam?: boolean; visualMapColor?: "blue" | "green" | "warm" }

export const validateFields: ChartPluginDefinition<PluginConfig>['validateFields'] = (measureCount, dimensionCount) =>
  measureCount !== 1 || dimensionCount !== 1 ? '地图需要一个地区分组和一个值' : ''

const VISUAL_MAP_COLOR_PRESETS: Record<NonNullable<PluginConfig['visualMapColor']>, [string, string]> = {
  blue: ['#e0f2fe', '#0284c7'],
  green: ['#dcfce7', '#15803d'],
  warm: ['#fef3c7', '#dc2626']
}

/**
 * 渲染中国省级地图。
 * 第一个分组作为地区字段并按省级行政区名称规范化汇总，第一个值字段决定区域色阶深浅；同省份多行数值累加。
 * @param {ChartRenderConfig} config - 图表渲染配置
 * @param {PluginConfig} chartConfig - 地图私有配置
 * @returns {EChartsCoreOption | null} ECharts 配置选项；缺少地区分组、值字段或有效数据时返回 null
 */
export const render = (
  config: ChartRenderConfig,
  chartConfig: PluginConfig = {},
  sdk: ChartPluginSdk
): EChartsCoreOption | null => {
  const { format, resolveFieldDisplayName, chartTitleOption, formatChartValue } = sdk
  const { CHINA_MAP_NAME, ensureChinaMapRegistered, isCanonicalChinaProvince, normalizeChinaProvinceName } = sdk.chinaGeo
  ensureChinaMapRegistered()
  const regionField = config.xAxisFields[0]
  const measureField = config.yAxisFields[0]
  const dimCol = regionField?.columnName
  const measureCol = measureField?.columnName
  if (!dimCol || !measureCol || !config.data || config.data.length === 0) {
    return null
  }

  const aggregated = new Map<string, number>()
  for (const row of config.data) {
    const rawRegion = row[dimCol]
    if (rawRegion === null || rawRegion === undefined || typeof rawRegion === 'object') continue
    const province = normalizeChinaProvinceName(String(rawRegion))
    if (!province || !isCanonicalChinaProvince(province)) continue

    const rawValue = row[measureCol]
    if (rawValue === null || rawValue === undefined || rawValue === '' || typeof rawValue === 'object') continue
    const numeric = typeof rawValue === 'number' ? rawValue : Number(rawValue)
    if (!Number.isFinite(numeric)) continue

    aggregated.set(province, (aggregated.get(province) ?? 0) + numeric)
  }

  if (aggregated.size === 0) {
    return null
  }

  const seriesData = Array.from(aggregated, ([name, value]) => ({ name, value }))
  const values = seriesData.map((item) => item.value)
  const min = Math.min(...values)
  let max = Math.max(...values)
  if (min === max) {
    max = min + 1
  }

  const measureLabel = resolveFieldDisplayName(measureField)
  const displayFormat = measureField.measureRule?.displayFormat
  const presetColors = VISUAL_MAP_COLOR_PRESETS[chartConfig.visualMapColor ?? 'blue']

  const tooltipFormatter = (params: CallbackDataParams | CallbackDataParams[]) => {
    const param = Array.isArray(params) ? params[0] : params
    if (!param) return ''
    const provinceName = format.encodeHTML(param.name || '')
    const raw = param.value
    const numeric = typeof raw === 'number' ? raw : Number(raw)
    if (!Number.isFinite(numeric)) {
      return `${provinceName}<br/>${format.encodeHTML(measureLabel)}: 暂无数据`
    }
    return `${provinceName}<br/>${format.encodeHTML(measureLabel)}: ${formatChartValue(numeric, displayFormat)}`
  }

  const seriesOption: MapSeriesOption = {
    name: measureLabel,
    type: 'map',
    map: CHINA_MAP_NAME,
    roam: Boolean(chartConfig.roam),
    label: { show: Boolean(chartConfig.showLabel) },
    emphasis: { label: { show: true } },
    data: seriesData
  }

  return {
    title: chartTitleOption(config.title),
    tooltip: { trigger: 'item', formatter: tooltipFormatter },
    visualMap: {
      min,
      max,
      orient: 'vertical',
      left: 'left',
      bottom: '10%',
      calculable: true,
      inRange: { color: presetColors }
    },
    series: [seriesOption]
  }
}

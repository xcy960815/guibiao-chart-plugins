import type { EChartsCoreOption, format, graphic } from 'echarts/core'
import type { CallbackDataParams } from 'echarts/types/dist/shared'

export type AnalysisChartPalette =
  | 'default'
  | 'business'
  | 'ocean'
  | 'sunset'
  | 'forest'
  | 'neon'
  | 'fresh'
  | 'morandi'
  | 'retro'

export type AnalysisMeasureDisplayFormat =
  | 'raw'
  | 'integer'
  | 'oneDecimal'
  | 'twoDecimals'
  | 'thousandSeparator'
  | 'thousandSeparatorInteger'
  | 'percent'
  | 'percentOneDecimal'
  | 'percentTwoDecimals'

export type AnalysisDateFillMode = 'ignore' | 'linear' | 'break' | 'zero'

export type AnalysisAxisRange = {
  min?: number
  max?: number
}

export type AnalysisDataCellValue = string | number | boolean | null | undefined
export type AnalysisDataRow = Record<string, AnalysisDataCellValue>

export type AnalysisColumnItem = {
  columnName: string
  columnType: string
  columnComment: string
  displayName: string
  fieldRole?: 'dimension' | 'measure'
  isCustom?: boolean
  expression?: string
}

export type AnalysisDimensionOption = AnalysisColumnItem & {
  dimensionRule?: {
    dateGranularity?: 'year' | 'quarter' | 'month' | 'week' | 'day'
  }
}

export type AnalysisMeasureOption = AnalysisColumnItem & {
  measureRule: {
    aggregation: string
    displayFormat?: AnalysisMeasureDisplayFormat
  }
}

export type AnalysisCommonChartConfig = {
  limit: number
  datasetName?: string
  palette?: AnalysisChartPalette
}

export interface ChartRenderConfig {
  title: string
  data: AnalysisDataRow[]
  xAxisFields: AnalysisDimensionOption[]
  yAxisFields: AnalysisMeasureOption[]
  commonChartConfig?: AnalysisCommonChartConfig | null
}

export interface ChartDataProcessResult {
  xFieldName: string
  measureFields: string[]
  measureDisplayNameMap: Map<string, string>
  seriesDimensionFieldName?: string
  useFold: boolean
  xAxisTitle: string
  yAxisTitle: string
}

export interface ChartCategorySeriesResult {
  xAxisData: string[]
  seriesMap: Map<string, number[]>
  seriesMeasureMap: Map<string, string>
  seriesDisplayNameMap: Map<string, string>
  legendData: string[]
  useFold: boolean
  measureFields: string[]
  xAxisTitle: string
  yAxisTitle: string
}

export type CategorySeries = Map<string, (number | null)[]>

export type AxisTooltipParams = CallbackDataParams & { axisValue?: string | number }

export type ChartHierarchyNode = {
  name: string
  value: number
  children?: ChartHierarchyNode[]
}

/** 宿主向图表插件注入的公共渲染 SDK。 */
export interface ChartPluginSdk {
  format: typeof format
  graphic: typeof graphic
  resolveFieldDisplayName: (
    field: { displayName?: string | null; columnComment?: string | null; columnName?: string | null } | null | undefined
  ) => string
  chartTitleOption: (title: string, reserveBottom?: boolean) => Record<string, string | number | boolean | object>
  formatChartValue: (
    value: string | number,
    displayFormat?: AnalysisMeasureDisplayFormat,
    showPercentage?: boolean
  ) => string
  resolveChartColors: (palette?: AnalysisChartPalette) => string[]
  processChartData: (config: ChartRenderConfig) => ChartDataProcessResult
  fillCategorySeries: (config: ChartRenderConfig) => ChartCategorySeriesResult | null
  categoryNumericValue: (value: CallbackDataParams['value']) => number
  createLineTooltipFormatter: (
    filled: Pick<ChartCategorySeriesResult, 'seriesMeasureMap' | 'seriesDisplayNameMap'>,
    measureDisplayFormatMap: Map<string, AnalysisMeasureDisplayFormat | undefined>
  ) => (params: CallbackDataParams | CallbackDataParams[]) => string
  buildChartHierarchy: (
    rows: AnalysisDataRow[],
    dimensionFields: string[],
    valueField: string
  ) => ChartHierarchyNode[]
  applyDateFillToCategorySeries: (
    xAxisData: string[],
    seriesMap: CategorySeries,
    mode?: AnalysisDateFillMode
  ) => { xAxisData: string[]; seriesMap: CategorySeries; connectNulls?: boolean }
  resolveNumericAxisBounds: (range?: AnalysisAxisRange) => { min?: number; max?: number }
  chinaGeo: {
    CHINA_MAP_NAME: string
    ensureChinaMapRegistered: () => void
    normalizeChinaProvinceName: (raw: string) => string
    isCanonicalChinaProvince: (name: string) => boolean
  }
}

export type ChartPluginConfigScalar = boolean | number | string
export type ChartPluginConfigValue =
  | ChartPluginConfigScalar
  | string[]
  | AnalysisAxisRange
  | undefined

export type ChartPluginConfigRecord = Record<string, ChartPluginConfigValue>

export interface ChartPluginDefinition<TConfig = ChartPluginConfigRecord> {
  validateFields: (measureCount: number, dimensionCount: number, chartName: string) => string
  render: (config: ChartRenderConfig, chartConfig: TConfig, sdk: ChartPluginSdk) => EChartsCoreOption | null
}

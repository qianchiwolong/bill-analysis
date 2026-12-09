import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Table } from 'antd';
import { init, use as registerEcharts, type EChartsCoreOption } from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { DataZoomComponent, GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import {
  aggregateDaily,
  applyBillFilter,
  createEmptyBillFilter,
  formatCny,
  netAmount,
  parseBill,
  type BillFilter,
  type DailyPoint,
} from '../../utils/bill-daily';
import BillFilters from './filters';
import './index.css';

registerEcharts([LineChart, GridComponent, TooltipComponent, LegendComponent, DataZoomComponent, CanvasRenderer]);

const INCOME_COLOR = '#3DFFB0';
const EXPENSE_COLOR = '#FF2D8A';

const BillChart: React.FC<{ csv: string }> = ({ csv }) => {
  const sectionRef = useRef<HTMLElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const dataset = useMemo(() => parseBill(csv), [csv]);
  const [filter, setFilter] = useState<BillFilter>(createEmptyBillFilter);
  const amountInvalid = filter.amountMin != null
    && filter.amountMax != null
    && filter.amountMin > filter.amountMax;
  const dateInvalid = filter.dateStart != null
    && filter.dateEnd != null
    && filter.dateStart > filter.dateEnd;
  const rangeInvalid = amountInvalid || dateInvalid;
  const filtered = useMemo(
    () => (rangeInvalid ? [] : applyBillFilter(dataset.transactions, filter)),
    [dataset, filter, rangeInvalid],
  );
  const series = useMemo(
    () => aggregateDaily(filtered, dataset.skippedForeign),
    [filtered, dataset.skippedForeign],
  );

  useEffect(() => {
    setFilter(createEmptyBillFilter());
  }, [csv]);

  useEffect(() => {
    sectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [csv]);

  useEffect(() => {
    const element = chartRef.current;
    if (!element || series.points.length === 0) return;

    const chart = init(element);
    chart.setOption(buildChartOption(series.points));

    const onResize = () => chart.resize();
    window.addEventListener('resize', onResize);
    const observer = typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(onResize);
    observer?.observe(element);

    return () => {
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
      chart.dispose();
    };
  }, [series]);

  const rangeText = series.activePoints.length > 0
    ? `${series.activePoints[0].date} 至 ${series.activePoints[series.activePoints.length - 1].date}，筛选后 ${series.transactionCount} / ${dataset.transactions.length} 笔`
    : '';
  const gapText = series.continuous
    ? '没有交易的日期在折线上记为 0。明细表列出筛选后的每一笔交易，并带上账单原有字段。'
    : '日期跨度较大，折线只连接有收支的日期。明细表列出筛选后的每一笔交易，并带上账单原有字段。';

  return (
    <section className="app-bill-chart" ref={sectionRef}>
        <h2 className="app-bill-chart-title">按天收支</h2>
        <p className="app-bill-chart-desc">
          按交易日期汇总。正数、存入、贷记记为收入；负数、支出、借记记为支出。没有正负号、只带币种的金额里，退款和还款记为收入，其余记为支出。
        </p>
        {dataset.transactions.length === 0 ? (
          <Alert
            className="app-bill-chart-alert"
            type="warning"
            showIcon
            message="这份账单里没有识别出可按天汇总的金额，CSV 仍可下载。"
          />
        ) : (
          <>
            <BillFilters dataset={dataset} filter={filter} onChange={setFilter} />
            {amountInvalid && (
              <Alert
                className="app-bill-chart-alert"
                type="warning"
                showIcon
                message="最小金额不能大于最大金额。"
              />
            )}
            {dateInvalid && (
              <Alert
                className="app-bill-chart-alert"
                type="warning"
                showIcon
                message="开始日期不能晚于结束日期。"
              />
            )}
            {!rangeInvalid && series.transactionCount === 0 && (
              <Alert
                className="app-bill-chart-alert"
                type="info"
                showIcon
                message="没有符合当前筛选条件的交易。"
              />
            )}
            {!rangeInvalid && series.transactionCount > 0 && (
              <>
            <p className="app-bill-chart-meta">{rangeText}。{gapText}</p>
            {series.skippedForeign > 0 && (
              <Alert
                className="app-bill-chart-alert"
                type="info"
                showIcon
                message={`有 ${series.skippedForeign} 笔非人民币交易没有计入图和表。`}
              />
            )}
            <div className="app-bill-chart-summary">
              <SummaryItem label="收入" value={series.totalIncome} tone="income" />
              <SummaryItem label="支出" value={series.totalExpense} tone="expense" />
              <SummaryItem label="结余" value={netAmount(series.totalIncome, series.totalExpense)} tone="net" />
            </div>
            <div
              ref={chartRef}
              className="app-bill-chart-canvas"
              role="img"
              aria-label="按天收入与支出折线图"
            />
            <h3 className="app-bill-chart-table-title">每日明细</h3>
            <Table<DetailRow>
              size="small"
              rowKey="key"
              columns={detailColumns(dataset.columns)}
              dataSource={filtered.map((transaction, index) => ({
                key: `${transaction.date}-${index}`,
                date: transaction.date,
                values: transaction.values,
              }))}
              pagination={{ pageSize: 10, hideOnSinglePage: true, showSizeChanger: false }}
              scroll={{ x: 160 + dataset.columns.length * 160 }}
            />
              </>
            )}
          </>
        )}
    </section>
  );
};

const SummaryItem: React.FC<{ label: string; value: number; tone: 'income' | 'expense' | 'net' }> = ({ label, value, tone }) => {
  const color = tone === 'income' || (tone === 'net' && value >= 0)
    ? INCOME_COLOR
    : EXPENSE_COLOR;
  return (
    <div className="app-bill-chart-summary-item">
      <div className="app-bill-chart-summary-label">
        <i className={`app-bill-chart-dot app-bill-chart-dot-${tone === 'net' ? (value >= 0 ? 'income' : 'expense') : tone}`} />
        {label}
      </div>
      <div className="app-bill-chart-summary-value" style={{ color }}>{formatCny(value)}</div>
    </div>
  );
};

interface DetailRow {
  key: string;
  date: string;
  values: string[];
}

function detailColumns(headers: string[]) {
  return [
    { title: '日期', dataIndex: 'date', width: 120, fixed: 'left' as const },
    ...headers.map((header, index) => ({
      title: header,
      key: `${header}-${index}`,
      width: 160,
      ellipsis: true,
      render: (_: unknown, row: DetailRow) => row.values[index] || '',
    })),
  ];
}

function buildChartOption(points: DailyPoint[]): EChartsCoreOption {
  const showZoom = points.length > 21;
  return {
    color: [INCOME_COLOR, EXPENSE_COLOR],
    tooltip: {
      trigger: 'axis',
      valueFormatter: (value: unknown) => formatCny(typeof value === 'number' ? value : Number(value ?? 0)),
    },
    legend: {
      top: 0,
      data: ['收入', '支出'],
      textStyle: { color: '#D7F6FF' },
    },
    grid: {
      left: 8,
      right: 16,
      top: 48,
      bottom: showZoom ? 56 : 16,
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: points.map((point) => point.date),
      axisLabel: { hideOverlap: true, color: '#7F9BB3' },
      axisLine: { lineStyle: { color: 'rgba(0, 229, 255, 0.25)' } },
    },
    yAxis: {
      type: 'value',
      min: 0,
      axisLabel: {
        color: '#7F9BB3',
        formatter: (value: number) => formatAxisAmount(value),
      },
      splitLine: { lineStyle: { color: 'rgba(0, 229, 255, 0.08)' } },
    },
    dataZoom: showZoom ? [{ type: 'slider', height: 18, bottom: 8 }] : undefined,
    series: [
      {
        name: '收入',
        type: 'line',
        showSymbol: points.length <= 60,
        symbolSize: 7,
        data: points.map((point) => point.income),
        lineStyle: { width: 2, color: INCOME_COLOR },
        itemStyle: { color: INCOME_COLOR },
        areaStyle: { color: 'rgba(61, 255, 176, 0.12)' },
      },
      {
        name: '支出',
        type: 'line',
        showSymbol: points.length <= 60,
        symbolSize: 7,
        data: points.map((point) => point.expense),
        lineStyle: { width: 2, color: EXPENSE_COLOR },
        itemStyle: { color: EXPENSE_COLOR },
        areaStyle: { color: 'rgba(255, 45, 138, 0.12)' },
      },
    ],
  };
}

function formatAxisAmount(value: number): string {
  if (Math.abs(value) >= 10000) {
    const scaled = value / 10000;
    return `${Number(scaled.toFixed(1))}万`;
  }
  return String(Math.round(value));
}

export default BillChart;

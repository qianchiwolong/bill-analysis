import { Button, InputNumber, Select } from 'antd';
import React from 'react';
import { createEmptyBillFilter, isBillFilterActive, type BillDataset, type BillFilter } from '../../utils/bill-daily';

const BillFilters: React.FC<{
  dataset: BillDataset;
  filter: BillFilter;
  onChange: (filter: BillFilter) => void;
}> = ({ dataset, filter, onChange }) => {
  if (!dataset.dateMin && !dataset.amountField && dataset.groupFields.length === 0) return null;

  return (
    <div className="app-bill-filters">
      <div className="app-bill-filters-heading">
        <span>筛选</span>
        {isBillFilterActive(filter) && (
          <Button type="link" onClick={() => onChange(createEmptyBillFilter())}>清空筛选</Button>
        )}
      </div>
      {dataset.dateMin && dataset.dateMax && (
        <div className="app-bill-filter">
          <span className="app-bill-filter-label">时间范围</span>
          <input
            className="app-bill-filter-date"
            type="date"
            aria-label="开始日期"
            min={dataset.dateMin}
            max={dataset.dateMax}
            value={filter.dateStart ?? ''}
            onChange={(event) => onChange({
              ...filter,
              dateStart: clampDate(event.target.value, dataset.dateMin, dataset.dateMax),
            })}
          />
          <span className="app-bill-filter-sep">至</span>
          <input
            className="app-bill-filter-date"
            type="date"
            aria-label="结束日期"
            min={dataset.dateMin}
            max={dataset.dateMax}
            value={filter.dateEnd ?? ''}
            onChange={(event) => onChange({
              ...filter,
              dateEnd: clampDate(event.target.value, dataset.dateMin, dataset.dateMax),
            })}
          />
          <span className="app-bill-filter-hint">{dataset.dateMin} 至 {dataset.dateMax}</span>
        </div>
      )}
      {dataset.amountField && (
        <div className="app-bill-filter">
          <span className="app-bill-filter-label">{dataset.amountField}</span>
          <InputNumber
            className="app-bill-filter-amount"
            placeholder="最小"
            min={0}
            value={filter.amountMin}
            onChange={(value) => onChange({ ...filter, amountMin: toAmount(value) })}
          />
          <span className="app-bill-filter-sep">至</span>
          <InputNumber
            className="app-bill-filter-amount"
            placeholder="最大"
            min={0}
            value={filter.amountMax}
            onChange={(value) => onChange({ ...filter, amountMax: toAmount(value) })}
          />
          <span className="app-bill-filter-hint">按绝对值，收入和支出都计入</span>
        </div>
      )}
      {dataset.groupFields.map((field) => (
        <div className="app-bill-filter" key={field.name}>
          <span className="app-bill-filter-label">{field.name}</span>
          <Select
            className="app-bill-filter-select"
            mode="multiple"
            allowClear
            showSearch
            optionFilterProp="label"
            maxTagCount="responsive"
            placeholder={`全部${field.name}（${field.options.length}）`}
            value={filter.groups[field.name] ?? []}
            options={field.options.map((option) => ({ label: option, value: option }))}
            onChange={(values) => onChange({
              ...filter,
              groups: { ...filter.groups, [field.name]: values },
            })}
          />
        </div>
      ))}
    </div>
  );
};

function clampDate(value: string, min: string | null, max: string | null): string | null {
  if (!value || !min || !max) return null;
  if (value < min || value > max) return null;
  return value;
}

function toAmount(value: number | string | null): number | null {
  if (value == null || value === '') return null;
  const amount = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(amount) ? amount : null;
}

export default BillFilters;

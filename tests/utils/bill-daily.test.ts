import { describe, expect, test } from 'vitest';

import { aggregateDaily, applyBillFilter, buildDailyCashflow, parseBill } from '../../src/utils/bill-daily';
import abcCsv from '../adapters/abc-debit/result.csv?raw';
import bocCreditCsv from '../adapters/boc-credit/result1.csv?raw';
import bocomCreditCsv from '../adapters/bocom-credit/result.csv?raw';
import bocomDebitCsv from '../adapters/bocom-debit/result.csv?raw';
import cmbCreditCsv from '../adapters/cmb-credit/result.csv?raw';
import cmbDebitCsv from '../adapters/cmb-debit/result.csv?raw';

describe('bill filters', () => {
  test('filters cmb debit by amount range and summary or counterparty', () => {
    const dataset = parseBill(cmbDebitCsv);

    expect(dataset.columns).toEqual(['记账日期', '货币', '交易金额', '联机余额', '交易摘要', '对手信息', '客户摘要']);
    expect(dataset.transactions[0].values[4]).toBe('代发住房公积金');
    expect(dataset.transactions[0].values[5]).toContain('北京住房公积金管理中心');
    expect(dataset.amountField).toBe('交易金额');
    expect(dataset.groupFields.map((field) => field.name)).toEqual(
      expect.arrayContaining(['交易摘要', '对手信息', '客户摘要']),
    );
    expect(dataset.groupFields.find((field) => field.name === '交易摘要')?.options).toContain('快捷支付');

    const dates = dataset.transactions.map((transaction) => transaction.date).sort();
    expect(dataset.dateMin).toBe(dates[0]);
    expect(dataset.dateMax).toBe(dates[dates.length - 1]);
    expect(dataset.dateMin! <= '2024-02-15' && dataset.dateMax! >= '2024-02-15').toBe(true);

    const quickPay = applyBillFilter(dataset.transactions, {
      dateStart: null,
      dateEnd: null,
      amountMin: null,
      amountMax: null,
      groups: { 交易摘要: ['快捷支付'] },
    });
    expect(quickPay.length).toBeGreaterThan(0);
    expect(quickPay.every((transaction) => transaction.fields['交易摘要'] === '快捷支付')).toBe(true);

    const small = applyBillFilter(dataset.transactions, {
      dateStart: null,
      dateEnd: null,
      amountMin: null,
      amountMax: 10,
      groups: {},
    });
    expect(small.length).toBeGreaterThan(0);
    expect(small.length).toBeLessThan(dataset.transactions.length);
    expect(small.every((transaction) => transaction.amountCents <= 1000)).toBe(true);

    const matched = applyBillFilter(dataset.transactions, {
      dateStart: '2024-02-01',
      dateEnd: '2024-02-28',
      amountMin: 1000,
      amountMax: 2000,
      groups: { 交易摘要: ['代发住房公积金'] },
    });
    expect(matched).toHaveLength(1);
    expect(matched[0].date).toBe('2024-02-15');
    expect(aggregateDaily(matched).totalIncome).toBe(1234.56);
    expect(aggregateDaily(matched).totalExpense).toBe(0);
  });

  test('combines amount range with a counterparty group', () => {
    const csv = [
      '记账日期,交易金额,交易摘要,对手信息',
      '2024-02-15,+100.00,工资,公司',
      '2024-02-16,-40.00,快捷支付,肯特瑞',
      '2024-02-17,-80.00,快捷支付,老招',
    ].join('\n');
    const dataset = parseBill(csv);
    const filtered = applyBillFilter(dataset.transactions, {
      dateStart: '2024-02-16',
      dateEnd: '2024-02-17',
      amountMin: 50,
      amountMax: 90,
      groups: { 对手信息: ['老招'], 交易摘要: ['快捷支付'] },
    });

    expect(filtered.map((transaction) => transaction.date)).toEqual(['2024-02-17']);
    expect(aggregateDaily(filtered).activePoints).toEqual([
      { date: '2024-02-17', income: 0, expense: 80 },
    ]);
  });
});

describe('buildDailyCashflow', () => {
  test('sums signed amounts and fills days without transactions', () => {
    const result = buildDailyCashflow([
      '交易日期,交易金额,交易摘要',
      '20240101,+10.00,转入',
      '20240101,-2.50,"超市,水果"',
      '20240103,+1.00,结息',
    ].join('\n'));

    expect(result.transactionCount).toBe(3);
    expect(result.totalIncome).toBe(11);
    expect(result.totalExpense).toBe(2.5);
    expect(result.activePoints).toEqual([
      { date: '2024-01-01', income: 10, expense: 2.5 },
      { date: '2024-01-03', income: 1, expense: 0 },
    ]);
    expect(result.points).toEqual([
      { date: '2024-01-01', income: 10, expense: 2.5 },
      { date: '2024-01-02', income: 0, expense: 0 },
      { date: '2024-01-03', income: 1, expense: 0 },
    ]);
    expect(result.continuous).toBe(true);
  });

  test('uses 存入 and 支出, and skips foreign currency', () => {
    const result = buildDailyCashflow([
      '交易日,存入,支出,币种',
      '2024-01-01,5.24,59.32,CNY',
      '2024-01-02,,6.64,USD',
    ].join('\n'));

    expect(result.skippedForeign).toBe(1);
    expect(result.activePoints).toEqual([
      { date: '2024-01-01', income: 5.24, expense: 59.32 },
    ]);
  });

  test('treats 贷 as income and 借 as expense', () => {
    const result = buildDailyCashflow([
      '交易日期,借贷,交易金额',
      '2024-03-25,贷 Cr,2.33',
      '2024-03-25,借 Dr,7.53',
    ].join('\n'));

    expect(result.activePoints).toEqual([
      { date: '2024-03-25', income: 2.33, expense: 7.53 },
    ]);
  });

  test('classifies unsigned currency amounts by the description', () => {
    const result = buildDailyCashflow([
      '交易日期,交易说明,入账币种/金额',
      '2024-01-02,退货 美团,CNY 10.00',
      '2024-01-02,餐饮,CNY 20.50',
      '2024-01-03,信用卡还款,CNY 5.00',
    ].join('\n'));

    expect(result.activePoints).toEqual([
      { date: '2024-01-02', income: 10, expense: 20.5 },
      { date: '2024-01-03', income: 5, expense: 0 },
    ]);
  });

  test('resolves month/day with the statement month in the title', () => {
    const result = buildDailyCashflow([
      '招商银行信用卡对账单（个人消费卡账户 2025年02月）',
      '交易日,记账日,交易摘要,人民币金额',
      ',02/05,掌上生活还款,-517.50',
      '12/20,12/21,消费,-10.00',
    ].join('\n'));

    expect(result.activePoints.map((point) => point.date)).toEqual(['2024-12-20', '2025-02-05']);
    expect(result.activePoints[1].expense).toBe(517.5);
  });

  test('reads adapter fixtures', () => {
    const abc = buildDailyCashflow(abcCsv);
    expect(abc.activePoints.find((point) => point.date === '2024-02-01')).toMatchObject({ income: 44754.02, expense: 0 });
    expect(abc.activePoints.find((point) => point.date === '2024-02-19')).toMatchObject({ expense: 1.91 });
    expect(abc.points.find((point) => point.date === '2024-02-02')).toMatchObject({ income: 0, expense: 0 });

    const cmbDebit = buildDailyCashflow(cmbDebitCsv);
    expect(cmbDebit.activePoints.find((point) => point.date === '2024-02-15')).toMatchObject({ income: 1234.56 });
    expect(cmbDebit.activePoints.find((point) => point.date === '2024-02-29')).toMatchObject({ expense: 5020.45 });

    const bocomDebit = buildDailyCashflow(bocomDebitCsv);
    expect(bocomDebit.activePoints.find((point) => point.date === '2024-03-25')).toEqual({
      date: '2024-03-25',
      income: 2.33,
      expense: 7.53,
    });

    const bocomCredit = buildDailyCashflow(bocomCreditCsv);
    expect(bocomCredit.activePoints.find((point) => point.date === '2024-01-02')?.income).toBeGreaterThanOrEqual(217.1);

    const bocCredit = buildDailyCashflow(bocCreditCsv);
    expect(bocCredit.activePoints.find((point) => point.date === '0250-02-27')).toMatchObject({ expense: 59.32 });
    expect(bocCredit.activePoints.find((point) => point.date === '0250-04-03')).toBeUndefined();
    expect(bocCredit.skippedForeign).toBeGreaterThan(0);

    const cmbCredit = buildDailyCashflow(cmbCreditCsv);
    expect(cmbCredit.activePoints.find((point) => point.date === '2024-03-05')).toMatchObject({ expense: 517.5 });
  });
});

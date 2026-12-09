import { describe, expect, test } from 'vitest';
import { buildDailyCashflow } from '../../src/utils/bill-daily';
import abcCsv from '../adapters/abc-debit/result.csv?raw';
import bocCreditCsv from '../adapters/boc-credit/result1.csv?raw';
import bocomCreditCsv from '../adapters/bocom-credit/result.csv?raw';
import bocomDebitCsv from '../adapters/bocom-debit/result.csv?raw';
import cmbCreditCsv from '../adapters/cmb-credit/result.csv?raw';
import cmbDebitCsv from '../adapters/cmb-debit/result.csv?raw';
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

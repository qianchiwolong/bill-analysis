import { jsx as _jsx } from "react/jsx-runtime";
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
const setOption = vi.fn();
vi.mock('echarts/core', () => ({
    use: vi.fn(),
    init: vi.fn(() => ({
        setOption,
        resize: vi.fn(),
        dispose: vi.fn(),
    })),
}));
vi.mock('echarts/charts', () => ({ LineChart: {} }));
vi.mock('echarts/components', () => ({
    GridComponent: {},
    TooltipComponent: {},
    LegendComponent: {},
    DataZoomComponent: {},
}));
vi.mock('echarts/renderers', () => ({ CanvasRenderer: {} }));
import BillChart from '../../src/components/bill-chart';
describe('BillChart', () => {
    let container;
    let root;
    beforeEach(() => {
        setOption.mockClear();
        Object.defineProperty(window, 'matchMedia', {
            writable: true,
            value: (query) => ({
                matches: false,
                media: query,
                addListener: () => undefined,
                removeListener: () => undefined,
                addEventListener: () => undefined,
                removeEventListener: () => undefined,
                dispatchEvent: () => false,
            }),
        });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });
    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
    });
    test('renders daily income and expense from csv', async () => {
        const csv = [
            '交易日期,交易金额',
            '20240102,+12.50',
            '20240103,-3.25',
        ].join('\n');
        await act(async () => {
            root.render(_jsx(BillChart, { csv: csv }));
        });
        expect(container.textContent).toContain('按天收支');
        expect(container.textContent).toContain('12.50');
        expect(container.textContent).toContain('3.25');
        expect(container.textContent).toContain('9.25');
        expect(container.textContent).toContain('2024-01-02');
        const option = setOption.mock.calls[0][0];
        expect(option.series.map((item) => item.name)).toEqual(['收入', '支出']);
        expect(option.series[0].data[0]).toBe(12.5);
        expect(option.series[1].data[1]).toBe(3.25);
    });
});

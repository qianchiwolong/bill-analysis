/**
 * 把适配器产出的 CSV 汇总成按天的收入 / 支出。
 *
 * 日期优先用交易日期、交易日，没有再退到记账日期。
 * 金额：
 * - 有「存入 / 支出」列时分别累加
 * - 有「借贷」列时，贷记为收入、借记为支出
 * - 带正负号的金额，正数为收入、负数为支出
 * - 只有币种、没有正负号（交行信用卡邮件）时，退款和还款算收入，其余算支出
 * 非人民币行不进入汇总。
 */

export interface DailyPoint {
  date: string;
  income: number;
  expense: number;
}

export interface DailyCashflow {
  /** 折线用。跨度不大时，中间没有交易的日期补 0 */
  points: DailyPoint[];
  /** 表格用。只保留当天确有收入或支出的日期 */
  activePoints: DailyPoint[];
  totalIncome: number;
  totalExpense: number;
  transactionCount: number;
  skippedForeign: number;
  /** 为 true 时，points 覆盖起止日期之间的每一天 */
  continuous: boolean;
}

export interface BillTransaction {
  date: string;
  incomeCents: number;
  expenseCents: number;
  /** 收入与支出的绝对值之和，用于金额范围筛选 */
  amountCents: number;
  /** 分组筛选用，键是归一化后的列名 */
  fields: Record<string, string>;
  /** 与账单表头顺序一致的原始单元格 */
  values: string[];
}

export interface BillGroupField {
  name: string;
  options: string[];
}

export interface BillDataset {
  /** 账单表头，按原文件顺序 */
  columns: string[];
  /** 纳入分析的最早、最晚交易日，YYYY-MM-DD */
  dateMin: string | null;
  dateMax: string | null;
  transactions: BillTransaction[];
  /** 金额列在账单中的名字，没有可筛金额时为 null */
  amountField: string | null;
  /** 账单里实际出现、且至少有两个不同取值的分组列 */
  groupFields: BillGroupField[];
  skippedForeign: number;
}

export interface BillFilter {
  /** 含首尾。null 表示这一侧不限制 */
  dateStart: string | null;
  dateEnd: string | null;
  amountMin: number | null;
  amountMax: number | null;
  /** 列名 -> 选中的原文。空数组表示这一列不过滤 */
  groups: Record<string, string[]>;
}

const DATE_HEADERS = ['交易日期', '交易日', '记账日期', '银行记账日', '记账日'] as const;
const SPLIT_AMOUNT_HEADERS = ['存入', '支出'] as const;
const AMOUNT_HEADERS = ['交易金额', '人民币金额', '金额', '入账币种/金额', ...SPLIT_AMOUNT_HEADERS] as const;
const DESCRIPTION_HEADERS = ['交易说明', '交易摘要', '客户摘要', '摘要', '交易名称', '附言'] as const;
const CURRENCY_HEADERS = ['币种', '币别', '货币'] as const;
const AMOUNT_PRIORITY = ['交易金额', '人民币金额', '金额', '入账币种/金额'] as const;
const GROUP_FIELD_ORDER = [
  '交易摘要',
  '客户摘要',
  '摘要',
  '交易说明',
  '交易描述',
  '交易名称',
  '交易类型',
  '对手信息',
  '对方账户名',
  '对方户名',
  '交易渠道',
  '渠道',
  '交易地点',
  '借贷',
  '附言',
  '交易附言',
  '卡号末四位',
  '卡号后四位',
  '币种',
  '币别',
  '货币',
] as const;
const INCOME_HINT = /退货|退款|退回|还款|返还|入账|工资|结息|利息|代发|转入|汇入/;
const MAX_FILL_DAYS = 1100;

const EMPTY: DailyCashflow = {
  points: [],
  activePoints: [],
  totalIncome: 0,
  totalExpense: 0,
  transactionCount: 0,
  skippedForeign: 0,
  continuous: false,
};

interface ParsedAmount {
  value: number;
  signed: boolean;
  currency: string | null;
}

export function formatCny(value: number): string {
  return value.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function netAmount(income: number, expense: number): number {
  return (Math.round(income * 100) - Math.round(expense * 100)) / 100;
}

export function buildDailyCashflow(csv: string): DailyCashflow {
  const dataset = parseBill(csv);
  return aggregateDaily(dataset.transactions, dataset.skippedForeign);
}

export function parseBill(csv: string): BillDataset {
  const rows = parseCsv(csv);
  const headerIndex = rows.findIndex(isHeaderRow);
  if (headerIndex < 0) {
    return { columns: [], dateMin: null, dateMax: null, transactions: [], amountField: null, groupFields: [], skippedForeign: 0 };
  }

  const headerMap = indexHeaders(rows[headerIndex]);
  const statement = findStatement(rows.slice(0, headerIndex));
  const dateIndexes = DATE_HEADERS
    .map((name) => headerMap.get(name))
    .filter((index): index is number => index !== undefined);
  const descriptionIndexes = DESCRIPTION_HEADERS
    .map((name) => headerMap.get(name))
    .filter((index): index is number => index !== undefined);
  const currencyIndex = CURRENCY_HEADERS
    .map((name) => headerMap.get(name))
    .find((index): index is number => index !== undefined);
  const depositIndex = headerMap.get('存入');
  const spendIndex = headerMap.get('支出');
  const directionIndex = headerMap.get('借贷');
  const amountIndex = AMOUNT_PRIORITY
    .map((name) => headerMap.get(name))
    .find((index): index is number => index !== undefined);
  const splitAmount = depositIndex !== undefined || spendIndex !== undefined;
  const groupNames = GROUP_FIELD_ORDER.filter((name) => headerMap.has(name));
  const columns = rows[headerIndex]
    .map((header, index) => ({ index, name: header.normalize('NFKC').trim() }))
    .filter((column) => column.name);

  const transactions: BillTransaction[] = [];
  let skippedForeign = 0;

  rows.slice(headerIndex + 1).forEach((row) => {
    const date = pickDate(row, dateIndexes, statement);
    if (!date) return;

    if (currencyIndex !== undefined && !isCny(cell(row, currencyIndex))) {
      skippedForeign += 1;
      return;
    }

    const description = descriptionIndexes.map((index) => cell(row, index)).filter(Boolean).join(' ');
    const flow = splitAmount
      ? flowFromSplit(cell(row, depositIndex), cell(row, spendIndex))
      : flowFromSingle(cell(row, amountIndex), cell(row, directionIndex), description);

    if (flow === 'fx') {
      skippedForeign += 1;
      return;
    }
    if (!flow || (flow.income === 0 && flow.expense === 0)) return;

    const fields: Record<string, string> = {};
    groupNames.forEach((name) => {
      fields[name] = cell(row, headerMap.get(name)).normalize('NFKC').trim();
    });
    transactions.push({
      date,
      incomeCents: flow.income,
      expenseCents: flow.expense,
      amountCents: flow.income + flow.expense,
      fields,
      values: columns.map((column) => cell(row, column.index).normalize('NFKC').trim()),
    });
  });

  const bounds = dateBounds(transactions);
  return {
    columns: columns.map((column) => column.name),
    dateMin: bounds.dateMin,
    dateMax: bounds.dateMax,
    transactions,
    amountField: amountFieldName(headerMap),
    groupFields: buildGroupFields(groupNames, transactions),
    skippedForeign,
  };
}

export function createEmptyBillFilter(): BillFilter {
  return { dateStart: null, dateEnd: null, amountMin: null, amountMax: null, groups: {} };
}

export function isBillFilterActive(filter: BillFilter): boolean {
  if (filter.dateStart != null || filter.dateEnd != null) return true;
  if (filter.amountMin != null || filter.amountMax != null) return true;
  return Object.values(filter.groups).some((values) => values.length > 0);
}

export function applyBillFilter(transactions: BillTransaction[], filter: BillFilter): BillTransaction[] {
  const minCents = filter.amountMin == null ? null : Math.round(filter.amountMin * 100);
  const maxCents = filter.amountMax == null ? null : Math.round(filter.amountMax * 100);
  const activeGroups = Object.entries(filter.groups).filter(([, values]) => values.length > 0);

  return transactions.filter((transaction) => {
    if (filter.dateStart && transaction.date < filter.dateStart) return false;
    if (filter.dateEnd && transaction.date > filter.dateEnd) return false;
    if (minCents != null && transaction.amountCents < minCents) return false;
    if (maxCents != null && transaction.amountCents > maxCents) return false;
    return activeGroups.every(([name, values]) => values.includes(transaction.fields[name] ?? ''));
  });
}

function dateBounds(transactions: BillTransaction[]): { dateMin: string | null; dateMax: string | null } {
  if (transactions.length === 0) return { dateMin: null, dateMax: null };
  return transactions.reduce((bounds, transaction) => ({
    dateMin: transaction.date < bounds.dateMin ? transaction.date : bounds.dateMin,
    dateMax: transaction.date > bounds.dateMax ? transaction.date : bounds.dateMax,
  }), { dateMin: transactions[0].date, dateMax: transactions[0].date });
}

export function aggregateDaily(transactions: BillTransaction[], skippedForeign = 0): DailyCashflow {
  const buckets = new Map<string, { income: number; expense: number }>();
  transactions.forEach((transaction) => {
    const bucket = buckets.get(transaction.date) ?? { income: 0, expense: 0 };
    bucket.income += transaction.incomeCents;
    bucket.expense += transaction.expenseCents;
    buckets.set(transaction.date, bucket);
  });

  const activePoints = [...buckets.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, cents]) => ({
      date,
      income: cents.income / 100,
      expense: cents.expense / 100,
    }));

  if (activePoints.length === 0) {
    return { ...EMPTY, skippedForeign };
  }

  const span = diffDays(activePoints[0].date, activePoints[activePoints.length - 1].date);
  const continuous = span <= MAX_FILL_DAYS;
  const points = continuous ? fillDailyPoints(activePoints, span) : activePoints;
  const totalIncome = [...buckets.values()].reduce((sum, bucket) => sum + bucket.income, 0) / 100;
  const totalExpense = [...buckets.values()].reduce((sum, bucket) => sum + bucket.expense, 0) / 100;

  return {
    points,
    activePoints,
    totalIncome,
    totalExpense,
    transactionCount: transactions.length,
    skippedForeign,
    continuous,
  };
}

function amountFieldName(headerMap: Map<string, number>): string | null {
  const named = AMOUNT_PRIORITY.find((name) => headerMap.has(name));
  if (named === '入账币种/金额') return '入账金额';
  if (named) return named;
  if (headerMap.has('存入') || headerMap.has('支出')) return '交易金额';
  return null;
}

function buildGroupFields(names: readonly string[], transactions: BillTransaction[]): BillGroupField[] {
  return names.flatMap((name) => {
    const counts = new Map<string, number>();
    transactions.forEach((transaction) => {
      const value = transaction.fields[name];
      if (!value) return;
      counts.set(value, (counts.get(value) ?? 0) + 1);
    });
    if (counts.size < 2) return [];
    const options = [...counts.entries()]
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], 'zh'))
      .map(([value]) => value);
    return [{ name, options }];
  });
}

function flowFromSplit(depositRaw: string, spendRaw: string): { income: number; expense: number } | 'fx' | null {
  if (isForeignAmount(depositRaw) || isForeignAmount(spendRaw)) return 'fx';
  return {
    income: toCents(parseAmount(depositRaw)?.value ?? 0),
    expense: toCents(parseAmount(spendRaw)?.value ?? 0),
  };
}

function flowFromSingle(
  amountRaw: string,
  directionRaw: string,
  description: string,
): { income: number; expense: number } | 'fx' | null {
  const parsed = parseAmount(amountRaw);
  if (!parsed || parsed.value === 0) return null;
  if (parsed.currency && !isCny(parsed.currency)) return 'fx';

  const cents = toCents(parsed.value);
  const direction = directionRaw.normalize('NFKC');
  if (direction) {
    if (/贷|\bcr\b/i.test(direction)) return { income: cents, expense: 0 };
    if (/借|\bdr\b/i.test(direction)) return { income: 0, expense: cents };
  }
  if (parsed.value < 0) return { income: 0, expense: cents };
  if (parsed.signed || !parsed.currency) return { income: cents, expense: 0 };
  if (INCOME_HINT.test(description.normalize('NFKC'))) return { income: cents, expense: 0 };
  return { income: 0, expense: cents };
}

function isForeignAmount(raw: string): boolean {
  const parsed = parseAmount(raw);
  return Boolean(parsed?.currency && !isCny(parsed.currency));
}

function parseAmount(raw: string): ParsedAmount | null {
  const compact = raw.normalize('NFKC').trim().replace(/,/g, '').replace(/\s+/g, '');
  if (!compact) return null;

  const currencyMatch = compact.match(/^([A-Za-z]{3})(?=[+-]?\d)/);
  const numMatch = compact.match(/[+-]?\d+(?:\.\d+)?/);
  if (!numMatch) return null;

  const token = numMatch[0];
  const value = Number(token);
  if (!Number.isFinite(value)) return null;

  return {
    value,
    signed: token.startsWith('+') || token.startsWith('-'),
    currency: currencyMatch ? currencyMatch[1].toUpperCase() : null,
  };
}

function toCents(value: number): number {
  return Math.round(Math.abs(value) * 100);
}

function isCny(currency: string): boolean {
  const text = currency.normalize('NFKC').trim();
  if (!text) return true;
  return /^(CNY|RMB|人民币|元)$/i.test(text);
}

function pickDate(
  row: string[],
  dateIndexes: number[],
  statement: { year: number; month: number } | null,
): string | null {
  for (const index of dateIndexes) {
    const date = normalizeDate(cell(row, index), statement);
    if (date) return date;
  }
  return null;
}

function normalizeDate(raw: string, statement: { year: number; month: number } | null): string | null {
  const text = raw.normalize('NFKC').trim();
  if (!text) return null;

  const compact = text.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return toIso(Number(compact[1]), Number(compact[2]), Number(compact[3]));

  const full = text.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (full) return toIso(Number(full[1]), Number(full[2]), Number(full[3]));

  const monthDay = text.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (monthDay && statement) {
    const month = Number(monthDay[1]);
    const year = month > statement.month ? statement.year - 1 : statement.year;
    return toIso(year, month, Number(monthDay[2]));
  }

  return null;
}

function toIso(year: number, month: number, day: number): string | null {
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function findStatement(rows: string[][]): { year: number; month: number } | null {
  const text = rows.map((row) => row.join(' ')).join('\n');
  const matched = text.match(/(\d{4})\s*年\s*(\d{1,2})\s*月/);
  if (!matched) return null;
  const year = Number(matched[1]);
  const month = Number(matched[2]);
  if (year < 1990 || year > 2100 || month < 1 || month > 12) return null;
  return { year, month };
}

function fillDailyPoints(activePoints: DailyPoint[], span: number): DailyPoint[] {
  const byDate = new Map(activePoints.map((point) => [point.date, point]));
  const points: DailyPoint[] = [];
  for (let offset = 0; offset <= span; offset += 1) {
    const date = addDays(activePoints[0].date, offset);
    points.push(byDate.get(date) ?? { date, income: 0, expense: 0 });
  }
  return points;
}

function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return toIso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()) ?? isoDate;
}

function diffDays(start: string, end: string): number {
  const [startYear, startMonth, startDay] = start.split('-').map(Number);
  const [endYear, endMonth, endDay] = end.split('-').map(Number);
  const startTime = Date.UTC(startYear, startMonth - 1, startDay);
  const endTime = Date.UTC(endYear, endMonth - 1, endDay);
  return Math.round((endTime - startTime) / 86400000);
}

function isHeaderRow(row: string[]): boolean {
  const names = new Set(row.map(normalizeHeader));
  const hasDate = DATE_HEADERS.some((name) => names.has(name));
  const hasAmount = AMOUNT_HEADERS.some((name) => names.has(name));
  return hasDate && hasAmount;
}

function indexHeaders(row: string[]): Map<string, number> {
  const headerMap = new Map<string, number>();
  row.forEach((name, index) => {
    const key = normalizeHeader(name);
    if (key && !headerMap.has(key)) headerMap.set(key, index);
  });
  return headerMap;
}

function normalizeHeader(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, '');
}

function cell(row: string[], index: number | undefined): string {
  if (index === undefined) return '';
  return row[index] ?? '';
}

function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      field = '';
      pushRow(rows, row);
      row = [];
    } else if (char !== '\r') {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    pushRow(rows, row);
  }

  return rows;
}

function pushRow(rows: string[][], row: string[]) {
  if (row.some((item) => item.trim())) rows.push(row);
}

export type BankFamily = 'abc' | 'boc' | 'bocom' | 'cmb';

export const BANK_MARKS: Record<BankFamily, { label: string; color: string; title: string }> = {
  abc: { label: '农', color: '#1DFF9F', title: '农业银行' },
  boc: { label: '中', color: '#FF3355', title: '中国银行' },
  bocom: { label: '交', color: '#4DA3FF', title: '交通银行' },
  cmb: { label: '招', color: '#FF4D6A', title: '招商银行' },
};

export function bankFamily(key: string): BankFamily {
  if (key.startsWith('bocom')) return 'bocom';
  if (key.startsWith('boc')) return 'boc';
  if (key.startsWith('cmb')) return 'cmb';
  return 'abc';
}

export function bankAccent(key: string): string {
  return BANK_MARKS[bankFamily(key)].color;
}

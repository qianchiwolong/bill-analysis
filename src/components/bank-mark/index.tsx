import React from 'react';
import { BANK_MARKS, bankFamily } from './meta';
import './index.css';

const BankMark: React.FC<{ bankKey: string; size?: number }> = ({ bankKey, size = 44 }) => {
  const family = bankFamily(bankKey);
  const mark = BANK_MARKS[family];
  return (
    <svg
      className={`app-bank-mark app-bank-mark-${family}`}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label={mark.title}
    >
      {family === 'abc' && (
        <polygon points="24,3 43,14 43,34 24,45 5,34 5,14" fill="#06140F" stroke={mark.color} strokeWidth="1.6" />
      )}
      {family === 'boc' && (
        <circle cx="24" cy="24" r="19" fill="#1A060C" stroke={mark.color} strokeWidth="1.6" />
      )}
      {family === 'bocom' && (
        <polygon points="24,3 45,24 24,45 3,24" fill="#06101C" stroke={mark.color} strokeWidth="1.6" />
      )}
      {family === 'cmb' && (
        <path d="M8 8 H34 L40 14 V40 H14 L8 34 Z" fill="#1A0810" stroke={mark.color} strokeWidth="1.6" />
      )}
      <text
        x="24"
        y="29"
        textAnchor="middle"
        fill={mark.color}
        fontSize="16"
        fontWeight="700"
        fontFamily="PingFang SC, Microsoft YaHei, sans-serif"
      >
        {mark.label}
      </text>
    </svg>
  );
};

export default BankMark;

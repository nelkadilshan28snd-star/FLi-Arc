import React, { useState } from 'react';
import bankLogoData from './sri_lanka_bank_logos.json';

const BANKS = bankLogoData.banks.map(bank => ({
  ...bank,
  normalizedNames: [bank.name, bank.short_name, bank.id.replace(/_bank$/, '')]
    .map(value => value.toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
}));

const FALLBACK_MARKS = {
  pan_asia_bank: 'PABC',
  sampath_bank: 'SA',
  seylan_bank: 'SE',
  boc_bank: 'BOC',
  hnb_bank: 'HNB',
  peoples_bank: 'PB',
  cargills_bank: 'CB'
};

function findBank(bankName) {
  const normalizedName = String(bankName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!normalizedName) return null;

  return BANKS.find(bank => bank.normalizedNames.some(name => normalizedName.includes(name))) || null;
}

export default function BankLogo({ bankName, size = 'sm' }) {
  const bank = findBank(bankName);
  const [failedBankId, setFailedBankId] = useState(null);

  if (!bank) return null;

  const dimensions = size === 'md' ? 'h-8 w-8' : 'h-6 w-6';
  const imageFailed = failedBankId === bank.id;

  return (
    <span
      className={`inline-flex ${dimensions} shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-white p-0.5 shadow-sm dark:border-slate-700`}
      title={bank.name}
    >
      {imageFailed ? (
        <span className="text-[8px] font-black leading-none text-[#0D2B5B]" aria-label={`${bank.name} logo`}>
          {FALLBACK_MARKS[bank.id] || bank.short_name.slice(0, 3).toUpperCase()}
        </span>
      ) : (
        <img
          src={bank.logo_url}
          alt={`${bank.name} logo`}
          className="h-full w-full object-contain"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedBankId(bank.id)}
        />
      )}
    </span>
  );
}

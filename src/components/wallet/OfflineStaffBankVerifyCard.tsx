'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, Building2, Loader2 } from 'lucide-react';
import { resolveApiUrl } from '@/lib/api-client';

interface BankOption {
  code: string;
  name: string;
}

interface OfflineStaffBankVerifyCardProps {
  employeeId: string;
  employeeName: string;
  isOfflineStaff?: boolean;
  currentBankName?: string | null;
  currentAccountNumber?: string | null;
  currentAccountName?: string | null;
  onVerified?: () => void | Promise<void>;
}

export function OfflineStaffBankVerifyCard({
  employeeId,
  employeeName,
  isOfflineStaff,
  currentBankName,
  currentAccountNumber,
  currentAccountName,
  onVerified,
}: OfflineStaffBankVerifyCardProps) {
  const [banks, setBanks] = useState<BankOption[]>([]);
  const [bankCode, setBankCode] = useState('');
  const [accountNumber, setAccountNumber] = useState(
    currentAccountNumber && /^\d{10}$/.test(currentAccountNumber) ? currentAccountNumber : ''
  );
  const [resolvedName, setResolvedName] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  useEffect(() => {
    if (!isOfflineStaff || !editorOpen || banks.length > 0) return;
    fetch(resolveApiUrl('/api/wallet/banks'), { credentials: 'include' })
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data?.banks)) {
          setBanks(data.banks);
        }
      })
      .catch(() => {});
  }, [isOfflineStaff, editorOpen, banks.length]);

  useEffect(() => {
    if (!isOfflineStaff || !editorOpen) return;
    if (!/^\d{10}$/.test(accountNumber) || !bankCode) {
      setResolvedName(null);
      return;
    }
    let cancelled = false;
    setResolving(true);
    setError(null);
    fetch(
      resolveApiUrl(
        `/api/wallet/banks/resolve?accountNumber=${encodeURIComponent(accountNumber)}&bankCode=${encodeURIComponent(bankCode)}`
      ),
      { credentials: 'include' }
    )
      .then((res) => res.json().then((d) => ({ ok: res.ok, d })))
      .then(({ ok, d }) => {
        if (cancelled) return;
        if (!ok) {
          setResolvedName(null);
          setError(d?.error || d?.message || 'Could not resolve bank account name.');
        } else {
          setResolvedName(d?.accountName || null);
        }
      })
      .catch(() => {
        if (!cancelled) setResolvedName(null);
      })
      .finally(() => {
        if (!cancelled) setResolving(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accountNumber, bankCode, editorOpen, isOfflineStaff]);

  if (!isOfflineStaff) return null;

  const hasValidCurrentAccount =
    Boolean(currentAccountNumber) && /^\d{10}$/.test(String(currentAccountNumber)) && currentBankName !== 'Nill';
  const selectedBankName = banks.find((b) => b.code === bankCode)?.name || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!/^\d{10}$/.test(accountNumber) || !bankCode) {
      setError('Select a bank and enter a valid 10-digit NUBAN account number.');
      return;
    }
    if (!password.trim()) {
      setError('Enter your password to confirm bank verification.');
      return;
    }
    try {
      setSaving(true);
      const res = await fetch(resolveApiUrl(`/api/wallet/staff/${encodeURIComponent(employeeId)}/verify-bank`), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountNumber,
          bankCode,
          bankName: selectedBankName,
          password,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || json?.message || 'Could not verify bank account.');
      }
      setSuccess(
        `Verified ${json.accountName} (${json.bankName || selectedBankName} · ••••${json.lastFour}) for direct salary payout.`
      );
      setPassword('');
      setEditorOpen(false);
      await onVerified?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bank verification failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        marginBottom: 12,
        padding: '11px 12px',
        borderRadius: 8,
        border: `1px solid ${hasValidCurrentAccount ? '#a7f3d0' : '#fde68a'}`,
        background: hasValidCurrentAccount ? '#ecfdf5' : '#fffbeb',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 9.5,
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '.04em',
              color: hasValidCurrentAccount ? '#047857' : '#b45309',
            }}
          >
            {hasValidCurrentAccount ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
            <span>Offline Staff Direct-Pay Bank</span>
          </div>
          <div style={{ marginTop: 3, fontSize: 11, fontWeight: 600, color: '#0f172a' }}>
            {hasValidCurrentAccount
              ? `${currentAccountName || employeeName} · ${currentBankName || 'Verified Bank'} · ••••${String(currentAccountNumber).slice(-4)}`
              : 'No verified bank account — required so GMD salary approval pays directly to bank.'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditorOpen((v) => !v);
            setError(null);
          }}
          style={{
            flexShrink: 0,
            padding: '5px 10px',
            borderRadius: 6,
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            color: '#0f172a',
            fontSize: 10,
            fontWeight: 700,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
          }}
        >
          <Building2 size={11} />
          <span>{editorOpen ? 'Close' : hasValidCurrentAccount ? 'Update & Verify' : 'Enter & Verify Bank'}</span>
        </button>
      </div>

      {success && (
        <div style={{ marginTop: 8, padding: '6px 8px', borderRadius: 6, background: '#dcfce7', color: '#166534', fontSize: 10, fontWeight: 600 }}>
          {success}
        </div>
      )}

      {editorOpen && (
        <form onSubmit={handleSubmit} style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid #e2e8f0', display: 'grid', gap: 8 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label style={{ display: 'grid', gap: 3, fontSize: 10, fontWeight: 700, color: '#334155' }}>
              <span>Bank</span>
              <select
                value={bankCode}
                onChange={(e) => setBankCode(e.target.value)}
                required
                style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: 11 }}
              >
                <option value="">Select bank...</option>
                {banks.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'grid', gap: 3, fontSize: 10, fontWeight: 700, color: '#334155' }}>
              <span>10-Digit Account Number</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="0123456789"
                required
                style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: 11 }}
              />
            </label>
          </div>

          {resolving && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10, color: '#64748b' }}>
              <Loader2 size={11} className="animate-spin" />
              <span>Resolving account name with Monnify...</span>
            </div>
          )}
          {resolvedName && (
            <div style={{ padding: '6px 8px', borderRadius: 6, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 10.5, color: '#0f172a' }}>
              Account Name: <strong>{resolvedName}</strong>
            </div>
          )}

          <label style={{ display: 'grid', gap: 3, fontSize: 10, fontWeight: 700, color: '#334155' }}>
            <span>Your Executive / HR Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Confirm with your login password"
              required
              style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: 11 }}
            />
          </label>

          {error && (
            <div style={{ padding: '6px 8px', borderRadius: 6, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 10, fontWeight: 600 }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="submit"
              disabled={saving || resolving}
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                border: '1px solid #ea580c',
                background: '#ea580c',
                color: '#ffffff',
                fontSize: 10.5,
                fontWeight: 700,
                cursor: saving ? 'wait' : 'pointer',
              }}
            >
              {saving ? 'Verifying...' : 'Verify & Save Bank Account'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PlusCircle,
  Search,
  RefreshCw,
  ArrowDownRight,
  ArrowUpRight,
  Smartphone,
  CheckCircle2,
  XCircle,
  Eye,
  Copy,
  Check,
  X,
} from 'lucide-react';
import BalanceCard from '../components/dashboard/BalanceCard';
import RecentPayments from '../components/dashboard/RecentPayments';
import { useDashboardData } from '../hooks/useDashboardData';
import { adminApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../utils/formatters';
import WithdrawalSuccessModal from '../components/modals/WithdrawalSuccessModal';
import FundBetAccountModal from '../components/modals/FundBetAccountModal';

export default function WalletPage() {
  const navigate = useNavigate();
  const { admin, setConnectModalOpen } = useAuth();
  const isSuperAdmin = Boolean(
    admin?.isSuperAdmin || admin?.role === 'ROLE_SUPER_ADMIN'
  );
  const connectedAcc = admin?.connectedBetauraAccount;
  const { data, refresh } = useDashboardData();
  const [withdrawForm, setWithdrawForm] = useState({
    amount: '200',
    provider: 'MTN_MOMO',
    destination_account: connectedAcc?.phone_number || '+233540000001',
  });
  const [topupAmount, setTopupAmount] = useState('500');
  const [txId, setTxId] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [successWithdrawData, setSuccessWithdrawData] = useState(null);
  const [fundModalOpen, setFundModalOpen] = useState(false);
  const [platformTxs, setPlatformTxs] = useState([]);
  const [txTotal, setTxTotal] = useState(0);
  const [loadingTxs, setLoadingTxs] = useState(false);
  const [txSearch, setTxSearch] = useState('');
  const [txType, setTxType] = useState('');
  const [txStatus, setTxStatus] = useState('');
  const [txPage, setTxPage] = useState(0);
  const PAGE_SIZE = 50;

  // Manual Mobile Money Deposits Verification Queue State
  const [manualDeposits, setManualDeposits] = useState([]);
  const [manualSummary, setManualSummary] = useState({
    pending_count: 0,
    approved_count: 0,
    rejected_count: 0,
    approved_total: 0,
    approved_today: 0,
  });
  const [manualFilter, setManualFilter] = useState('PENDING');
  const [loadingManual, setLoadingManual] = useState(false);
  const [processingDepId, setProcessingDepId] = useState(null);
  const [previewDeposit, setPreviewDeposit] = useState(null);
  const [copiedTxId, setCopiedTxId] = useState(null);

  const fetchManualDeposits = useCallback(async (statusFilter = 'PENDING') => {
    setLoadingManual(true);
    try {
      const res = await adminApi.getManualDeposits({
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        limit: 100,
      });
      setManualDeposits(res.data?.items || []);
      if (res.data?.summary) {
        setManualSummary(res.data.summary);
      }
    } catch (err) {
      console.error('Failed to load manual deposits:', err);
    } finally {
      setLoadingManual(false);
    }
  }, []);

  const handleApproveManualDeposit = async (dep) => {
    const ok = window.confirm(
      `Confirm you have received ${formatCurrency(dep.amount)} from ${dep.username || dep.phone_number} (TxID: ${dep.transaction_id}) on Telecel Cash 0509418063 (KWABENA NTIAMOAH)?\n\nApproving will credit their wallet AND add ${formatCurrency(dep.amount)} to your Manual Deposits card.`
    );
    if (!ok) return;
    setProcessingDepId(dep.id);
    try {
      const res = await adminApi.approveManualDeposit(dep.id);
      setMsg(res.data?.message || `Approved manual deposit ${dep.reference}!`);
      setPreviewDeposit(null);
      await Promise.all([
        fetchManualDeposits(manualFilter),
        fetchPlatformTransactions(txPage, txSearch, txType, txStatus),
        refresh(),
      ]);
    } catch (err) {
      setMsg(`Error approving deposit: ${err.response?.data?.detail || err.message}`);
    } finally {
      setProcessingDepId(null);
    }
  };

  const handleRejectManualDeposit = async (dep) => {
    const reason = window.prompt(
      `Enter rejection reason for ${dep.username || dep.phone_number} (${formatCurrency(dep.amount)} | TxID: ${dep.transaction_id}):`,
      'Transaction ID or screenshot could not be verified on Telecel Cash.'
    );
    if (reason === null) return;
    setProcessingDepId(dep.id);
    try {
      const res = await adminApi.rejectManualDeposit(dep.id, {
        admin_notes: reason.trim() || undefined,
      });
      setMsg(res.data?.message || `Rejected manual deposit ${dep.reference}.`);
      setPreviewDeposit(null);
      await Promise.all([fetchManualDeposits(manualFilter), refresh()]);
    } catch (err) {
      setMsg(`Error rejecting deposit: ${err.response?.data?.detail || err.message}`);
    } finally {
      setProcessingDepId(null);
    }
  };

  const fetchPlatformTransactions = useCallback(
    async (page = 0, search = '', type = '', status = '') => {
      setLoadingTxs(true);
      try {
        const res = await adminApi.getAdminTransactions({
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
          search: search.trim() || undefined,
          type: type || undefined,
          status: status || undefined,
        });
        setPlatformTxs(res.data?.items || []);
        setTxTotal(res.data?.total || 0);
      } catch (err) {
        console.error('Failed to load platform transactions:', err);
      } finally {
        setLoadingTxs(false);
      }
    },
    []
  );

  useEffect(() => {
    if (isSuperAdmin) {
      fetchPlatformTransactions(txPage, txSearch, txType, txStatus);
    }
  }, [isSuperAdmin, txPage, txType, txStatus, fetchPlatformTransactions]);

  useEffect(() => {
    if (isSuperAdmin) {
      fetchManualDeposits(manualFilter);
    }
  }, [isSuperAdmin, manualFilter, fetchManualDeposits]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setTxPage(0);
    fetchPlatformTransactions(0, txSearch, txType, txStatus);
  };

  async function handleWithdraw(e) {
    e.preventDefault();
    try {
      setBusy(true);
      setMsg('Processing simulated withdrawal...');
      const res = await adminApi.adminWithdraw({
        amount: Number(withdrawForm.amount),
        provider: withdrawForm.provider,
        destination_account: withdrawForm.destination_account,
      });
      setSuccessWithdrawData(res.data);
      setMsg(
        `Withdrawal processed: Ref ${res.data.reference} (${formatCurrency(
          Math.abs(res.data.amount)
        )})`
      );
      await refresh();
    } catch (err) {
      setMsg(
        `Error: ${
          err.response?.data?.message ||
          err.response?.data?.detail ||
          err.message
        }`
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleTopup(e) {
    e.preventDefault();
    try {
      setBusy(true);
      setMsg('Crediting wallet via /api/v1/wallet/deposit/demo-topup...');
      const res = await adminApi.demoTopup({
        amount: Number(topupAmount),
        provider: 'MTN_MOMO',
      });
      setMsg(`Wallet credited! New Balance: ${formatCurrency(res.data.balance)}`);
      await refresh();
    } catch (err) {
      setMsg(`Error: ${err.response?.data?.detail || err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveWithdrawal(e) {
    e.preventDefault();
    if (!txId.trim()) return;
    try {
      setBusy(true);
      const res = await adminApi.approveWithdrawal(txId.trim());
      setMsg(`Approved: ${res.data.status} (Ref: ${res.data.reference})`);
      await refresh();
    } catch (err) {
      setMsg(`Error: ${err.response?.data?.detail || err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-gray-900">
            Wallet, Deposits &amp; Withdrawals
          </h2>
          <p className="text-xs text-gray-400 mt-0.5">
            ACID wallet ledger wired to /api/v1/wallet/* &amp; /api/v1/admin/*
          </p>
        </div>

        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setFundModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#00b074] hover:bg-[#0a873c] text-white px-3.5 py-2 text-xs font-extrabold transition shadow-xs"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Fund Connected Bet Account</span>
          </button>
        )}
      </div>

      {msg && (
        <div className="rounded-xl bg-[#d9f3ea] text-[#00b074] px-4 py-3 text-xs font-bold">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <BalanceCard
            totalBalance={data.totalBalance}
            todayGain={data.todayGain}
            liveFunds={data.liveFunds}
            liveFundsToday={data.liveFundsToday}
            manualFunds={data.manualFunds}
            manualFundsToday={data.manualFundsToday}
            pendingManualDeposits={data.pendingManualDeposits}
            onOpenManualDeposits={() => navigate('/manual-deposits')}
            label={isSuperAdmin ? 'Total Balance' : 'Total Referral Earnings'}
            subLabel={isSuperAdmin ? 'Today' : 'Referral Bonus Today'}
            isSuperAdmin={isSuperAdmin}
          />

          {/* Request Withdrawal (/api/v1/wallet/withdraw) */}
          <form
            onSubmit={handleWithdraw}
            className="bg-white rounded-2xl p-5 shadow-xs border border-gray-100 space-y-3"
          >
            <h3 className="text-sm font-bold text-gray-900">
              Withdraw Funds (/api/v1/wallet/withdraw)
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                step="0.01"
                placeholder="Amount (GH₵)"
                value={withdrawForm.amount}
                onChange={(e) =>
                  setWithdrawForm({ ...withdrawForm, amount: e.target.value })
                }
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
              />
              <select
                value={withdrawForm.provider}
                onChange={(e) =>
                  setWithdrawForm({ ...withdrawForm, provider: e.target.value })
                }
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
              >
                <option value="MTN_MOMO">MTN MoMo</option>
                <option value="TELECEL_CASH">Telecel Cash</option>
                <option value="AT_MONEY">AT Money</option>
              </select>
            </div>
            <input
              type="text"
              placeholder="Destination Mobile Number"
              value={withdrawForm.destination_account}
              onChange={(e) =>
                setWithdrawForm({
                  ...withdrawForm,
                  destination_account: e.target.value,
                })
              }
              className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#00b074] text-white py-2.5 text-xs font-bold hover:bg-[#0a873c] transition disabled:opacity-50"
            >
              Initiate Withdrawal
            </button>
          </form>

          {/* Mobile Money Telco Auto-Settlement Gateway (Coming Soon) */}
          <div className="bg-white rounded-2xl p-5 shadow-xs border border-gray-100 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900">
                Direct Telco Mobile Money Gateway (MTN / Telecel / AT)
              </h3>
              <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase tracking-wider">
                Coming Soon
              </span>
            </div>
            <p className="text-xs text-gray-400">
              Automated USSD push & instant telco merchant settlement integration is coming soon.
            </p>
          </div>

          {/* High-Value Withdrawal Release (/api/v1/admin/finance/withdrawals/{id}/approve) */}
          <form
            onSubmit={handleApproveWithdrawal}
            className="bg-white rounded-2xl p-5 shadow-xs border border-gray-100 space-y-3"
          >
            <h3 className="text-sm font-bold text-gray-900">
              Approve High-Value Withdrawal (&gt; GH₵ 2,000)
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Transaction UUID"
                value={txId}
                onChange={(e) => setTxId(e.target.value)}
                className="flex-1 rounded-xl border border-gray-200 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#00b074] text-white px-4 py-2 text-xs font-bold shrink-0"
              >
                Approve
              </button>
            </div>
          </form>
        </div>

        <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-xs border border-gray-100">
          <RecentPayments
            payments={data.recentPayments}
            title={isSuperAdmin ? 'Recent Payments' : 'Recent Referral Commissions'}
          />
        </div>
      </div>

      {/* Super Admin Manual Mobile Money Deposits Verification Queue */}
      {isSuperAdmin && (
        <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-xs border border-gray-100 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-700 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base sm:text-lg font-extrabold text-gray-900">
                    Manual Mobile Money Deposits (Telecel 0509418063)
                  </h3>
                  {manualSummary.pending_count > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-800 animate-pulse">
                      {manualSummary.pending_count} Pending Review
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-400 mt-0.5">
                  Verify punter screenshot &amp; Transaction ID before approving. Funds ONLY enter your Manual Deposits card &amp; punter wallet upon approval.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                fetchManualDeposits(manualFilter);
                refresh();
              }}
              disabled={loadingManual}
              className="p-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-100 text-gray-700 transition flex items-center gap-1.5 text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingManual ? 'animate-spin text-cyan-600' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {/* Summary Mini KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
              <span className="text-[10px] font-extrabold uppercase text-amber-700 block">
                Pending Review
              </span>
              <span className="text-lg font-black text-amber-900 mt-0.5 block">
                {manualSummary.pending_count}
              </span>
            </div>
            <div className="rounded-xl bg-cyan-50 border border-cyan-200 p-3">
              <span className="text-[10px] font-extrabold uppercase text-cyan-700 block">
                Approved Total (Manual Card)
              </span>
              <span className="text-lg font-black text-cyan-900 mt-0.5 block">
                {formatCurrency(manualSummary.approved_total)}
              </span>
            </div>
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
              <span className="text-[10px] font-extrabold uppercase text-emerald-700 block">
                Approved Today
              </span>
              <span className="text-lg font-black text-emerald-900 mt-0.5 block">
                {formatCurrency(manualSummary.approved_today)}
              </span>
            </div>
            <div className="rounded-xl bg-gray-50 border border-gray-200 p-3">
              <span className="text-[10px] font-extrabold uppercase text-gray-500 block">
                Approved / Rejected
              </span>
              <span className="text-lg font-black text-gray-900 mt-0.5 block">
                {manualSummary.approved_count} / {manualSummary.rejected_count}
              </span>
            </div>
          </div>

          {/* Status Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'PENDING', label: `Pending (${manualSummary.pending_count})` },
              { id: 'APPROVED', label: `Approved (${manualSummary.approved_count})` },
              { id: 'REJECTED', label: `Rejected (${manualSummary.rejected_count})` },
              { id: 'ALL', label: 'All Submissions' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setManualFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  manualFilter === tab.id
                    ? 'bg-gray-900 text-white shadow-xs'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Deposits Queue Table */}
          <div className="rounded-xl border border-gray-100 overflow-hidden">
            {loadingManual ? (
              <div className="py-12 text-center text-xs text-gray-400">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-cyan-600" />
                Loading manual deposit submissions...
              </div>
            ) : manualDeposits.length === 0 ? (
              <div className="py-10 text-center text-xs text-gray-400">
                No {manualFilter !== 'ALL' ? manualFilter.toLowerCase() : ''} manual deposits found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-[10px] uppercase font-bold text-gray-400 border-b border-gray-100">
                    <tr>
                      <th className="py-3 px-3.5">Submitted</th>
                      <th className="py-3 px-3.5">Punter</th>
                      <th className="py-3 px-3.5 text-right">Amount</th>
                      <th className="py-3 px-3.5">Transaction ID &amp; Sender</th>
                      <th className="py-3 px-3.5 text-center">Screenshot</th>
                      <th className="py-3 px-3.5 text-center">Status</th>
                      <th className="py-3 px-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 font-medium">
                    {manualDeposits.map((dep) => {
                      const isPending = dep.status === 'PENDING';
                      const isProcessing = processingDepId === dep.id;
                      return (
                        <tr key={dep.id} className="hover:bg-gray-50/80 transition">
                          <td className="py-3 px-3.5 text-gray-500 whitespace-nowrap font-mono text-[11px]">
                            {dep.created_at
                              ? new Date(dep.created_at).toLocaleString('en-GB', {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : '—'}
                            <span className="block text-[10px] text-gray-400">{dep.reference}</span>
                          </td>
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <span className="font-extrabold text-gray-900 block">
                              {dep.username || 'Punter'}
                            </span>
                            <span className="text-[11px] text-gray-400 font-mono block">
                              {dep.phone_number || '—'}
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-right font-black font-mono text-sm text-gray-900 whitespace-nowrap">
                            {formatCurrency(dep.amount)}
                          </td>
                          <td className="py-3 px-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-extrabold text-cyan-800 bg-cyan-50 border border-cyan-200 px-2 py-0.5 rounded">
                                {dep.transaction_id}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(dep.transaction_id);
                                  setCopiedTxId(dep.id);
                                  setTimeout(() => setCopiedTxId(null), 1500);
                                }}
                                className="p-1 text-gray-400 hover:text-gray-700 cursor-pointer"
                                title="Copy Transaction ID"
                              >
                                {copiedTxId === dep.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                            <span className="text-[10.5px] text-gray-500 block mt-0.5">
                              From: <span className="font-mono font-bold">{dep.sender_phone || dep.phone_number}</span>
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-center">
                            {dep.screenshot_data ? (
                              <button
                                type="button"
                                onClick={() => setPreviewDeposit(dep)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gray-900 hover:bg-gray-800 text-white text-[11px] font-bold transition cursor-pointer shadow-xs"
                              >
                                <Eye className="w-3.5 h-3.5 text-cyan-300" />
                                <span>View Proof</span>
                              </button>
                            ) : (
                              <span className="text-gray-400 text-[11px]">None</span>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-center whitespace-nowrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                dep.status === 'APPROVED'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : dep.status === 'REJECTED'
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {dep.status}
                            </span>
                            {dep.admin_notes && (
                              <span
                                className="block text-[10px] text-gray-400 max-w-[140px] truncate mx-auto mt-0.5"
                                title={dep.admin_notes}
                              >
                                {dep.admin_notes}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-right whitespace-nowrap">
                            {isPending ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isProcessing}
                                  onClick={() => handleApproveManualDeposit(dep)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#00b074] hover:bg-[#0a873c] text-white text-[11px] font-extrabold transition disabled:opacity-50 cursor-pointer shadow-xs"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{isProcessing ? 'Saving...' : 'Approve'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isProcessing}
                                  onClick={() => handleRejectManualDeposit(dep)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold transition disabled:opacity-50 cursor-pointer shadow-xs"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Reject</span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-gray-400">
                                {dep.reviewed_by ? `By ${dep.reviewed_by}` : 'Reviewed'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Platform Punters Transaction Ledger */}
      {isSuperAdmin && (
        <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-xs border border-gray-100 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-extrabold text-gray-900">
                  Platform Punters Transaction Ledger
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-[#d9f3ea] text-[#00b074]">
                  {txTotal} Record{txTotal === 1 ? '' : 's'}
                </span>
              </div>
              <p className="text-xs text-gray-400 mt-0.5">
                Live double-entry audit trail across all punters (Deposits, Withdrawals, Bets, Payouts, Bonuses)
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fetchPlatformTransactions(txPage, txSearch, txType, txStatus)}
                disabled={loadingTxs}
                className="p-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-100 text-gray-700 transition flex items-center gap-1.5 text-xs font-bold cursor-pointer"
                title="Refresh Ledger"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingTxs ? 'animate-spin text-[#00b074]' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-50 p-3 rounded-xl border border-gray-100">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 flex-1 min-w-[240px] max-w-md">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search phone, username, reference..."
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-medium placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#00b074]"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-[#00b074] hover:bg-[#0a873c] text-white text-xs font-bold transition shrink-0 cursor-pointer"
              >
                Search
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={txType}
                onChange={(e) => {
                  setTxType(e.target.value);
                  setTxPage(0);
                }}
                className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#00b074]"
              >
                <option value="">All Types</option>
                <option value="DEPOSIT">Deposits</option>
                <option value="WITHDRAWAL">Withdrawals</option>
                <option value="STAKE">Bets / Stakes</option>
                <option value="PAYOUT">Wins / Payouts</option>
                <option value="BONUS">Bonuses</option>
                <option value="ADJUSTMENT">Adjustments</option>
              </select>

              <select
                value={txStatus}
                onChange={(e) => {
                  setTxStatus(e.target.value);
                  setTxPage(0);
                }}
                className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#00b074]"
              >
                <option value="">All Statuses</option>
                <option value="SUCCESS">SUCCESS</option>
                <option value="PENDING">PENDING</option>
                <option value="FAILED">FAILED</option>
              </select>
            </div>
          </div>

          {/* Ledger Table */}
          <div className="rounded-xl border border-gray-100 overflow-hidden">
            {loadingTxs ? (
              <div className="py-16 text-center text-xs text-gray-400">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#00b074]" />
                Loading punter transactions...
              </div>
            ) : platformTxs.length === 0 ? (
              <div className="py-12 text-center text-xs text-gray-400">
                No transactions found matching the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 text-[10px] uppercase font-bold text-gray-400 border-b border-gray-100">
                    <tr>
                      <th className="py-3 px-3.5">Date &amp; Time</th>
                      <th className="py-3 px-3.5">Punter</th>
                      <th className="py-3 px-3.5">Type</th>
                      <th className="py-3 px-3.5 text-right">Amount</th>
                      <th className="py-3 px-3.5 text-right">Balance After</th>
                      <th className="py-3 px-3.5">Reference &amp; Provider</th>
                      <th className="py-3 px-3.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 font-medium">
                    {platformTxs.map((tx) => {
                      const isPositive = Number(tx.amount) > 0;
                      return (
                        <tr key={tx.id} className="hover:bg-gray-50/80 transition">
                          <td className="py-2.5 px-3.5 text-gray-500 whitespace-nowrap font-mono text-[11px]">
                            {tx.created_at
                              ? new Date(tx.created_at).toLocaleString('en-GB', {
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : '—'}
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <span className="font-extrabold text-gray-900 block">
                              {tx.username || 'Punter'}
                            </span>
                            <span className="text-[11px] text-gray-400 font-mono block">
                              {tx.phone_number || '—'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                                tx.type === 'DEPOSIT'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : tx.type === 'WITHDRAWAL'
                                  ? 'bg-rose-100 text-rose-800'
                                  : tx.type === 'STAKE'
                                  ? 'bg-amber-100 text-amber-800'
                                  : tx.type === 'PAYOUT'
                                  ? 'bg-teal-100 text-teal-800'
                                  : tx.type === 'BONUS'
                                  ? 'bg-purple-100 text-purple-800'
                                  : 'bg-gray-100 text-gray-700'
                              }`}
                            >
                              {isPositive ? (
                                <ArrowDownRight className="w-2.5 h-2.5" />
                              ) : (
                                <ArrowUpRight className="w-2.5 h-2.5" />
                              )}
                              {tx.type}
                            </span>
                          </td>
                          <td
                            className={`py-2.5 px-3.5 text-right font-extrabold font-mono whitespace-nowrap ${
                              isPositive ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {isPositive ? '+' : ''}
                            {formatCurrency(tx.amount)}
                          </td>
                          <td className="py-2.5 px-3.5 text-right text-gray-600 font-mono whitespace-nowrap text-[11px]">
                            {formatCurrency(tx.balance_after)}
                          </td>
                          <td className="py-2.5 px-3.5 text-gray-500 text-[11px] max-w-[200px] truncate">
                            <span className="font-mono text-gray-800 block truncate" title={tx.reference}>
                              {tx.reference}
                            </span>
                            <span className="text-[10px] text-gray-400 block truncate">
                              {tx.external_provider || 'INTERNAL'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                                tx.status === 'SUCCESS'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : tx.status === 'PENDING'
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {tx.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Controls */}
            {txTotal > PAGE_SIZE && (
              <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-t border-gray-100 text-xs">
                <span className="text-gray-500">
                  Showing {txPage * PAGE_SIZE + 1} - {Math.min((txPage + 1) * PAGE_SIZE, txTotal)} of {txTotal}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={txPage === 0 || loadingTxs}
                    onClick={() => setTxPage((p) => Math.max(0, p - 1))}
                    className="px-3 py-1 rounded-lg border border-gray-200 bg-white hover:bg-gray-100 disabled:opacity-40 transition font-bold cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="font-bold text-gray-700 px-1">
                    Page {txPage + 1} of {Math.ceil(txTotal / PAGE_SIZE)}
                  </span>
                  <button
                    type="button"
                    disabled={(txPage + 1) * PAGE_SIZE >= txTotal || loadingTxs}
                    onClick={() => setTxPage((p) => p + 1)}
                    className="px-3 py-1 rounded-lg border border-gray-200 bg-white hover:bg-gray-100 disabled:opacity-40 transition font-bold cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Super Admin Fund Modal */}
      {fundModalOpen && (
        <FundBetAccountModal
          isOpen={fundModalOpen}
          target={admin}
          onClose={() => setFundModalOpen(false)}
          onSuccess={(data) => {
            setMsg(
              `Successfully funded GH₵ ${data.amount} to your BetAura account. New balance: ${formatCurrency(data.new_balance)}.`
            );
            refresh();
          }}
        />
      )}

      {/* Withdrawal Success Modal */}
      {successWithdrawData && (
        <WithdrawalSuccessModal
          isOpen={Boolean(successWithdrawData)}
          data={successWithdrawData}
          onClose={() => setSuccessWithdrawData(null)}
        />
      )}

      {/* Manual Deposit Proof Screenshot Lightbox Modal */}
      {previewDeposit && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewDeposit(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gray-900 text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-extrabold">
                  Manual Deposit Proof — {previewDeposit.reference}
                </h4>
                <p className="text-xs text-gray-300 mt-0.5">
                  {previewDeposit.username || previewDeposit.phone_number} •{' '}
                  <strong className="text-cyan-300">{formatCurrency(previewDeposit.amount)}</strong> • TxID:{' '}
                  <span className="font-mono text-white">{previewDeposit.transaction_id}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDeposit(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto bg-gray-100 flex-1 flex items-center justify-center">
              <img
                src={previewDeposit.screenshot_data}
                alt="Manual deposit proof screenshot"
                className="max-h-[62vh] max-w-full rounded-xl border border-gray-300 shadow-md object-contain bg-white"
              />
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-gray-600">
                Sender: <strong className="font-mono text-gray-900">{previewDeposit.sender_phone || previewDeposit.phone_number}</strong>{' '}
                → Recipient: <strong className="font-mono text-gray-900">{previewDeposit.recipient_number} ({previewDeposit.recipient_name})</strong>
              </div>
              <div className="flex items-center gap-2">
                {previewDeposit.status === 'PENDING' && (
                  <>
                    <button
                      type="button"
                      disabled={processingDepId === previewDeposit.id}
                      onClick={() => handleApproveManualDeposit(previewDeposit)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00b074] hover:bg-[#0a873c] text-white text-xs font-extrabold transition cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Approve &amp; Credit {formatCurrency(previewDeposit.amount)}</span>
                    </button>
                    <button
                      type="button"
                      disabled={processingDepId === previewDeposit.id}
                      onClick={() => handleRejectManualDeposit(previewDeposit)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold transition cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Reject</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewDeposit(null)}
                  className="px-4 py-2 rounded-xl bg-gray-200 hover:bg-gray-300 text-gray-800 text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

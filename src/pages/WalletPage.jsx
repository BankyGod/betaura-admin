import { useState, useEffect, useCallback } from 'react';
import { PlusCircle, Search, RefreshCw, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import BalanceCard from '../components/dashboard/BalanceCard';
import RecentPayments from '../components/dashboard/RecentPayments';
import { useDashboardData } from '../hooks/useDashboardData';
import { adminApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../utils/formatters';
import WithdrawalSuccessModal from '../components/modals/WithdrawalSuccessModal';
import FundBetAccountModal from '../components/modals/FundBetAccountModal';

export default function WalletPage() {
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
    </div>
  );
}

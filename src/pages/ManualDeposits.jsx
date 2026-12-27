import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Smartphone,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Eye,
  Copy,
  Check,
  X,
  Search,
  Clock,
  ShieldCheck,
  AlertTriangle,
  ZoomIn,
} from 'lucide-react';
import { adminApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../utils/formatters';

export default function ManualDeposits() {
  const { admin } = useAuth();
  const isSuperAdmin = Boolean(
    admin?.isSuperAdmin || admin?.role === 'ROLE_SUPER_ADMIN'
  );

  const [activeQueue, setActiveQueue] = useState('DEPOSITS'); // 'DEPOSITS' | 'TIER_FEES'
  const [deposits, setDeposits] = useState([]);
  const [summary, setSummary] = useState({
    pending_count: 0,
    approved_count: 0,
    rejected_count: 0,
    approved_total: 0,
    approved_today: 0,
  });
  const [tierFees, setTierFees] = useState([]);
  const [tierFeeSummary, setTierFeeSummary] = useState({
    pending_count: 0,
    approved_count: 0,
    rejected_count: 0,
    approved_total: 0,
    approved_today: 0,
  });
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);
  const [processingId, setProcessingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  // Fullscreen proof screenshot modal
  const [previewDep, setPreviewDep] = useState(null);

  // Deny / Reject modal state
  const [denyTarget, setDenyTarget] = useState(null);
  const [denyReason, setDenyReason] = useState(
    'Transaction ID or screenshot could not be verified on Telecel Cash.'
  );

  const fetchDeposits = useCallback(async (filter = statusFilter, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = {
        status: filter === 'ALL' ? undefined : filter,
        limit: 200,
      };
      const [depRes, feeRes] = await Promise.allSettled([
        adminApi.getManualDeposits(params),
        adminApi.getTierFeePayments(params),
      ]);
      if (depRes.status === 'fulfilled') {
        setDeposits(depRes.value.data?.items || []);
        if (depRes.value.data?.summary) {
          setSummary(depRes.value.data.summary);
        }
      }
      if (feeRes.status === 'fulfilled') {
        setTierFees(feeRes.value.data?.items || []);
        if (feeRes.value.data?.summary) {
          setTierFeeSummary(feeRes.value.data.summary);
        }
      }
      if (depRes.status === 'rejected' && feeRes.status === 'rejected' && !silent) {
        setBanner({
          type: 'error',
          text: depRes.reason?.response?.data?.detail || depRes.reason?.message || 'Failed to load verification queues.',
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    if (!isSuperAdmin) return;
    fetchDeposits(statusFilter);
    const interval = setInterval(() => {
      fetchDeposits(statusFilter, true);
    }, 15000);
    return () => clearInterval(interval);
  }, [isSuperAdmin, statusFilter, fetchDeposits]);

  const activeItems = activeQueue === 'TIER_FEES' ? tierFees : deposits;
  const activeSummary = activeQueue === 'TIER_FEES' ? tierFeeSummary : summary;

  const filteredDeposits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeItems;
    return activeItems.filter((d) =>
      [
        d.username,
        d.phone_number,
        d.sender_phone,
        d.transaction_id,
        d.reference,
        d.fee_label,
        String(d.amount),
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [activeItems, searchQuery]);

  async function handleApprove(dep) {
    const isTierFee = Boolean(dep.fee_type || activeQueue === 'TIER_FEES');
    const confirmed = window.confirm(
      isTierFee
        ? `Approve ${dep.fee_label || 'Tier Clearance Fee'}?\n\nPunter: ${dep.username || dep.phone_number}\nUpgrade: Tier ${dep.from_tier} → Tier ${dep.target_tier}\nAmount: ${formatCurrency(dep.amount)}\nTransaction ID: ${dep.transaction_id}\n\nConfirm you received this transfer on Telecel Cash 0509418063 (KWABENA NTIAMOAH). Approving will immediately upgrade the punter to Tier ${dep.target_tier}.`
        : `Approve Manual Deposit?\n\nPunter: ${dep.username || dep.phone_number}\nAmount: ${formatCurrency(dep.amount)}\nTransaction ID: ${dep.transaction_id}\n\nConfirm you received this transfer on Telecel Cash 0509418063 (KWABENA NTIAMOAH). Approving will credit the punter's wallet and add ${formatCurrency(dep.amount)} to your Manual Deposits balance card.`
    );
    if (!confirmed) return;

    setProcessingId(dep.id);
    setBanner(null);
    try {
      const res = isTierFee
        ? await adminApi.approveTierFeePayment(dep.id)
        : await adminApi.approveManualDeposit(dep.id);
      setBanner({
        type: 'success',
        text:
          res.data?.message ||
          (isTierFee
            ? `Approved ${dep.fee_label}! Upgraded player to Tier ${dep.target_tier}.`
            : `Approved ${dep.reference} (${formatCurrency(dep.amount)}) and credited wallet!`),
      });
      setPreviewDep(null);
      await fetchDeposits(statusFilter);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.detail || err.message || 'Failed to approve submission.',
      });
    } finally {
      setProcessingId(null);
    }
  }

  async function handleConfirmDeny(e) {
    e.preventDefault();
    if (!denyTarget) return;
    const isTierFee = Boolean(denyTarget.fee_type || activeQueue === 'TIER_FEES');

    setProcessingId(denyTarget.id);
    setBanner(null);
    try {
      const payload = {
        admin_notes:
          denyReason.trim() ||
          'Transaction ID or screenshot could not be verified on Telecel Cash.',
      };
      const res = isTierFee
        ? await adminApi.rejectTierFeePayment(denyTarget.id, payload)
        : await adminApi.rejectManualDeposit(denyTarget.id, payload);
      setBanner({
        type: 'info',
        text: res.data?.message || `Denied ${denyTarget.reference}.`,
      });
      setDenyTarget(null);
      setPreviewDep(null);
      await fetchDeposits(statusFilter);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err.response?.data?.detail || err.message || 'Failed to deny submission.',
      });
    } finally {
      setProcessingId(null);
    }
  }

  function handleCopyTx(dep) {
    navigator.clipboard?.writeText(dep.transaction_id);
    setCopiedId(dep.id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  if (!isSuperAdmin) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-gray-100 text-center space-y-2">
        <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
        <h2 className="text-base font-extrabold text-gray-900">Super Admin Access Only</h2>
        <p className="text-xs text-gray-500">
          Only the Super Administrator can review, approve, or deny manual Mobile Money deposits.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-cyan-50 border border-cyan-200 text-cyan-700 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl sm:text-2xl font-extrabold text-gray-900">
                Manual Deposits
              </h2>
              {summary.pending_count > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-100 text-amber-800 animate-pulse">
                  {summary.pending_count} Pending
                </span>
              )}
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              Telecel Cash <strong className="text-gray-600 font-mono">0509418063</strong> (KWABENA NTIAMOAH) • Verify screenshot &amp; Transaction ID before approving
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => fetchDeposits(statusFilter)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 px-3.5 py-2 text-xs font-extrabold transition shadow-xs cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#00b074]' : ''}`} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs font-bold flex items-center justify-between gap-3 border ${
            banner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : banner.type === 'info'
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-[#d9f3ea] border-[#00b074]/30 text-[#0a873c]'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Queue Mode Switcher: Manual Wallet Deposits vs Tier Clearance Fees */}
      <div className="grid grid-cols-2 gap-2.5 bg-white p-2 rounded-2xl border border-gray-100 shadow-xs">
        <button
          type="button"
          onClick={() => setActiveQueue('DEPOSITS')}
          className={`py-2.5 px-4 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-2 cursor-pointer ${
            activeQueue === 'DEPOSITS'
              ? 'bg-[#0c4a6e] text-white shadow-xs'
              : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
          }`}
        >
          <Smartphone className="w-4 h-4" />
          <span>Manual Deposits</span>
          {summary.pending_count > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-black">
              {summary.pending_count}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveQueue('TIER_FEES')}
          className={`py-2.5 px-4 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-2 cursor-pointer ${
            activeQueue === 'TIER_FEES'
              ? 'bg-[#00b074] text-white shadow-xs'
              : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Tier Upgrade Fees (300 / 500 / 1,000 / 2,000)</span>
          {tierFeeSummary.pending_count > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-black animate-pulse">
              {tierFeeSummary.pending_count}
            </span>
          )}
        </button>
      </div>

      {/* 4 Summary Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-gradient-to-br from-[#0c4a6e] to-[#082f49] p-4 text-white shadow-sm">
          <div className="flex items-center justify-between text-[11px] text-cyan-200 font-bold uppercase">
            <span>{activeQueue === 'TIER_FEES' ? 'Approved Tier Fees' : 'Approved Manual Total'}</span>
            <ShieldCheck className="w-4 h-4 text-cyan-300" />
          </div>
          <div className="mt-1.5 text-2xl font-black tracking-tight">
            {formatCurrency(activeSummary.approved_total)}
          </div>
          <div className="mt-1 text-[11px] text-cyan-200/90 font-medium">
            Synced with Manual MoMo Card
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-gray-100 p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] text-amber-600 font-extrabold uppercase">
            <span>Pending Verification</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-gray-900">
            {activeSummary.pending_count}
          </div>
          <div className="mt-1 text-[11px] text-gray-400">
            Awaiting Super Admin check
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-gray-100 p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] text-emerald-600 font-extrabold uppercase">
            <span>Approved Today</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-emerald-700">
            {formatCurrency(activeSummary.approved_today)}
          </div>
          <div className="mt-1 text-[11px] text-gray-400">
            {activeSummary.approved_count} total approved
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-gray-100 p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] text-rose-600 font-extrabold uppercase">
            <span>Denied / Rejected</span>
            <XCircle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-rose-700">
            {activeSummary.rejected_count}
          </div>
          <div className="mt-1 text-[11px] text-gray-400">
            {activeQueue === 'TIER_FEES' ? 'No tier upgraded' : 'Zero balance added'}
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-white rounded-2xl p-4 shadow-xs border border-gray-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'PENDING', label: `Pending (${activeSummary.pending_count})` },
            { id: 'APPROVED', label: `Approved (${activeSummary.approved_count})` },
            { id: 'REJECTED', label: `Denied (${activeSummary.rejected_count})` },
            { id: 'ALL', label: 'All' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-gray-900 text-white shadow-xs'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search punter, phone, Transaction ID..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#00b074]"
          />
        </div>
      </div>

      {/* Deposit Cards / Verification List */}
      {loading ? (
        <div className="bg-white rounded-2xl p-14 border border-gray-100 text-center text-xs text-gray-400">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-[#00b074]" />
          Loading manual deposit submissions...
        </div>
      ) : filteredDeposits.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 border border-gray-100 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-gray-100 text-gray-400 flex items-center justify-center mx-auto">
            <Smartphone className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-extrabold text-gray-800">
            No {statusFilter !== 'ALL' ? statusFilter.toLowerCase() : ''} manual deposits
          </h3>
          <p className="text-xs text-gray-400 max-w-sm mx-auto">
            When punters in Ghana send funds to Telecel Cash 0509418063 and upload their screenshot &amp; Transaction ID, their submissions will appear right here for your approval.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredDeposits.map((dep) => {
            const isPending = dep.status === 'PENDING';
            const isBusy = processingId === dep.id;
            return (
              <div
                key={dep.id}
                className={`bg-white rounded-2xl p-4 sm:p-5 shadow-xs border transition ${
                  isPending
                    ? 'border-amber-200 ring-1 ring-amber-100'
                    : dep.status === 'APPROVED'
                    ? 'border-emerald-200'
                    : 'border-rose-200'
                }`}
              >
                {/* Top Row: Punter + Amount + Status */}
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-gray-100">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#d9f3ea] text-[#00b074] flex items-center justify-center font-extrabold text-sm shrink-0">
                      {(dep.username || dep.phone_number || 'P')[0].toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm text-gray-900 truncate">
                        {dep.username || 'Player'}
                      </div>
                      <div className="text-xs text-gray-500 font-mono truncate">
                        {dep.phone_number || '—'}
                      </div>
                      {dep.fee_type && (
                        <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-black uppercase">
                          <span>{dep.fee_label}</span>
                          <span>• Tier {dep.from_tier} → Tier {dep.target_tier}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-lg font-black text-gray-900 font-mono">
                      {formatCurrency(dep.amount)}
                    </div>
                    <span
                      className={`inline-block mt-0.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        dep.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : dep.status === 'REJECTED'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {dep.status === 'REJECTED' ? 'DENIED' : dep.status}
                    </span>
                  </div>
                </div>

                {/* Middle Row: Details + Screenshot Thumbnail */}
                <div className="py-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                  <div className="sm:col-span-2 space-y-2 text-xs">
                    <div className="bg-cyan-50/70 border border-cyan-200 rounded-xl p-2.5">
                      <span className="text-[10px] font-extrabold uppercase text-cyan-700 block">
                        Transaction ID
                      </span>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <span className="font-mono font-black text-sm text-cyan-950 break-all">
                          {dep.transaction_id}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyTx(dep)}
                          className="p-1.5 rounded-lg bg-white border border-cyan-200 text-cyan-700 hover:bg-cyan-100 shrink-0 cursor-pointer"
                          title="Copy Transaction ID"
                        >
                          {copiedId === dep.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="bg-gray-50 rounded-xl p-2">
                        <span className="text-[10px] text-gray-400 font-bold uppercase block">
                          Sender MoMo
                        </span>
                        <span className="font-mono font-bold text-gray-800">
                          {dep.sender_phone || dep.phone_number || '—'}
                        </span>
                      </div>
                      <div className="bg-gray-50 rounded-xl p-2">
                        <span className="text-[10px] text-gray-400 font-bold uppercase block">
                          Submitted
                        </span>
                        <span className="font-mono font-semibold text-gray-700">
                          {dep.created_at
                            ? new Date(dep.created_at).toLocaleString('en-GB', {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '—'}
                        </span>
                      </div>
                    </div>

                    <div className="text-[10.5px] text-gray-400 flex items-center justify-between px-1">
                      <span>Ref: <strong className="font-mono text-gray-600">{dep.reference}</strong></span>
                      <span>To: <strong className="font-mono text-gray-600">{dep.recipient_number}</strong></span>
                    </div>

                    {dep.admin_notes && (
                      <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-700 font-semibold">
                        Note: {dep.admin_notes}
                      </div>
                    )}
                  </div>

                  {/* Clickable Screenshot Proof Preview */}
                  <div className="sm:col-span-1">
                    {dep.screenshot_data ? (
                      <button
                        type="button"
                        onClick={() => setPreviewDep(dep)}
                        className="group relative w-full h-32 sm:h-36 rounded-xl overflow-hidden border-2 border-gray-200 hover:border-[#00b074] bg-gray-100 cursor-pointer transition block"
                        title="Click to inspect full screenshot"
                      >
                        <img
                          src={dep.screenshot_data}
                          alt="Transaction screenshot"
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                        />
                        <div className="absolute inset-0 bg-black/35 group-hover:bg-black/45 flex flex-col items-center justify-center text-white text-[11px] font-extrabold gap-1 transition">
                          <ZoomIn className="w-5 h-5 text-cyan-300" />
                          <span>Inspect Proof</span>
                        </div>
                      </button>
                    ) : (
                      <div className="w-full h-28 rounded-xl border border-dashed border-gray-200 bg-gray-50 flex items-center justify-center text-[11px] text-gray-400">
                        No Screenshot
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Footer */}
                <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                  {dep.screenshot_data ? (
                    <button
                      type="button"
                      onClick={() => setPreviewDep(dep)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-gray-900 cursor-pointer"
                    >
                      <Eye className="w-4 h-4 text-cyan-600" />
                      <span>View Full Screenshot</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  {isPending ? (
                    <div className="flex items-center gap-2 ml-auto">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setDenyTarget(dep);
                          setDenyReason(
                            'Transaction ID or screenshot could not be verified on Telecel Cash.'
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 hover:border-rose-600 text-xs font-extrabold transition disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Deny</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApprove(dep)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00b074] hover:bg-[#0a873c] text-white text-xs font-extrabold transition shadow-xs disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {isBusy
                            ? 'Processing...'
                            : dep.fee_type
                            ? `Approve & Upgrade → Tier ${dep.target_tier}`
                            : 'Approve & Credit'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="text-[11px] text-gray-400 font-medium ml-auto">
                      {dep.reviewed_by ? `Reviewed by ${dep.reviewed_by}` : 'Reviewed'}
                      {dep.reviewed_at
                        ? ` • ${new Date(dep.reviewed_at).toLocaleString('en-GB', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : ''}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Fullscreen Screenshot Lightbox Modal */}
      {previewDep && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewDep(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gray-900 text-white px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-extrabold">
                  {previewDep.fee_type ? `${previewDep.fee_label} Proof` : 'Deposit Proof'} — {previewDep.reference}
                </h4>
                <p className="text-xs text-gray-300 mt-0.5">
                  {previewDep.username || previewDep.phone_number} •{' '}
                  <strong className="text-cyan-300">{formatCurrency(previewDep.amount)}</strong> • TxID:{' '}
                  <span className="font-mono text-white">{previewDep.transaction_id}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDep(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto bg-gray-100 flex-1 flex items-center justify-center">
              <img
                src={previewDep.screenshot_data}
                alt="Full manual deposit proof"
                className="max-h-[62vh] max-w-full rounded-xl border border-gray-300 shadow-md object-contain bg-white"
              />
            </div>

            <div className="px-5 py-3.5 bg-white border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-gray-600">
                Sender:{' '}
                <strong className="font-mono text-gray-900">
                  {previewDep.sender_phone || previewDep.phone_number}
                </strong>{' '}
                → Telecel{' '}
                <strong className="font-mono text-gray-900">
                  {previewDep.recipient_number} ({previewDep.recipient_name})
                </strong>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                {previewDep.status === 'PENDING' && (
                  <>
                    <button
                      type="button"
                      disabled={processingId === previewDep.id}
                      onClick={() => {
                        setDenyTarget(previewDep);
                        setDenyReason(
                          'Transaction ID or screenshot could not be verified on Telecel Cash.'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold transition cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Deny</span>
                    </button>
                    <button
                      type="button"
                      disabled={processingId === previewDep.id}
                      onClick={() => handleApprove(previewDep)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00b074] hover:bg-[#0a873c] text-white text-xs font-extrabold transition cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {previewDep.fee_type
                          ? `Approve & Upgrade → Tier ${previewDep.target_tier}`
                          : `Approve & Credit ${formatCurrency(previewDep.amount)}`}
                      </span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewDep(null)}
                  className="px-4 py-2 rounded-xl bg-gray-200 hover:bg-gray-300 text-gray-800 text-xs font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Deny / Reject Reason Modal */}
      {denyTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDenyTarget(null)}
        >
          <form
            onSubmit={handleConfirmDeny}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-gray-100 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-base font-extrabold text-gray-900">
                  Deny Manual Deposit
                </h4>
                <p className="text-xs text-gray-500 mt-0.5">
                  {denyTarget.username || denyTarget.phone_number} •{' '}
                  <strong>{formatCurrency(denyTarget.amount)}</strong> • TxID:{' '}
                  <span className="font-mono">{denyTarget.transaction_id}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDenyTarget(null)}
                className="p-1 text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Reason for Denial (visible to punter)
              </label>
              <textarea
                rows={3}
                value={denyReason}
                onChange={(e) => setDenyReason(e.target.value)}
                placeholder="Explain why this manual deposit was denied..."
                className="w-full rounded-xl border border-gray-300 p-3 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDenyTarget(null)}
                className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={processingId === denyTarget.id}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold transition disabled:opacity-50 cursor-pointer"
              >
                {processingId === denyTarget.id ? 'Denying...' : 'Confirm Deny'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

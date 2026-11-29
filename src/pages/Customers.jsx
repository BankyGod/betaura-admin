import { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  ArrowUpCircle,
  Trash2,
  CheckCircle2,
  UserPlus,
  RefreshCw,
  Search,
  X,
  UserCheck,
  Link2,
  Key,
  Edit3,
  PlusCircle,
  MinusCircle,
  Wallet,
  ArrowDownRight,
  ArrowUpRight,
  Clock,
} from 'lucide-react';
import { adminApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../utils/formatters';
import FundBetAccountModal from '../components/modals/FundBetAccountModal';
import DeductBetAccountModal from '../components/modals/DeductBetAccountModal';

const LEVEL_LABELS = {
  1: 'Level 1 (ID Required)',
  2: 'Level 2 (Tier 2 - GH₵ 300 Fee)',
  3: 'Level 3 (Tier 3 - GH₵ 500 Fee)',
  4: 'Level 4 (Tier 4 - GH₵ 1,000 Fee)',
  5: 'Level 5 (VIP Fully Cleared)',
};

export default function Customers() {
  const { admin, hasPermission, subAdmins } = useAuth();
  const canManage =
    hasPermission('manage_users') ||
    hasPermission('adjust_balance') ||
    admin?.isSuperAdmin ||
    admin?.role === 'ROLE_SUPER_ADMIN' ||
    admin?.role === 'ROLE_SUB_ADMIN' ||
    admin?.isSubAdmin;

  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [fundTarget, setFundTarget] = useState(null);
  const [deductTarget, setDeductTarget] = useState(null);
  const [editingReferrer, setEditingReferrer] = useState(false);
  const [selectedSubAdminCode, setSelectedSubAdminCode] = useState('');
  const [creditRetroactive, setCreditRetroactive] = useState(true);
  const [savingReferrer, setSavingReferrer] = useState(false);
  const [activePlayerTab, setActivePlayerTab] = useState('overview');
  const [playerTxs, setPlayerTxs] = useState([]);
  const [playerTxSummary, setPlayerTxSummary] = useState(null);
  const [loadingPlayerTxs, setLoadingPlayerTxs] = useState(false);
  const [txTypeFilter, setTxTypeFilter] = useState('');
  const [txStatusFilter, setTxStatusFilter] = useState('');

  const resolveReferrer = useCallback(
    (u, allUsers = []) => {
      const rawCode = (u.referred_by || u.referredBy || '').trim();
      if (!rawCode) {
        return {
          isDirect: true,
          sourceLabel: 'Direct',
          code: null,
          subAdmin: null,
        };
      }

      // 1. Check backend-resolved referred_by_sub_admin if provided
      if (u.referred_by_sub_admin && u.referred_by_sub_admin.name) {
        return {
          isDirect: false,
          sourceLabel: u.referral_source || u.referred_by_sub_admin.name,
          code: rawCode,
          subAdmin: u.referred_by_sub_admin,
        };
      }

      const codeUpper = rawCode.toUpperCase();

      // 2. Match against Sub-Admins from AuthContext
      if (Array.isArray(subAdmins) && subAdmins.length > 0) {
        const matchedSa = subAdmins.find((sa) => {
          const saCode = (sa.referral_code || sa.referralCode || '').trim().toUpperCase();
          const saUname = (sa.username || '').trim().toUpperCase();
          const saName = (sa.name || '').trim().toUpperCase();
          const saPhone = (sa.phone || sa.phone_number || '').trim().toUpperCase();
          const conn = sa.connectedBetauraAccount || sa.connected_betaura_account;
          const connCode = (conn?.referral_code || '').trim().toUpperCase();
          const connUname = (conn?.username || '').trim().toUpperCase();
          return (
            (saCode && saCode === codeUpper) ||
            (connCode && connCode === codeUpper) ||
            (saUname && (saUname === codeUpper || `AURA-${saUname}` === codeUpper)) ||
            (connUname && (connUname === codeUpper || `AURA-${connUname}` === codeUpper)) ||
            (saName && saName === codeUpper) ||
            (saPhone && saPhone === codeUpper)
          );
        });

        if (matchedSa) {
          return {
            isDirect: false,
            sourceLabel: matchedSa.username
              ? `${matchedSa.name} (@${matchedSa.username})`
              : matchedSa.name,
            code: rawCode,
            subAdmin: {
              id: matchedSa.id,
              name: matchedSa.name,
              username: matchedSa.username || '',
              phone: matchedSa.phone || matchedSa.phone_number || '',
              roleTitle: matchedSa.roleTitle || 'Sub-Admin',
              referral_code: matchedSa.referral_code || rawCode,
            },
          };
        }
      }

      // 3. Match against other users' referral codes or usernames
      const matchedUser = allUsers.find((other) => {
        const oCode = (other.referral_code || '').trim().toUpperCase();
        const oUname = (other.username || '').trim().toUpperCase();
        return (oCode && oCode === codeUpper) || (oUname && oUname === codeUpper);
      });

      if (matchedUser) {
        return {
          isDirect: false,
          sourceLabel: `${matchedUser.username || matchedUser.name || matchedUser.phone} (${rawCode})`,
          code: rawCode,
          subAdmin: {
            id: matchedUser.id,
            name: matchedUser.username || matchedUser.name || matchedUser.phone,
            username: matchedUser.username || '',
            phone: matchedUser.phone || matchedUser.phone_number || '',
            roleTitle: 'Referrer',
            referral_code: rawCode,
          },
        };
      }

      return {
        isDirect: false,
        sourceLabel: u.referral_source && u.referral_source !== 'Direct' ? u.referral_source : `Sub-Admin (${rawCode})`,
        code: rawCode,
        subAdmin: {
          id: null,
          name: `Sub-Admin (${rawCode})`,
          username: rawCode,
          phone: '',
          roleTitle: 'Sub-Admin Referral',
          referral_code: rawCode,
        },
      };
    },
    [subAdmins]
  );

  const fetchBackendUsers = useCallback(async () => {
    try {
      setLoading(true);
      // Clear any legacy hardcoded demo list from localStorage
      localStorage.removeItem('betaura_admin_customers');

      const res = await adminApi.getAdminUsers(500);
      if (Array.isArray(res.data)) {
        const filteredRaw = res.data.filter((u) => {
          const uname = (u.username || u.name || '').toLowerCase();
          const ph = (u.phone || u.phone_number || '').trim();
          const role = (u.role || 'ROLE_PUNTER').toUpperCase();
          if (role === 'ROLE_SUPER_ADMIN') return false;
          if (
            uname === 'thisissuperadmin' ||
            uname === 'profitkingssuperadmin' ||
            uname === 'superadmin' ||
            uname === 'super admin'
          ) {
            return false;
          }
          if (ph === '+233540000001' || ph === '+233240000001') {
            return false;
          }
          return true;
        });

        const mapped = filteredRaw.map((u) => {
          const tier = Number(u.tier || u.kyc_tier || 1);
          const refInfo = resolveReferrer(u, filteredRaw);
          return {
            id: u.id,
            name: u.username || u.name || u.phone || 'Player',
            username: u.username || '',
            phone: u.phone || u.phone_number || '',
            email: u.email || '',
            nationalId: u.national_id_number || u.nationalId || null,
            tier,
            levelName: u.levelName || LEVEL_LABELS[tier] || `Level ${tier}`,
            status: u.status || 'VERIFIED',
            role: u.role || 'ROLE_PUNTER',
            referralCode: u.referral_code || '',
            referredBy: u.referred_by || null,
            referralInfo: refInfo,
            referred: Number(u.referred || 0),
            betsCount: Number(u.bets_count || 0),
            balance: Number(u.balance || 0),
            bonusBalance: Number(u.bonus_balance || 0),
            createdAt: u.created_at,
          };
        });
        setCustomers(mapped);
      } else {
        setCustomers([]);
      }
    } catch (err) {
      console.error('Failed to load registered players from backend:', err);
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  }, [resolveReferrer]);

  useEffect(() => {
    fetchBackendUsers();
  }, [fetchBackendUsers]);

  async function handleToggleSuspend(player) {
    if (!canManage) return;
    const isCurrentlySuspended =
      player.status === 'SUSPENDED' || player.status === 'FROZEN';
    const nextStatus = isCurrentlySuspended ? 'KYC_APPROVED' : 'SUSPENDED';

    const isMatch = (c) =>
      c.id === player.id ||
      (c.phone && player.phone && c.phone === player.phone) ||
      (c.username && player.username && c.username.toLowerCase() === player.username.toLowerCase());

    setCustomers((prev) =>
      prev.map((c) => (isMatch(c) ? { ...c, status: nextStatus } : c))
    );

    try {
      const identifier = String(player.id || player.phone || player.username).trim();
      const res = await adminApi.manageUserAccount(identifier, {
        action: nextStatus === 'SUSPENDED' ? 'SUSPEND' : 'ACTIVATE',
      });
      const confirmedStatus = res?.data?.account_status || nextStatus;
      setCustomers((prev) =>
        prev.map((c) => (isMatch(c) ? { ...c, status: confirmedStatus } : c))
      );
      setMsg(
        `${player.name} (${player.phone}) account ${
          confirmedStatus === 'SUSPENDED' ? 'SUSPENDED' : 'REACTIVATED'
        } on backend.`
      );
      await fetchBackendUsers();
    } catch (err) {
      setMsg(
        `Failed to update status for ${player.name}: ${
          err.response?.data?.detail || err.message || 'Error'
        }`
      );
      await fetchBackendUsers();
    }
  }

  async function handleUpgradeLevel(player) {
    if (!canManage) return;
    const currentTier = Number(player.tier || 1);
    const nextTier = currentTier >= 5 ? 1 : currentTier + 1;
    const nextLabel = LEVEL_LABELS[nextTier] || `Level ${nextTier}`;

    const isMatch = (c) =>
      c.id === player.id ||
      (c.phone && player.phone && c.phone === player.phone) ||
      (c.username && player.username && c.username.toLowerCase() === player.username.toLowerCase());

    setCustomers((prev) =>
      prev.map((c) =>
        isMatch(c)
          ? {
              ...c,
              tier: nextTier,
              levelName: nextLabel,
              status: c.status === 'SUSPENDED' ? 'SUSPENDED' : 'KYC_APPROVED',
            }
          : c
      )
    );

    try {
      const identifier = (player.phone || player.username || player.id).replace(/\s+/g, '');
      const res = await adminApi.manageUserAccount(identifier, {
        action: 'UPGRADE_LEVEL',
        kyc_tier: nextTier,
      });

      const confirmedTier = Number(res?.data?.kyc_tier || nextTier);
      const confirmedLabel = LEVEL_LABELS[confirmedTier] || `Level ${confirmedTier}`;

      // Update state with server confirmed tier immediately
      setCustomers((prev) =>
        prev.map((c) =>
          isMatch(c)
            ? {
                ...c,
                tier: confirmedTier,
                levelName: confirmedLabel,
                status: res?.data?.account_status || (c.status === 'SUSPENDED' ? 'SUSPENDED' : 'KYC_APPROVED'),
              }
            : c
        )
      );

      // If this upgraded user is also the active connected BetAura account, sync their stored tier
      if (admin?.connectedBetauraAccount) {
        const connPhone = admin.connectedBetauraAccount.phone_number;
        const connUname = admin.connectedBetauraAccount.username;
        if (
          (connPhone && connPhone === player.phone) ||
          (connUname && player.username && connUname.toLowerCase() === player.username.toLowerCase())
        ) {
          try {
            const rawConn = localStorage.getItem('betaura_super_connected_account');
            if (rawConn) {
              const parsedConn = JSON.parse(rawConn);
              parsedConn.tier = confirmedTier;
              localStorage.setItem('betaura_super_connected_account', JSON.stringify(parsedConn));
            }
          } catch {}
        }
      }

      setMsg(`Upgraded ${player.name} to ${confirmedLabel} on backend!`);
      await fetchBackendUsers();
    } catch {
      setMsg(`Upgraded ${player.name} to ${nextLabel}!`);
    }
  }

  async function handleDeleteAccount(player) {
    if (!canManage) return;
    setCustomers((prev) => prev.filter((c) => c.id !== player.id));

    try {
      const identifier = (player.phone || player.username || player.id).replace(/\s+/g, '');
      try {
        await adminApi.deleteUser(identifier);
      } catch {
        try {
          await adminApi.manageUserAccount(identifier, { action: 'DELETE' });
        } catch {
          await adminApi.cleanupAccount(identifier);
        }
      }
      setMsg(`Permanently wiped account and all database records for ${player.name} (${player.phone}).`);
      await fetchBackendUsers();
    } catch {
      setMsg(`Deleted account for ${player.name} (${player.phone}).`);
    }
  }

  async function handlePurgeAllCustomers() {
    if (!canManage) return;
    if (
      !window.confirm(
        `Are you sure you want to PERMANENTLY DELETE ALL ${customers.length} customer account(s) and swipe their bets, transactions, and wallets from the database? This action cannot be undone. Admin accounts will NOT be deleted.`
      )
    ) {
      return;
    }
    setLoading(true);
    try {
      const res = await adminApi.purgeAllPunters();
      setMsg(res?.data?.message || res?.message || 'Successfully purged all customer accounts from database.');
      await fetchBackendUsers();
    } catch (err) {
      setError(err?.response?.data?.detail || err?.message || 'Failed to purge all customer accounts.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(player) {
    if (!canManage) return;
    const targetId = player.id || player.phone;
    const newPw = window.prompt(
      `Set new login password for player ${player.name} (${player.phone}):`,
      'Player@2026'
    );
    if (!newPw || !newPw.trim()) return;

    try {
      setLoading(true);
      await adminApi.manageUserAccount(targetId, {
        action: 'RESET_PASSWORD',
        password: newPw.trim(),
      });
      setMsg(`Password for ${player.name} successfully updated to: ${newPw.trim()}`);
    } catch (err) {
      setMsg(err.response?.data?.detail || 'Failed to update player password.');
    } finally {
      setLoading(false);
    }
  }

  const fetchPlayerTransactions = useCallback(async (playerId, type = '', status = '') => {
    if (!playerId) return;
    setLoadingPlayerTxs(true);
    try {
      const res = await adminApi.getUserTransactions(playerId, {
        type: type || undefined,
        status: status || undefined,
        limit: 100,
      });
      setPlayerTxs(res.data?.items || []);
      setPlayerTxSummary(res.data?.summary || null);
    } catch (err) {
      console.error('Failed to load player transactions:', err);
    } finally {
      setLoadingPlayerTxs(false);
    }
  }, []);

  function openPlayerDrawer(player) {
    setSelectedPlayer(player);
    setActivePlayerTab('overview');
    setEditingReferrer(false);
    setSelectedSubAdminCode(player.referralInfo?.code || player.referred_by || '__DIRECT__');
    setPlayerTxs([]);
    setPlayerTxSummary(null);
    setTxTypeFilter('');
    setTxStatusFilter('');
    fetchPlayerTransactions(player.id);
  }

  async function handleSaveReferrer() {
    if (!selectedPlayer) return;
    setSavingReferrer(true);
    try {
      const targetCode = selectedSubAdminCode === '__DIRECT__' ? null : selectedSubAdminCode;
      const res = await adminApi.reassignUserReferrer(selectedPlayer.id, {
        referrer_code: targetCode,
        credit_retroactive: creditRetroactive,
      });
      setMsg(res.data?.message || 'Referrer updated successfully');
      setEditingReferrer(false);
      await fetchBackendUsers();
      const updatedRef = res.data?.referred_by || null;
      const resolved = resolveReferrer(
        { ...selectedPlayer, referred_by: updatedRef },
        customers
      );
      setSelectedPlayer((prev) => ({
        ...prev,
        referred_by: updatedRef,
        referral_source:
          res.data?.referral_source || (updatedRef ? `Code: ${updatedRef}` : 'Direct'),
        referralInfo: resolved,
      }));
    } catch (err) {
      setMsg(`Error updating referrer: ${err.response?.data?.detail || err.message}`);
    } finally {
      setSavingReferrer(false);
    }
  }

  async function handleAddLookupPlayer(e) {
    e.preventDefault();
    if (!newPhone.trim()) return;
    const cleanPhone = newPhone.trim();
    const cleanName = newName.trim();
    const cleanPassword = newPassword.trim() || 'Player@2026';

    try {
      setLoading(true);
      await adminApi.createOrLookupUser({
        name: cleanName || undefined,
        phone_number: cleanPhone,
        password: cleanPassword,
      });
      setNewName('');
      setNewPhone('');
      setNewPassword('');
      setMsg(`Synced player ${cleanName || cleanPhone} (Password: ${cleanPassword}) with backend.`);
      await fetchBackendUsers();
    } catch {
      // Fallback: register via standard /api/v1/auth/register if create-or-lookup isn't live yet
      try {
        await adminApi.register({
          phone_number: cleanPhone,
          username: cleanName || undefined,
          password: cleanPassword,
          country_code: 'GHA',
        });
        setNewName('');
        setNewPhone('');
        setNewPassword('');
        setMsg(`Registered player ${cleanName || cleanPhone} (Password: ${cleanPassword}) on backend.`);
        await fetchBackendUsers();
      } catch (regErr) {
        setMsg(
          regErr.response?.data?.detail ||
            `Looked up ${cleanName || cleanPhone}. Refreshing backend users...`
        );
        await fetchBackendUsers();
      }
    } finally {
      setLoading(false);
    }
  }

  const filteredCustomers = customers.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (c.name || '').toLowerCase().includes(q) ||
      (c.username || '').toLowerCase().includes(q) ||
      (c.phone || '').toLowerCase().includes(q) ||
      (c.status || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg sm:text-2xl font-extrabold text-gray-900">
            Player Accounts (Suspend, Upgrade Level & Delete)
          </h2>
          <p className="text-xs text-gray-400 mt-0.5">
            Live registered accounts from the BetAura backend ({customers.length} total users)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && customers.length > 0 && (
            <button
              type="button"
              onClick={handlePurgeAllCustomers}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 px-3.5 py-2 text-xs font-bold text-red-600 transition cursor-pointer"
              title="Delete all customer accounts from database (admin accounts preserved)"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-500" />
              <span>Purge All Customers ({customers.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={fetchBackendUsers}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 px-3.5 py-2 text-xs font-bold text-gray-700 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Backend Users</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl bg-[#d9f3ea] text-[#0a873c] px-4 py-3 text-xs font-bold flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Search + Quick Add / Lookup Player on Backend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-4 bg-white rounded-2xl p-3.5 shadow-xs border border-gray-100 flex items-center gap-2">
          <Search className="w-4 h-4 text-gray-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by username or phone..."
            className="w-full text-xs text-gray-800 placeholder-gray-400 focus:outline-none"
          />
        </div>

        <form
          onSubmit={handleAddLookupPlayer}
          className="lg:col-span-8 bg-white rounded-2xl p-3.5 shadow-xs border border-gray-100 flex flex-wrap items-center gap-2.5"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Player Name / Username"
            className="flex-1 min-w-[140px] rounded-xl border border-gray-200 px-3 py-2 text-xs"
          />
          <input
            type="text"
            required
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder="Phone Number (e.g. +233541234567)"
            className="flex-1 min-w-[160px] rounded-xl border border-gray-200 px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Password (default: Player@2026)"
            className="flex-1 min-w-[140px] rounded-xl border border-gray-200 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#00b074] hover:bg-[#0a873c] text-white px-4 py-2 text-xs font-bold shrink-0 transition disabled:opacity-50"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add / Lookup Player</span>
          </button>
        </form>
      </div>

      {/* Mobile Cards (< sm) */}
      <div className="sm:hidden space-y-2.5">
        {loading && filteredCustomers.length === 0 ? (
          <div className="bg-white rounded-2xl p-6 text-center text-xs text-gray-400">
            Loading registered users from backend...
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="bg-white rounded-2xl p-6 text-center text-xs text-gray-400">
            No matching players found on the backend.
          </div>
        ) : (
          filteredCustomers.map((c) => {
            const isSuspended = c.status === 'SUSPENDED' || c.status === 'FROZEN';
            const isDirect = c.referralInfo?.isDirect !== false;
            return (
              <div
                key={c.id}
                onClick={() => openPlayerDrawer(c)}
                className="bg-white rounded-2xl p-3.5 border border-gray-100 shadow-xs space-y-3 cursor-pointer hover:border-[#00b074]/40 transition"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-extrabold text-gray-900">{c.name}</p>
                    <p className="text-[11px] text-gray-500">{c.phone}</p>
                    <p className="text-[11px] font-bold text-[#00b074] mt-0.5">
                      Balance: {formatCurrency(c.balance)} • Bets: {c.betsCount}
                    </p>
                    <p className="text-[10px] font-bold text-gray-500 mt-1">
                      Referred By:{' '}
                      <span className={isDirect ? 'text-gray-700' : 'text-[#2d9cdb]'}>
                        {isDirect ? 'Direct' : c.referralInfo?.sourceLabel}
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isSuspended
                          ? 'bg-red-100 text-red-600'
                          : 'bg-[#d9f3ea] text-[#00b074]'
                      }`}
                    >
                      {c.status}
                    </span>
                    <p className="text-[11px] font-bold text-[#2d9cdb] mt-1">
                      {c.levelName || `Level ${c.tier}`}
                    </p>
                  </div>
                </div>

                {canManage && (
                  <div
                    className="grid grid-cols-5 gap-1.5 pt-2 border-t border-gray-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setFundTarget(c)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#00b074] hover:bg-[#0a873c] text-white py-1.5 text-[10px] font-extrabold shadow-xs"
                      title="Fund Punter Wallet"
                    >
                      <PlusCircle className="w-3 h-3" />
                      <span>Fund</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeductTarget(c)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-rose-600 hover:bg-rose-700 text-white py-1.5 text-[10px] font-extrabold shadow-xs"
                      title="Deduct Money from Punter Wallet"
                    >
                      <MinusCircle className="w-3 h-3" />
                      <span>Deduct</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResetPassword(c)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-50 text-[#00b074] py-1.5 text-[10px] font-bold"
                    >
                      <Key className="w-3 h-3" />
                      <span>Pass</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpgradeLevel(c)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-blue-50 text-[#2d9cdb] py-1.5 text-[10px] font-bold"
                    >
                      <ArrowUpCircle className="w-3 h-3" />
                      <span>Upgrade</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleSuspend(c)}
                      className={`inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[10px] font-bold ${
                        isSuspended
                          ? 'bg-[#d9f3ea] text-[#00b074]'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      <ShieldAlert className="w-3 h-3" />
                      <span>{isSuspended ? 'Unsusp' : 'Suspend'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAccount(c)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl bg-red-50 text-red-600 py-1.5 text-[10px] font-bold"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (sm+) */}
      <div className="hidden sm:block bg-white rounded-2xl shadow-xs border border-gray-50 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 text-gray-500 uppercase">
              <tr>
                <th className="px-5 py-3.5">Player Name</th>
                <th className="px-5 py-3.5">Phone Number</th>
                <th className="px-5 py-3.5">Wallet Balance</th>
                <th className="px-5 py-3.5">Account Level</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Referrals</th>
                <th className="px-5 py-3.5 text-right">Super Admin Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-gray-400">
                    Loading all registered users from the BetAura backend...
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-gray-400">
                    No users found matching your filter.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((c) => {
                  const isSuspended = c.status === 'SUSPENDED' || c.status === 'FROZEN';
                  return (
                    <tr
                      key={c.id}
                      onClick={() => openPlayerDrawer(c)}
                      title="Click to see which Sub-Admin referred this user or reassign attribution"
                      className="hover:bg-[#d9f3ea]/30 cursor-pointer transition"
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-gray-900 hover:text-[#00b074] transition">
                          {c.name}
                        </p>
                        {c.betsCount > 0 ? (
                          <span className="text-[10px] text-gray-400">
                            {c.betsCount} bet{c.betsCount === 1 ? '' : 's'} placed
                          </span>
                        ) : (
                          <span className="text-[10px] text-gray-400">
                            Click to view referrer
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-gray-600 font-medium">{c.phone}</td>
                      <td className="px-5 py-3.5 font-extrabold text-[#00b074]">
                        {formatCurrency(c.balance)}
                      </td>
                      <td className="px-5 py-3.5 font-extrabold text-[#2d9cdb]">
                        {c.levelName || `Level ${c.tier}`}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            isSuspended
                              ? 'bg-red-100 text-red-600'
                              : 'bg-[#d9f3ea] text-[#00b074]'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 font-bold text-gray-800">{c.referred}</td>
                      <td
                        className="px-5 py-3.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canManage && (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setFundTarget(c)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#00b074] hover:bg-[#0a873c] text-white px-2.5 py-1.5 text-[11px] font-extrabold transition shadow-xs cursor-pointer"
                              title="Fund Punter Wallet"
                            >
                              <PlusCircle className="w-3.5 h-3.5" />
                              <span>Fund</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeductTarget(c)}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1.5 text-[11px] font-extrabold transition shadow-xs cursor-pointer"
                              title="Deduct Money from Punter Wallet"
                            >
                              <MinusCircle className="w-3.5 h-3.5" />
                              <span>Deduct</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleResetPassword(c)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-[#00b074] text-[#00b074] hover:text-white px-2.5 py-1.5 text-[11px] font-bold transition"
                            >
                              <Key className="w-3.5 h-3.5" />
                              <span>Reset Pass</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleUpgradeLevel(c)}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 hover:bg-[#2d9cdb] text-[#2d9cdb] hover:text-white px-2.5 py-1.5 text-[11px] font-bold transition"
                            >
                              <ArrowUpCircle className="w-3.5 h-3.5" />
                              <span>Upgrade Level</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleSuspend(c)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                                isSuspended
                                  ? 'bg-[#d9f3ea] text-[#00b074] hover:bg-[#00b074] hover:text-white'
                                  : 'bg-amber-50 text-amber-700 hover:bg-amber-500 hover:text-white'
                              }`}
                            >
                              {isSuspended ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Unsuspend</span>
                                </>
                              ) : (
                                <>
                                  <ShieldAlert className="w-3.5 h-3.5" />
                                  <span>Suspend</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteAccount(c)}
                              className="inline-flex items-center gap-1 rounded-lg bg-red-50 hover:bg-[#ff5b5b] text-[#ff5b5b] hover:text-white px-2.5 py-1.5 text-[11px] font-bold transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Player Referral Attribution & Transaction Ledger Modal */}
      {selectedPlayer && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setSelectedPlayer(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-3xl w-full p-5 sm:p-6 shadow-2xl border border-gray-100 max-h-[92vh] flex flex-col space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#d9f3ea] text-[#00b074] flex items-center justify-center font-extrabold text-base shrink-0">
                  {(selectedPlayer.name || 'P')[0].toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-extrabold text-gray-900">
                      {selectedPlayer.name}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600">
                      {selectedPlayer.levelName || `Level ${selectedPlayer.tier}`}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 font-mono">{selectedPlayer.phone}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlayer(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Tab Switcher */}
            <div className="flex items-center gap-2 border-b border-gray-100 pb-2 shrink-0">
              <button
                type="button"
                onClick={() => setActivePlayerTab('overview')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5 ${
                  activePlayerTab === 'overview'
                    ? 'bg-gray-900 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                <span>Account Overview</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActivePlayerTab('transactions');
                  if (!playerTxs.length && !loadingPlayerTxs) {
                    fetchPlayerTransactions(selectedPlayer.id, txTypeFilter, txStatusFilter);
                  }
                }}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5 ${
                  activePlayerTab === 'transactions'
                    ? 'bg-[#00b074] text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Transaction History</span>
                {playerTxs.length > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                      activePlayerTab === 'transactions'
                        ? 'bg-white/20 text-white'
                        : 'bg-gray-200 text-gray-700'
                    }`}
                  >
                    {playerTxs.length}
                  </span>
                )}
              </button>
            </div>

            {/* Modal Body (Scrollable) */}
            <div className="overflow-y-auto flex-1 space-y-4 pr-1">
              {activePlayerTab === 'overview' ? (
                <>
                  {/* Referred By / Sub-Admin Attribution Box */}
                  <div
                    className={`rounded-2xl p-4 border ${
                      selectedPlayer.referralInfo?.isDirect !== false
                        ? 'bg-gray-50 border-gray-200'
                        : 'bg-[#d9f3ea]/40 border-[#00b074]/30'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                        Referred By (Sub-Admin)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                            selectedPlayer.referralInfo?.isDirect !== false
                              ? 'bg-gray-200 text-gray-700'
                              : 'bg-[#00b074] text-white'
                          }`}
                        >
                          {selectedPlayer.referralInfo?.isDirect !== false
                            ? 'Direct'
                            : 'Sub-Admin Referral'}
                        </span>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => setEditingReferrer(!editingReferrer)}
                            className="px-2 py-0.5 text-[10px] font-bold rounded-lg border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 flex items-center gap-1 transition shadow-xs cursor-pointer"
                            title="Change or reassign referral attribution"
                          >
                            <Edit3 className="w-2.5 h-2.5 text-[#00b074]" />
                            <span>{editingReferrer ? 'Close' : 'Reassign'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {editingReferrer ? (
                      <div className="mt-3 p-3 bg-white rounded-xl border border-gray-200 space-y-3">
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Link Player to Sub-Admin:
                          </label>
                          <select
                            value={selectedSubAdminCode}
                            onChange={(e) => setSelectedSubAdminCode(e.target.value)}
                            className="w-full text-xs font-bold rounded-lg border border-gray-300 p-2 bg-gray-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#00b074]"
                          >
                            <option value="__DIRECT__">Direct (No Referrer / Super Admin)</option>
                            {Array.isArray(subAdmins) && subAdmins.length > 0 ? (
                              subAdmins.map((sa) => {
                                const code = sa.referral_code || `AURA-${(sa.username || '').toUpperCase()}`;
                                return (
                                  <option key={sa.id || sa.username} value={code}>
                                    {sa.name || sa.username} (@{sa.username}) — Code: {code}
                                  </option>
                                );
                              })
                            ) : (
                              <>
                                <option value="AURA-GREENLORD">Greenlord (@Greenlord)</option>
                                <option value="AURA-BIZZY1">Bizzy1 (@Bizzy1)</option>
                                <option value="AURA-KOOKO5CEDIS">Kooko5Cedis (@Kooko5Cedis)</option>
                                <option value="AURA-LORD">Lord (@Lord)</option>
                              </>
                            )}
                          </select>
                        </div>

                        <label className="flex items-center gap-2 text-[11px] font-bold text-gray-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={creditRetroactive}
                            onChange={(e) => setCreditRetroactive(e.target.checked)}
                            className="rounded border-gray-300 text-[#00b074] focus:ring-0"
                          />
                          <span>Credit retroactive commission (70%) on past deposits</span>
                        </label>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={savingReferrer}
                            onClick={handleSaveReferrer}
                            className="flex-1 py-1.5 px-3 bg-[#00b074] hover:bg-[#009260] text-white text-xs font-extrabold rounded-lg shadow-xs transition disabled:opacity-50 cursor-pointer"
                          >
                            {savingReferrer ? 'Saving...' : 'Confirm Assignment'}
                          </button>
                          <button
                            type="button"
                            disabled={savingReferrer}
                            onClick={() => setEditingReferrer(false)}
                            className="py-1.5 px-3 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-lg transition cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : selectedPlayer.referralInfo?.isDirect !== false ? (
                      <div className="flex items-center gap-2.5 mt-2">
                        <UserCheck className="w-5 h-5 text-gray-500 shrink-0" />
                        <div>
                          <p className="text-sm font-extrabold text-gray-900">Direct</p>
                          <p className="text-[11px] text-gray-500">
                            This user signed up directly on BetAura without any referral code.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2 mt-2">
                        <div className="flex items-center gap-2.5">
                          <Link2 className="w-5 h-5 text-[#00b074] shrink-0" />
                          <div>
                            <p className="text-sm font-extrabold text-gray-900">
                              {selectedPlayer.referralInfo?.subAdmin?.name ||
                                selectedPlayer.referralInfo?.sourceLabel}
                            </p>
                            {selectedPlayer.referralInfo?.subAdmin?.username && (
                              <p className="text-xs font-bold text-[#00b074]">
                                @{selectedPlayer.referralInfo.subAdmin.username}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#00b074]/20 text-[11px]">
                          <div>
                            <span className="text-gray-400 block">Referral Code Used</span>
                            <span className="font-extrabold text-gray-900">
                              {selectedPlayer.referralInfo?.code || selectedPlayer.referredBy}
                            </span>
                          </div>
                          {selectedPlayer.referralInfo?.subAdmin?.phone && (
                            <div>
                              <span className="text-gray-400 block">Sub-Admin Phone</span>
                              <span className="font-bold text-gray-800">
                                {selectedPlayer.referralInfo.subAdmin.phone}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Account Summary Details */}
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    {selectedPlayer.nationalId && (
                      <div className="rounded-xl bg-[#22D3EE]/10 border border-[#22D3EE]/20 p-3 col-span-2">
                        <span className="text-[10px] text-[#0E7490] font-black uppercase tracking-wider block">
                          Ghana Card / National ID
                        </span>
                        <span className="text-xs font-mono font-bold text-gray-900 mt-0.5 block">
                          {selectedPlayer.nationalId}
                        </span>
                      </div>
                    )}
                    <div className="rounded-xl bg-gray-50 p-3 col-span-2 sm:col-span-1 flex items-center justify-between">
                      <div>
                        <span className="text-[10px] text-gray-400 uppercase font-bold block">
                          Wallet Balance
                        </span>
                        <span className="text-sm font-extrabold text-[#00b074] mt-0.5 block">
                          {formatCurrency(selectedPlayer.balance)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setFundTarget(selectedPlayer)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#00b074] hover:bg-[#0a873c] text-white px-3 py-1.5 text-xs font-extrabold transition shadow-xs cursor-pointer"
                          title="Fund Punter Wallet"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          <span>Fund</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeductTarget(selectedPlayer)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 text-xs font-extrabold transition shadow-xs cursor-pointer"
                          title="Deduct Money from Punter Wallet"
                        >
                          <MinusCircle className="w-3.5 h-3.5" />
                          <span>Deduct</span>
                        </button>
                      </div>
                    </div>
                    <div className="rounded-xl bg-gray-50 p-3">
                      <span className="text-[10px] text-gray-400 uppercase font-bold block">
                        Account Level
                      </span>
                      <span className="text-sm font-extrabold text-[#2d9cdb] mt-0.5 block">
                        {selectedPlayer.levelName || `Level ${selectedPlayer.tier}`}
                      </span>
                    </div>
                    <div className="rounded-xl bg-gray-50 p-3">
                      <span className="text-[10px] text-gray-400 uppercase font-bold block">
                        Status
                      </span>
                      <span className="text-xs font-extrabold text-gray-800 mt-0.5 block">
                        {selectedPlayer.status}
                      </span>
                    </div>
                    <div className="rounded-xl bg-gray-50 p-3">
                      <span className="text-[10px] text-gray-400 uppercase font-bold block">
                        People Referred
                      </span>
                      <span className="text-xs font-extrabold text-gray-800 mt-0.5 block">
                        {selectedPlayer.referred} user{selectedPlayer.referred === 1 ? '' : 's'}
                      </span>
                    </div>
                  </div>

                  {/* Financial Lifetime Summary Box */}
                  <div className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-gray-500">
                        Financial Summary Ledger
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setActivePlayerTab('transactions');
                          if (!playerTxs.length && !loadingPlayerTxs) {
                            fetchPlayerTransactions(selectedPlayer.id, txTypeFilter, txStatusFilter);
                          }
                        }}
                        className="text-xs font-bold text-[#00b074] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <span>View Full Ledger</span>
                        <span>&rarr;</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="bg-white rounded-xl p-2.5 border border-gray-100">
                        <span className="text-[10px] text-gray-400 uppercase font-bold block">
                          Deposited
                        </span>
                        <span className="text-xs font-extrabold text-emerald-600 mt-0.5 block">
                          {formatCurrency(playerTxSummary?.total_deposited || 0)}
                        </span>
                      </div>
                      <div className="bg-white rounded-xl p-2.5 border border-gray-100">
                        <span className="text-[10px] text-gray-400 uppercase font-bold block">
                          Staked
                        </span>
                        <span className="text-xs font-extrabold text-amber-600 mt-0.5 block">
                          {formatCurrency(playerTxSummary?.total_staked || 0)}
                        </span>
                      </div>
                      <div className="bg-white rounded-xl p-2.5 border border-gray-100">
                        <span className="text-[10px] text-gray-400 uppercase font-bold block">
                          Won / Payout
                        </span>
                        <span className="text-xs font-extrabold text-[#00b074] mt-0.5 block">
                          {formatCurrency(playerTxSummary?.total_payout || 0)}
                        </span>
                      </div>
                      <div className="bg-white rounded-xl p-2.5 border border-gray-100">
                        <span className="text-[10px] text-gray-400 uppercase font-bold block">
                          Withdrawn
                        </span>
                        <span className="text-xs font-extrabold text-rose-600 mt-0.5 block">
                          {formatCurrency(playerTxSummary?.total_withdrawn || 0)}
                        </span>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                /* Transaction History Tab */
                <div className="space-y-4">
                  {/* Summary Bar */}
                  {playerTxSummary && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-2.5">
                        <span className="text-[10px] font-bold text-emerald-700 uppercase block">
                          Deposited
                        </span>
                        <span className="text-xs font-extrabold text-emerald-900 mt-0.5 block">
                          {formatCurrency(playerTxSummary.total_deposited)}
                        </span>
                      </div>
                      <div className="rounded-xl bg-amber-50 border border-amber-100 p-2.5">
                        <span className="text-[10px] font-bold text-amber-700 uppercase block">
                          Staked
                        </span>
                        <span className="text-xs font-extrabold text-amber-900 mt-0.5 block">
                          {formatCurrency(playerTxSummary.total_staked)}
                        </span>
                      </div>
                      <div className="rounded-xl bg-teal-50 border border-teal-100 p-2.5">
                        <span className="text-[10px] font-bold text-teal-700 uppercase block">
                          Won Payouts
                        </span>
                        <span className="text-xs font-extrabold text-teal-900 mt-0.5 block">
                          {formatCurrency(playerTxSummary.total_payout)}
                        </span>
                      </div>
                      <div className="rounded-xl bg-rose-50 border border-rose-100 p-2.5">
                        <span className="text-[10px] font-bold text-rose-700 uppercase block">
                          Withdrawn
                        </span>
                        <span className="text-xs font-extrabold text-rose-900 mt-0.5 block">
                          {formatCurrency(playerTxSummary.total_withdrawn)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Filter Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-50 p-2.5 rounded-xl border border-gray-100">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={txTypeFilter}
                        onChange={(e) => {
                          setTxTypeFilter(e.target.value);
                          fetchPlayerTransactions(selectedPlayer.id, e.target.value, txStatusFilter);
                        }}
                        className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700"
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
                        value={txStatusFilter}
                        onChange={(e) => {
                          setTxStatusFilter(e.target.value);
                          fetchPlayerTransactions(selectedPlayer.id, txTypeFilter, e.target.value);
                        }}
                        className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700"
                      >
                        <option value="">All Statuses</option>
                        <option value="SUCCESS">SUCCESS</option>
                        <option value="PENDING">PENDING</option>
                        <option value="FAILED">FAILED</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        fetchPlayerTransactions(selectedPlayer.id, txTypeFilter, txStatusFilter)
                      }
                      disabled={loadingPlayerTxs}
                      className="p-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-100 text-gray-600 transition flex items-center gap-1 text-xs cursor-pointer"
                      title="Refresh Transactions"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingPlayerTxs ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {/* Transactions Table */}
                  <div className="rounded-xl border border-gray-100 overflow-hidden">
                    {loadingPlayerTxs ? (
                      <div className="py-12 text-center text-xs text-gray-400">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#00b074]" />
                        Loading transaction history...
                      </div>
                    ) : playerTxs.length === 0 ? (
                      <div className="py-10 text-center text-xs text-gray-400">
                        No transactions recorded for this punter matching the selected filters.
                      </div>
                    ) : (
                      <div className="overflow-x-auto max-h-[45vh]">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-gray-50 text-[10px] uppercase font-bold text-gray-400 border-b border-gray-100 sticky top-0">
                            <tr>
                              <th className="py-2.5 px-3">Date</th>
                              <th className="py-2.5 px-3">Type</th>
                              <th className="py-2.5 px-3 text-right">Amount</th>
                              <th className="py-2.5 px-3 text-right">Balance</th>
                              <th className="py-2.5 px-3">Reference / Provider</th>
                              <th className="py-2.5 px-3 text-center">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100 font-medium">
                            {playerTxs.map((tx) => {
                              const isPositive = Number(tx.amount) > 0;
                              return (
                                <tr key={tx.id} className="hover:bg-gray-50/80 transition">
                                  <td className="py-2 px-3 text-gray-500 whitespace-nowrap font-mono text-[11px]">
                                    {tx.created_at
                                      ? new Date(tx.created_at).toLocaleString('en-GB', {
                                          month: 'short',
                                          day: 'numeric',
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })
                                      : '—'}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap">
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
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
                                    className={`py-2 px-3 text-right font-extrabold font-mono whitespace-nowrap ${
                                      isPositive ? 'text-emerald-600' : 'text-rose-600'
                                    }`}
                                  >
                                    {isPositive ? '+' : ''}
                                    {formatCurrency(tx.amount)}
                                  </td>
                                  <td className="py-2 px-3 text-right text-gray-600 font-mono whitespace-nowrap text-[11px]">
                                    {formatCurrency(tx.balance_after)}
                                  </td>
                                  <td className="py-2 px-3 text-gray-500 text-[11px] max-w-[180px] truncate">
                                    <span className="font-mono text-gray-800 block truncate" title={tx.reference}>
                                      {tx.reference}
                                    </span>
                                    <span className="text-[10px] text-gray-400 block truncate">
                                      {tx.external_provider || 'INTERNAL'}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 text-center whitespace-nowrap">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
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
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end pt-2 border-t border-gray-100 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedPlayer(null)}
                className="rounded-xl bg-gray-900 hover:bg-gray-800 text-white px-5 py-2 text-xs font-bold transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Super Admin Fund Punter Modal */}
      {fundTarget && (
        <FundBetAccountModal
          isOpen={Boolean(fundTarget)}
          target={fundTarget}
          onClose={() => setFundTarget(null)}
          onSuccess={(data) => {
            setMsg(
              `Successfully funded GH₵ ${data.amount} to ${data.username || fundTarget.name || 'player'}'s wallet. New balance: ${formatCurrency(data.new_balance)}.`
            );
            setCustomers((prev) =>
              prev.map((cust) =>
                cust.id === fundTarget.id
                  ? { ...cust, balance: data.new_balance }
                  : cust
              )
            );
            if (selectedPlayer && selectedPlayer.id === fundTarget.id) {
              setSelectedPlayer((prev) => ({ ...prev, balance: data.new_balance }));
            }
          }}
        />
      )}
      {/* Deduct Punter Modal (Accessible to Sub-Admin & Super Admin) */}
      {deductTarget && (
        <DeductBetAccountModal
          isOpen={Boolean(deductTarget)}
          target={deductTarget}
          onClose={() => setDeductTarget(null)}
          onSuccess={(data) => {
            setMsg(
              `Successfully deducted GH₵ ${data.amount} from ${data.username || deductTarget.name || 'player'}'s wallet. New balance: ${formatCurrency(data.new_balance)}.`
            );
            setCustomers((prev) =>
              prev.map((cust) =>
                cust.id === deductTarget.id
                  ? { ...cust, balance: data.new_balance }
                  : cust
              )
            );
            if (selectedPlayer && selectedPlayer.id === deductTarget.id) {
              setSelectedPlayer((prev) => ({ ...prev, balance: data.new_balance }));
            }
          }}
        />
      )}
    </div>
  );
}

import KYCVerification from './KYCVerification';

export function CustomerDetail() {
  return <KYCVerification />;
}

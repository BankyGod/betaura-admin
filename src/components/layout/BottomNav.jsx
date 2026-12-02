import { useState, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Home,
  BarChart2,
  Users,
  Settings,
  LayoutGrid,
  X,
  ListOrdered,
  FileText,
  Trophy,
  Sliders,
  UserCheck,
  Calendar,
  RefreshCw,
  Wallet,
  Sparkles,
  ShieldCheck,
  DollarSign,
  LogOut,
  MessageSquare,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { adminApi } from '../../api/endpoints';

const primaryTabs = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/custom-games', label: 'Games', icon: Sparkles },
  { to: '/orders', label: 'Tickets', icon: ListOrdered },
  { to: '/customers', label: 'Players', icon: Users },
];

const appMenuActions = [
  { to: '/manual-deposits', label: 'Deposits & Fees', icon: Smartphone, color: 'bg-cyan-50 text-cyan-700', superAdminOnly: true },
  { to: '/customer-care', label: 'Customer Support', icon: MessageSquare, color: 'bg-blue-50 text-[#2d9cdb]', perm: ['customer_support', 'broadcast_alerts', 'manage_subadmins'] },
  { to: '/customer-detail', label: 'KYC Verification', icon: UserCheck, color: 'bg-emerald-50 text-emerald-600', perm: ['manage_users', 'upgrade_kyc', 'create_customer'] },
  { to: '/custom-games', label: 'Create & Mix', icon: Sparkles, color: 'bg-emerald-50 text-[#0e9f47]', perm: ['create_games', 'mix_booking'] },
  { to: '/orders', label: 'Bet Tickets', icon: ListOrdered, color: 'bg-emerald-50 text-[#0e9f47]', perm: 'override_tickets' },
  { to: '/order-detail', label: 'Ticket → WON', icon: FileText, color: 'bg-blue-50 text-[#2d9cdb]', perm: 'override_tickets' },
  { to: '/customers', label: 'Players & Tiers', icon: Users, color: 'bg-purple-50 text-purple-600', perm: 'manage_users' },
  { to: '/sub-admins', label: 'Sub-Admins', icon: ShieldCheck, color: 'bg-amber-50 text-amber-600', perm: 'manage_subadmins' },
  { to: '/sub-admin-earnings', label: 'Sub-Admin Moneymaking', icon: DollarSign, color: 'bg-emerald-50 text-emerald-600', perm: 'manage_subadmins' },
  { to: '/fixtures', label: 'Live Fixtures', icon: Trophy, color: 'bg-amber-50 text-amber-600', perm: 'manage_trading' },
  { to: '/trading', label: 'Trading Desk', icon: Sliders, color: 'bg-red-50 text-[#ff5b5b]', perm: 'manage_trading' },
  { to: '/wallet', label: 'Wallet & Payout', icon: Wallet, color: 'bg-emerald-50 text-[#0e9f47]', perm: 'manage_wallet' },
  { to: '/analytics', label: 'Analytics', icon: BarChart2, color: 'bg-indigo-50 text-indigo-600', perm: 'view_analytics' },
  { to: '/referrals', label: 'Referrals', icon: UserCheck, color: 'bg-teal-50 text-teal-600', perm: 'view_dashboard' },
  { to: '/live-sync', label: 'Feed Sync', icon: RefreshCw, color: 'bg-indigo-50 text-indigo-600', perm: 'manage_trading' },
  { to: '/audit-logs', label: 'Audit Logs', icon: Calendar, color: 'bg-slate-50 text-slate-700', perm: ['view_audit_logs', 'regulatory_compliance', 'view_dashboard'] },
  { to: '/settings', label: 'Settings', icon: Settings, color: 'bg-gray-100 text-gray-700' },
];

export default function BottomNav() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [supportUnread, setSupportUnread] = useState(0);
  const [pendingManualCount, setPendingManualCount] = useState(0);
  const [pendingKycCount, setPendingKycCount] = useState(0);
  const navigate = useNavigate();
  const { admin, hasPermission, logoutAdmin } = useAuth();
  const isSuperAdmin = Boolean(
    admin?.isSuperAdmin || admin?.role === 'ROLE_SUPER_ADMIN'
  );

  // Poll for live unread customer support inquiries & pending manual deposits
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await adminApi.getSupportThreads();
        if (active && Array.isArray(res.data)) {
          setSupportUnread(
            res.data.reduce((sum, t) => sum + Number(t.unread_count || 0), 0)
          );
        }
      } catch {
        // ignore transient errors
      }
      if (isSuperAdmin) {
        try {
          const [mRes, fRes] = await Promise.allSettled([
            adminApi.getManualDeposits({ status: 'PENDING', limit: 1 }),
            adminApi.getTierFeePayments({ status: 'PENDING', limit: 1 }),
          ]);
          const depCnt =
            mRes.status === 'fulfilled' ? Number(mRes.value.data?.summary?.pending_count || 0) : 0;
          const feeCnt =
            fRes.status === 'fulfilled' ? Number(fRes.value.data?.summary?.pending_count || 0) : 0;
          if (active) {
            setPendingManualCount(depCnt + feeCnt);
          }
        } catch {
          // ignore
        }
      }
      if (isSuperAdmin || hasPermission('upgrade_kyc') || hasPermission('manage_users')) {
        try {
          const kRes = await adminApi.getKycSubmissions({ status_filter: 'PENDING' });
          if (active && kRes.data) {
            const cnt =
              typeof kRes.data.pending_count === 'number'
                ? kRes.data.pending_count
                : Array.isArray(kRes.data.submissions)
                ? kRes.data.submissions.length
                : 0;
            setPendingKycCount(cnt);
          }
        } catch {
          // ignore
        }
      }
    };
    load();
    const interval = setInterval(load, 8000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [isSuperAdmin]);

  function handleLogout() {
    setSheetOpen(false);
    logoutAdmin();
    navigate('/login');
  }

  const visibleActions = appMenuActions.filter((item) => {
    if (item.superAdminOnly) return isSuperAdmin;
    if (!item.perm) return true;
    if (isSuperAdmin) return true;
    if (Array.isArray(item.perm)) {
      return item.perm.some((p) => hasPermission(p));
    }
    return hasPermission(item.perm);
  });

  return (
    <>
      {/* Mobile App Slide-Up Action Sheet for All Admin Modules */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end justify-center lg:hidden"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl p-5 pb-8 shadow-2xl animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mb-4" />
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-extrabold text-gray-900">Admin Console</h3>
                <p className="text-xs text-gray-400">Quick access to all BetAura tools</p>
              </div>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 max-h-[60vh] overflow-y-auto">
              {visibleActions.map(({ to, label, icon: Icon, color }) => {
                const isSupport = to === '/customer-care';
                const isManualDep = to === '/manual-deposits';
                const isKyc = to === '/customer-detail';
                return (
                  <button
                    key={to}
                    type="button"
                    onClick={() => {
                      setSheetOpen(false);
                      navigate(to);
                    }}
                    className="relative flex flex-col items-center gap-2 p-3 rounded-2xl bg-gray-50/80 hover:bg-gray-100 active:scale-95 transition text-center"
                  >
                    {isSupport && supportUnread > 0 && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-[#ff5b5b] text-white text-[9px] font-black shadow-xs">
                        {supportUnread > 99 ? '99+' : supportUnread}
                      </span>
                    )}
                    {isManualDep && pendingManualCount > 0 && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[9px] font-black shadow-xs animate-pulse">
                        {pendingManualCount > 99 ? '99+' : pendingManualCount}
                      </span>
                    )}
                    {isKyc && pendingKycCount > 0 && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-black shadow-xs animate-pulse">
                        {pendingKycCount > 99 ? '99+' : pendingKycCount}
                      </span>
                    )}
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${color}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-semibold text-gray-800 leading-tight">
                      {label}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="mt-4 w-full flex items-center justify-center gap-2 rounded-2xl bg-red-50 hover:bg-red-100 text-red-600 py-3 text-xs font-extrabold transition"
            >
              <LogOut className="w-4 h-4" />
              <span>Log Out ({admin?.name || 'Admin'})</span>
            </button>
          </div>
        </div>
      )}

      {/* Fixed Bottom App Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-gray-100 z-40 select-none">
        <div className="max-w-md mx-auto grid grid-cols-5 items-center pt-1.5 pb-2 px-2">
          {primaryTabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setSheetOpen(false)}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 py-1 rounded-xl text-[11px] font-semibold transition active:scale-95 ${
                  isActive ? 'text-[#0e9f47]' : 'text-gray-400 hover:text-gray-700'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : 'stroke-[1.8]'}`} />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}

          {/* 5th Tab: More / Tools Drawer */}
          <button
            type="button"
            onClick={() => setSheetOpen((prev) => !prev)}
            className={`relative flex flex-col items-center justify-center gap-1 py-1 rounded-xl text-[11px] font-semibold transition active:scale-95 ${
              sheetOpen ? 'text-[#0e9f47]' : 'text-gray-400 hover:text-gray-700'
            }`}
          >
            {(supportUnread > 0 || pendingManualCount > 0) && (
              <span className="absolute top-0.5 right-4 w-2.5 h-2.5 rounded-full bg-[#ff5b5b] ring-2 ring-white animate-pulse" />
            )}
            <LayoutGrid className="w-5 h-5" />
            <span>Tools</span>
          </button>
        </div>

        {/* Native iOS-style bottom home indicator pill */}
        <div className=" pb-1.5 flex justify-center">
          <div className="w-28 h-1 rounded-full bg-gray-900/80" />
        </div>
      </nav>
    </>
  );
}

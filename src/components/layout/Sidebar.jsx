import { useState, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Home,
  ListOrdered,
  FileText,
  Users,
  BarChart2,
  Star,
  Trophy,
  Sliders,
  UserCheck,
  Calendar,
  MessageSquare,
  Wallet,
  Crown,
  Sparkles,
  ShieldCheck,
  DollarSign,
  LogOut,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { adminApi } from '../../api/endpoints';

const navItems = [
  { to: '/', label: 'Dashboard', icon: Home, end: true, perm: 'view_dashboard' },
  {
    to: '/manual-deposits',
    label: 'Deposits & Tier Fees',
    icon: Smartphone,
    superAdminOnly: true,
  },
  {
    to: '/custom-games',
    label: 'Create & Mix Games',
    icon: Sparkles,
    perm: ['create_games', 'edit_games', 'script_goals', 'script_cards', 'control_match_clock', 'mix_booking'],
  },
  {
    to: '/orders',
    label: 'Bet Tickets (Won/Lost)',
    icon: ListOrdered,
    perm: ['view_bets', 'override_tickets', 'void_cancel_bets', 'settle_payouts'],
  },
  {
    to: '/order-detail',
    label: 'Ticket Detail',
    icon: FileText,
    perm: ['view_bets', 'override_tickets', 'void_cancel_bets', 'settle_payouts'],
  },
  {
    to: '/customers',
    label: 'Customers & Tiers',
    icon: Users,
    perm: [
      'manage_users',
      'create_customer',
      'upgrade_kyc',
      'suspend_users',
      'delete_users',
      'purge_customers',
      'reset_passwords',
      'adjust_balance',
    ],
  },
  { to: '/sub-admins', label: 'Sub-Admins & Roles', icon: ShieldCheck, perm: 'manage_subadmins' },
  { to: '/sub-admin-earnings', label: 'Sub-Admin Moneymaking', icon: DollarSign, perm: 'manage_subadmins' },
  { to: '/analytics', label: 'Analytics', icon: BarChart2, perm: ['view_analytics', 'export_reports', 'view_dashboard'] },
  { to: '/referrals', label: 'Referrals (70%)', icon: Star, perm: ['manage_referrals', 'adjust_commissions', 'view_dashboard'] },
  { to: '/fixtures', label: 'Fixtures & Odds', icon: Trophy, perm: ['view_fixtures', 'manage_trading', 'free_db_space'] },
  {
    to: '/trading',
    label: 'Trading Desk',
    icon: Sliders,
    perm: ['manage_trading', 'suspend_markets', 'override_odds', 'adjust_margins', 'settle_matches'],
  },
  {
    to: '/customer-detail',
    label: 'KYC Verification',
    icon: UserCheck,
    perm: ['manage_users', 'upgrade_kyc', 'create_customer'],
  },
  { to: '/customer-care', label: 'Customer Care', icon: MessageSquare, perm: ['customer_support', 'broadcast_alerts', 'manage_subadmins'] },
  { to: '/audit-logs', label: 'Audit Logs', icon: Calendar, perm: ['view_audit_logs', 'regulatory_compliance', 'view_dashboard'] },
  { to: '/live-sync', label: 'Live Feed Sync', icon: Trophy, perm: ['live_feed_sync', 'manage_trading', 'view_fixtures'] },
  { to: '/wallet', label: 'Wallet & Payouts', icon: Wallet, perm: ['manage_wallet', 'approve_withdrawals', 'view_payment_logs'] },
];

export default function Sidebar({ onQuickAction }) {
  const { admin, hasPermission, logoutAdmin } = useAuth();
  const navigate = useNavigate();
  const [pendingManualCount, setPendingManualCount] = useState(0);
  const [pendingKycCount, setPendingKycCount] = useState(0);
  const isSuperAdmin = Boolean(
    admin?.isSuperAdmin || admin?.role === 'ROLE_SUPER_ADMIN'
  );

  useEffect(() => {
    if (!isSuperAdmin && !hasPermission('upgrade_kyc') && !hasPermission('manage_users')) return;
    let active = true;
    const loadPending = async () => {
      if (isSuperAdmin) {
        try {
          const [res, feeRes] = await Promise.allSettled([
            adminApi.getManualDeposits({ status: 'PENDING', limit: 1 }),
            adminApi.getTierFeePayments({ status: 'PENDING', limit: 1 }),
          ]);
          const depCnt =
            res.status === 'fulfilled' ? Number(res.value.data?.summary?.pending_count || 0) : 0;
          const feeCnt =
            feeRes.status === 'fulfilled' ? Number(feeRes.value.data?.summary?.pending_count || 0) : 0;
          if (active) {
            setPendingManualCount(depCnt + feeCnt);
          }
        } catch {
          // ignore transient polling errors
        }
      }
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
        // ignore transient polling errors
      }
    };
    loadPending();
    const timer = setInterval(loadPending, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isSuperAdmin]);

  function handleLogout() {
    logoutAdmin();
    navigate('/login');
  }

  const visibleNavItems = navItems.filter((item) => {
    if (item.superAdminOnly) return isSuperAdmin;
    if (!item.perm) return true;
    if (Array.isArray(item.perm)) {
      return item.perm.some((p) => hasPermission(p));
    }
    return hasPermission(item.perm);
  });

  return (
    <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-gray-100 shrink-0 min-h-screen select-none">
      {/* Brand Header (Sedap style) */}
      <div className="px-7 pt-7 pb-4">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-[#00b074] flex items-center justify-center text-white shadow-sm">
            <Crown className="w-5 h-5 fill-white" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight leading-none">
              BetAura<span className="text-[#00b074]">.</span>
            </h1>
            <p className="text-[11px] text-gray-400 font-medium mt-1">
              {admin?.roleTitle || 'Super Administrator'}
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-4 space-y-1 overflow-y-auto">
        {visibleNavItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `group relative flex items-center gap-3.5 px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${
                isActive
                  ? 'bg-[#d9f3ea] text-[#00b074] font-semibold'
                  : 'text-gray-500 hover:bg-gray-50 hover:text-gray-800'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="absolute left-0 top-2 bottom-2 w-1 bg-[#00b074] rounded-r-full" />
                )}
                <Icon
                  className={`w-4 h-4 ${
                    isActive ? 'text-[#00b074]' : 'text-gray-400 group-hover:text-gray-600'
                  }`}
                />
                <span className="flex-1 truncate">{label}</span>
                {to === '/manual-deposits' && pendingManualCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black shadow-xs animate-pulse">
                    {pendingManualCount > 99 ? '99+' : pendingManualCount}
                  </span>
                )}
                {to === '/customer-detail' && pendingKycCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black shadow-xs animate-pulse">
                    {pendingKycCount > 99 ? '99+' : pendingKycCount}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Bottom Footer Info */}
      <div className="p-5">
        <div className="px-1 text-[11px] text-gray-400 space-y-0.5">
          <p className="font-semibold text-gray-500">BetAura Sportsbook Admin</p>
          <p>© 2026 All Rights Reserved</p>
          <p className="pt-1">
            Made with <span className="text-red-500">♥</span> for BetAura
          </p>
        </div>
      </div>
    </aside>
  );
}


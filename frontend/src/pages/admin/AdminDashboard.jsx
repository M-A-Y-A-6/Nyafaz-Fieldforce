import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Briefcase,
  Users,
  Store,
  Activity,
  DollarSign,
  Award,
  RefreshCw
} from 'lucide-react';
import { useDemoStore } from '../../context/DemoStoreContext';

export default function AdminDashboard() {
  const { adminAnalytics, fetchAdminAnalytics } = useDemoStore();
  const [refreshing, setRefreshing] = useState(false);

  const loadAnalytics = async () => {
    setRefreshing(true);
    await fetchAdminAnalytics();
    setRefreshing(false);
  };

  useEffect(() => {
    fetchAdminAnalytics();
  }, [fetchAdminAnalytics]);

  const totalManagers = adminAnalytics?.total_managers ?? 0;
  const totalExecutives = adminAnalytics?.total_executives ?? 0;
  const totalSalons = adminAnalytics?.total_salons ?? 0;
  const scheduledCount = adminAnalytics?.visit_scheduled_count ?? 0;
  const visitedCount = adminAnalytics?.visited_count ?? 0;
  const interestedCount = adminAnalytics?.interested_count ?? 0;
  const completedDeals = adminAnalytics?.completed_deals_count ?? 0;
  const totalRevenue = adminAnalytics?.total_revenue ?? 0;
  const managerBreakdown = adminAnalytics?.manager_breakdown ?? [];
  const executiveLeaderboard = adminAnalytics?.executive_leaderboard ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-indigo-600" />
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Organization Analytics Overview
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Real-time KPIs, manager-wise team output, and executive leaderboard across all territories.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAnalytics}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50 self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </div>

      {/* Top Organization KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Total Managers */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Total Managers</span>
            <Briefcase className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{totalManagers}</div>
          <p className="text-[11px] text-slate-400">Active territory leads</p>
        </div>

        {/* Total Executives */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Total Executives</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{totalExecutives}</div>
          <p className="text-[11px] text-slate-400">Field sales reps</p>
        </div>

        {/* Total Salons */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Total Salons</span>
            <Store className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{totalSalons}</div>
          <p className="text-[11px] text-slate-400">Accounts in pipeline</p>
        </div>

        {/* Active Pipeline (Scheduled / Visited / Interested) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Active Pipeline</span>
            <Activity className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {scheduledCount + visitedCount + interestedCount}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
              {scheduledCount} Scheduled
            </span>
            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
              {visitedCount} Visited
            </span>
            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
              {interestedCount} Interested
            </span>
          </div>
        </div>

        {/* Completed Deals / Revenue */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Completed Deals</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-600">
            {completedDeals}
          </div>
          <p className="text-xs font-bold text-slate-700">
            ₹{Number(totalRevenue || 0).toLocaleString('en-IN')} <span className="font-normal text-slate-400">revenue</span>
          </p>
        </div>
      </div>

      {/* Manager-Wise Team Performance Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Manager-Wise Team Performance
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Team headcount, total visits conducted, interested pipeline leads, and closed deals per manager.
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
            {managerBreakdown.length} Managers
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-5">Manager</th>
                <th className="py-3 px-4 text-center">Assigned Executives</th>
                <th className="py-3 px-4 text-center">Total Visits</th>
                <th className="py-3 px-4 text-center">Interested Leads</th>
                <th className="py-3 px-4 text-center">Completed Deals</th>
                <th className="py-3 px-5 text-right">Team Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {managerBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No managers found yet. Create a Sales Manager from User &amp; Team Management.
                  </td>
                </tr>
              ) : (
                managerBreakdown.map((mgr) => (
                  <tr key={mgr.manager_id} className="hover:bg-slate-50/70 transition">
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-slate-900">{mgr.manager_name}</div>
                      <div className="text-[11px] text-slate-500">{mgr.email}</div>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-800">
                        {mgr.assigned_executives_count}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="font-bold text-slate-900">{mgr.total_visits}</span>
                      <span className="block text-[10px] text-slate-400">
                        {mgr.completed_visits} completed
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {mgr.interested_leads ?? 0}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {mgr.converted_deals}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right font-semibold text-slate-900">
                      ₹{Number(mgr.revenue || 0).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Executive Leaderboard Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-500" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Executive Leaderboard
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                All Sales Executives ranked by conversions, revenue, and completed visits.
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
            {executiveLeaderboard.length} Executives
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-5 w-16">Rank</th>
                <th className="py-3 px-4">Sales Executive</th>
                <th className="py-3 px-4">Assigned Manager</th>
                <th className="py-3 px-4 text-center">Visits Completed</th>
                <th className="py-3 px-4 text-center">Conversions</th>
                <th className="py-3 px-5 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {executiveLeaderboard.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No sales executives found.
                  </td>
                </tr>
              ) : (
                executiveLeaderboard.map((exec, index) => (
                  <tr key={exec.id} className="hover:bg-slate-50/70 transition">
                    <td className="py-3.5 px-5 font-bold text-slate-500">
                      #{index + 1}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{exec.full_name}</div>
                      <div className="text-[11px] text-slate-500">{exec.email}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      {exec.manager_name ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                          {exec.manager_name}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                          Unassigned
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="font-bold text-slate-900">{exec.completed_visits}</span>
                      <span className="text-[11px] text-slate-400"> / {exec.assigned_visits}</span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {exec.conversions}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right font-semibold text-slate-900">
                      ₹{Number(exec.revenue || 0).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

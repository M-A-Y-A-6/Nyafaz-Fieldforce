import React, { useEffect, useState, useMemo } from 'react';
import {
  UserPlus,
  Users,
  Search,
  KeyRound,
  Trash2,
  X,
  AlertTriangle
} from 'lucide-react';
import { useDemoStore } from '../../context/DemoStoreContext';
import OnboardingCredentialBanner from '../../components/OnboardingCredentialBanner';

export default function AdminUsers() {
  const {
    currentUser,
    adminUsers,
    fetchAdminUsers,
    createAdminUser,
    assignExecutiveManager,
    resetAdminUserPassword,
    deleteAdminUser,
    isLoading
  } = useDemoStore();

  const [activeTab, setActiveTab] = useState('manager'); // 'manager' | 'executive'
  const [searchQuery, setSearchQuery] = useState('');

  // Create User Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [selectedManagerId, setSelectedManagerId] = useState('');
  const [createError, setCreateError] = useState('');

  // Credential Banner State (shown after create or password reset)
  const [credentialBanner, setCredentialBanner] = useState(null);

  // Reset Password Modal State
  const [resetTargetUser, setResetTargetUser] = useState(null);
  const [customResetPassword, setCustomResetPassword] = useState('');
  const [resetError, setResetError] = useState('');

  // Delete Confirmation Modal State
  const [deleteTargetUser, setDeleteTargetUser] = useState(null);

  useEffect(() => {
    fetchAdminUsers();
  }, [fetchAdminUsers]);

  const managers = useMemo(
    () => adminUsers.filter((u) => u.role === 'manager'),
    [adminUsers]
  );

  const executives = useMemo(
    () => adminUsers.filter((u) => u.role === 'executive'),
    [adminUsers]
  );

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return adminUsers.filter((u) => {
      if (u.role !== activeTab) return false;
      if (!q) return true;
      return (
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.manager_name || '').toLowerCase().includes(q)
      );
    });
  }, [adminUsers, activeTab, searchQuery]);

  const handleOpenCreateModal = () => {
    setFullName('');
    setEmail('');
    setSelectedManagerId('');
    setCreateError('');
    setIsCreateOpen(true);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setCreateError('');
    if (!fullName.trim() || !email.trim()) {
      setCreateError('Full name and email address are required.');
      return;
    }

    const lockedRole = activeTab; // Strictly scoped to active tab ('manager' | 'executive')
    const res = await createAdminUser({
      full_name: fullName,
      email,
      role: lockedRole,
      manager_id: lockedRole === 'executive' ? selectedManagerId || null : null
    });

    if (res?.success) {
      setIsCreateOpen(false);
      setCredentialBanner({
        email: res.user?.email,
        fullName: res.user?.full_name,
        role: res.user?.role,
        tempPassword: res.temp_password,
        emailSent: Boolean(res.email_sent),
        emailError: res.email_error
      });
    } else {
      setCreateError(res?.error || 'Failed to create user.');
    }
  };

  const handleReassignManager = async (userId, newManagerId) => {
    await assignExecutiveManager(userId, newManagerId || null);
  };

  const handleOpenResetModal = (user) => {
    setResetTargetUser(user);
    setCustomResetPassword('');
    setResetError('');
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setResetError('');
    const trimmed = customResetPassword.trim();
    if (trimmed && trimmed.length < 6) {
      setResetError('Custom temporary password must be at least 6 characters.');
      return;
    }

    const res = await resetAdminUserPassword(resetTargetUser.id, trimmed || null);
    if (res?.success) {
      const target = resetTargetUser;
      setResetTargetUser(null);
      setCredentialBanner({
        email: target.email,
        fullName: target.full_name,
        role: target.role,
        tempPassword: res.temp_password,
        emailSent: Boolean(res.email_sent),
        emailError: res.email_error,
        isReset: true
      });
    } else {
      setResetError(res?.error || 'Failed to reset password.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetUser) return;
    const res = await deleteAdminUser(deleteTargetUser.id);
    if (res?.success) {
      setDeleteTargetUser(null);
    }
  };

  const getRoleBadge = (userRole) => {
    if (userRole === 'manager') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
          Sales Manager
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
        Sales Executive
      </span>
    );
  };

  const isManagerTab = activeTab === 'manager';

  return (
    <div className="space-y-6">
      {/* Header & Action Button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            User &amp; Team Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Create Managers and Sales Executives, manage reporting hierarchy, and reset passwords.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreateModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer self-start"
        >
          <UserPlus className="w-4 h-4" />
          <span>{isManagerTab ? '+ Add Manager' : '+ Add Executive'}</span>
        </button>
      </div>

      {/* Confirmation Banner with Email Status & Temporary Password */}
      <OnboardingCredentialBanner
        banner={credentialBanner}
        onDismiss={() => setCredentialBanner(null)}
      />

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200 self-start">
          {[
            { id: 'manager', label: 'Managers', count: managers.length },
            { id: 'executive', label: 'Executives', count: executives.length }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-200/70 text-slate-700">
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Search name, email, or manager..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-5">User</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">
                  {isManagerTab ? 'Team Size' : 'Assigned Manager'}
                </th>
                <th className="py-3 px-4 text-center">Activity</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    <Users className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                    No users match the current filter.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const isSelf = String(user.id) === String(currentUser?.id);
                  return (
                    <tr key={user.id} className="hover:bg-slate-50/70 transition">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {user.full_name}
                          </span>
                          {user.must_change_password && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                              Temp Password
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{user.email}</div>
                      </td>

                      <td className="py-3.5 px-4">{getRoleBadge(user.role)}</td>

                      <td className="py-3.5 px-4">
                        {user.role === 'executive' ? (
                          <select
                            aria-label={`Assign manager for ${user.full_name}`}
                            value={user.manager_id || ''}
                            disabled={isLoading}
                            onChange={(e) => handleReassignManager(user.id, e.target.value)}
                            className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                          >
                            <option value="">Unassigned</option>
                            {managers.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.full_name}
                              </option>
                            ))}
                          </select>
                        ) : user.role === 'manager' ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                            {user.assigned_executives_count ?? 0} Executives
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">All Teams</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        {user.role === 'admin' ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <div className="inline-flex items-center gap-2 text-[11px]">
                            <span className="text-slate-600">
                              <strong className="text-slate-900">{user.assigned_visits ?? 0}</strong> visits
                            </span>
                            <span className="text-slate-300">•</span>
                            <span className="text-emerald-700">
                              <strong>{user.conversions ?? 0}</strong> deals
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenResetModal(user)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 text-slate-700 text-[11px] font-semibold transition cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Reset Password</span>
                          </button>

                          <button
                            type="button"
                            disabled={isSelf}
                            title={isSelf ? 'Cannot delete your own admin account' : `Delete ${user.full_name}`}
                            onClick={() => setDeleteTargetUser(user)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-600 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-semibold transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create User Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {isManagerTab ? 'Add Sales Manager' : 'Add Sales Executive'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Generates a temporary password &amp; sends onboarding email
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div className="p-2.5 text-xs rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ananya Sharma"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Address <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. ananya@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {!isManagerTab && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Assign to Manager
                  </label>
                  <select
                    value={selectedManagerId}
                    onChange={(e) => setSelectedManagerId(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Unassigned --</option>
                    {managers.map((mgr) => (
                      <option key={mgr.id} value={mgr.id}>
                        {mgr.full_name} ({mgr.email})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg shadow-xs transition cursor-pointer"
                >
                  {isLoading
                    ? 'Creating...'
                    : isManagerTab
                      ? 'Add Manager'
                      : 'Add Executive'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Reset User Password</h3>
                  <p className="text-xs text-slate-500">{resetTargetUser.full_name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetTargetUser(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetError && (
              <div className="p-2.5 text-xs rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                {resetError}
              </div>
            )}

            <form onSubmit={handleResetSubmit} className="space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Leave blank to auto-generate a secure 10-character temporary password, or enter one manually.{' '}
                <span className="font-semibold text-slate-800">
                  The user will be required to set their own password on next login.
                </span>
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Temporary Password (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Leave empty to auto-generate"
                  value={customResetPassword}
                  onChange={(e) => setCustomResetPassword(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setResetTargetUser(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg shadow-xs transition cursor-pointer"
                >
                  {isLoading ? 'Resetting...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-6 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Delete User</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Are you sure you want to delete <span className="font-bold text-slate-900">{deleteTargetUser.full_name}</span>? This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-lg shadow-xs transition cursor-pointer"
              >
                {isLoading ? 'Deleting...' : 'Delete User'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

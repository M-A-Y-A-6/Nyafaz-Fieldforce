import React, { useState, useEffect } from 'react';
import { Mail, UserPlus, X, Calendar } from 'lucide-react';
import { useDemoStore } from '../../context/DemoStoreContext';
import SalespersonScheduleModal from '../../components/manager/SalespersonScheduleModal';
import OnboardingCredentialBanner from '../../components/OnboardingCredentialBanner';

export default function SalesExecutives() {
  const {
    users,
    executives: contextExecutives,
    visits,
    salons,
    addExecutive,
    isLoading,
    refreshAllData
  } = useDemoStore();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedScheduleExec, setSelectedScheduleExec] = useState(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [modalError, setModalError] = useState('');
  const [credentialBanner, setCredentialBanner] = useState(null);

  // Auto-refresh executives data on mount
  useEffect(() => {
    refreshAllData();
  }, [refreshAllData]);

  const executives =
    contextExecutives && contextExecutives.length > 0
      ? contextExecutives
      : users.filter((u) => u.role === 'executive');

  const handleOpenModal = () => {
    setFullName('');
    setEmail('');
    setModalError('');
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setModalError('');
  };

  const handleCreateExecutive = async (e) => {
    e.preventDefault();
    setModalError('');

    if (!fullName.trim() || !email.trim()) {
      setModalError('Please fill in all required fields.');
      return;
    }

    const res = await addExecutive({
      full_name: fullName.trim(),
      email: email.trim().toLowerCase()
    });

    if (res?.success) {
      handleCloseModal();
      setCredentialBanner({
        email: res.user?.email,
        fullName: res.user?.full_name || res.user?.name,
        role: 'executive',
        tempPassword: res.temp_password,
        emailSent: Boolean(res.email_sent),
        emailError: res.email_error
      });
    } else {
      setModalError(res?.error || 'Failed to create executive account.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Title & Action Bar */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Sales Executives
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Assigned field representatives and core performance metrics.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenModal}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>+ Add Executive</span>
        </button>
      </div>

      {/* Onboarding Confirmation Banner */}
      <OnboardingCredentialBanner
        banner={credentialBanner}
        onDismiss={() => setCredentialBanner(null)}
      />

      {/* List of Executives */}
      {executives.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
          No sales executives assigned to your team yet. Click <span className="font-semibold text-slate-700">+ Add Executive</span> to onboard your first field representative.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {executives.map((exec) => {
            const execVisits = visits.filter((v) => v.executive_id === exec.id);
            const assignedVisits = exec.assigned_visits ?? execVisits.length;
            const completedVisits =
              exec.completed_visits ?? execVisits.filter((v) => v.status === 'Completed').length;
            const conversions =
              exec.conversions ??
              salons.filter(
                (s) =>
                  s.assigned_executive_id === exec.id &&
                  (s.lead_status === 'Converted' || s.lead_status === 'Completed')
              ).length;

            return (
              <div
                key={exec.id}
                className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4"
              >
                {/* Profile info: Name, Email */}
                <div className="border-b border-slate-100 pb-3">
                  <div className="font-bold text-slate-900 text-base">
                    {exec.name || exec.full_name}
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    <span>{exec.email}</span>
                  </div>
                </div>

                {/* Performance Numbers */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                    <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                      Assigned
                    </span>
                    <span className="text-base font-bold text-slate-900">
                      {assignedVisits}
                    </span>
                  </div>

                  <div className="p-2.5 bg-emerald-50/60 rounded-lg border border-emerald-100">
                    <span className="text-[10px] text-emerald-700 uppercase font-semibold block">
                      Completed
                    </span>
                    <span className="text-base font-bold text-emerald-700">
                      {completedVisits}
                    </span>
                  </div>

                  <div className="p-2.5 bg-indigo-50/60 rounded-lg border border-indigo-100">
                    <span className="text-[10px] text-indigo-700 uppercase font-semibold block">
                      Conversions
                    </span>
                    <span className="text-base font-bold text-indigo-700">
                      {conversions}
                    </span>
                  </div>
                </div>

                {/* View Full Schedule Button */}
                <div className="pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setSelectedScheduleExec(exec)}
                    className="w-full py-2 px-3 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50 text-indigo-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                    <span>View Full Schedule</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Executive Modal (Auto-generates Temp Password) */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Onboard Sales Executive
                  </h3>
                  <p className="text-xs text-slate-500">
                    Auto-generates a temporary password &amp; sends onboarding email
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-2.5 text-xs rounded-lg bg-rose-50 text-rose-600 border border-rose-200">
                {modalError}
              </div>
            )}

            <form onSubmit={handleCreateExecutive} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Vikramaditya Rao"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder-slate-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Address <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. vikram@nyafaz-demo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder-slate-400"
                />
              </div>

              <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-100 text-[11px] text-indigo-800 leading-relaxed">
                A secure 10-character temporary password will be created automatically. The executive will be required to set their own personal password on first login.
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg shadow-xs transition cursor-pointer"
                >
                  {isLoading ? 'Creating...' : 'Create Executive'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Salesperson Calendar Pop-Up Modal */}
      {selectedScheduleExec && (
        <SalespersonScheduleModal
          isOpen={Boolean(selectedScheduleExec)}
          onClose={() => setSelectedScheduleExec(null)}
          executive={selectedScheduleExec}
        />
      )}
    </div>
  );
}

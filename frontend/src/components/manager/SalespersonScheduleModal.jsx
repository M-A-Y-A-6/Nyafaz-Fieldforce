import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Mail,
  Plus,
  CheckCircle2,
  Sparkles
} from 'lucide-react';
import { useDemoStore } from '../../context/DemoStoreContext';
import GpsStatusBadge from '../GpsStatusBadge';
import { formatAddress } from '../../utils/address';
import {
  formatDate,
  formatTime,
  formatVisitScheduleTime,
  getVisitTimeString
} from '../../utils/dateTime';
import { extractGpsInfo } from '../../utils/gps';

const toLocalDateString = (d) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const isSameDay = (d1, d2) =>
  d1.getFullYear() === d2.getFullYear() &&
  d1.getMonth() === d2.getMonth() &&
  d1.getDate() === d2.getDate();

const getStatusBadgeClasses = (liveStatus) => {
  switch (liveStatus) {
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'In Progress':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'Interested':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    case 'Visited':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    default:
      return 'bg-amber-50 text-amber-700 border-amber-200';
  }
};

export default function SalespersonScheduleModal({
  isOpen,
  onClose,
  executive,
  onSelectDate
}) {
  const { visits, salons, sales, dailyAssignmentLimit } = useDemoStore();
  const [viewMode, setViewMode] = useState('month'); // 'month' | 'week'
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedDateStr, setSelectedDateStr] = useState(() => toLocalDateString(new Date()));
  const [selectedVisitId, setSelectedVisitId] = useState(null);

  const [today] = useState(() => new Date());

  // Close cleanly on Escape key
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const execId = executive?.id;

  // Enrich visits for the selected salesperson
  const execVisits = useMemo(() => {
    if (!execId) return [];
    return visits
      .filter((v) => String(v.executive_id) === String(execId) && v.status !== 'Cancelled')
      .map((v) => {
        const s = salons.find((salon) => salon.salon_id === v.salon_id);
        const sale = sales.find((item) => item.salon_id === v.salon_id);
        const hasCheckedIn = Boolean(v.check_in_time || v.check_in?.time);
        const hasCheckedOut = Boolean(
          v.check_out_time || v.check_out?.time || v.status === 'Completed'
        );
        const isInProgress = hasCheckedIn && !hasCheckedOut;

        const rawLead = s?.lead_status || v.lead_status || 'Visit Scheduled';
        const isDealCompleted =
          rawLead === 'Converted' || rawLead === 'Completed' || Boolean(sale);

        let liveStatus = 'Visit Scheduled';
        if (isDealCompleted) {
          liveStatus = 'Completed';
        } else if (isInProgress) {
          liveStatus = 'In Progress';
        } else if (!hasCheckedIn) {
          liveStatus = 'Visit Scheduled';
        } else if (rawLead === 'Interested' || rawLead === 'Proposal / Discussion') {
          liveStatus = 'Interested';
        } else {
          liveStatus = 'Visited';
        }

        return {
          ...v,
          salon_name: v.salon_name || s?.salon_name || 'Salon Outlet',
          address: formatAddress(v.address || s?.address, v.city || s?.city),
          city: v.city || s?.city || '',
          liveStatus,
          hasCheckedIn,
          hasCheckedOut,
          isInProgress,
          isDealCompleted,
          visit_type: v.visit_type || 'Initial',
          created_at: v.created_at || ''
        };
      })
      .sort((a, b) => {
        const dateDiff = new Date(b.scheduled_date) - new Date(a.scheduled_date);
        if (dateDiff !== 0) return dateDiff;
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      });
  }, [visits, salons, sales, execId]);

  // Group visits by YYYY-MM-DD
  const visitsByDate = useMemo(() => {
    const map = {};
    for (const v of execVisits) {
      const key = v.scheduled_date;
      if (!key) continue;
      if (!map[key]) map[key] = [];
      map[key].push(v);
    }
    return map;
  }, [execVisits]);

  // Compute grid days for Month or Week view (Monday-first)
  const calendarDays = useMemo(() => {
    if (viewMode === 'week') {
      const anchor = new Date(currentDate);
      const distanceToMonday = (anchor.getDay() + 6) % 7;
      const monday = new Date(anchor);
      monday.setDate(anchor.getDate() - distanceToMonday);
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        return { date: d, inCurrentMonth: true };
      });
    }

    // Monthly calendar matrix
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const lastOfMonth = new Date(year, month + 1, 0);
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const totalDays = lastOfMonth.getDate();
    const totalCells = Math.ceil((startOffset + totalDays) / 7) * 7;

    const cells = [];
    for (let i = 0; i < totalCells; i++) {
      const d = new Date(year, month, 1 - startOffset + i);
      cells.push({
        date: d,
        inCurrentMonth: d.getMonth() === month
      });
    }
    return cells;
  }, [currentDate, viewMode]);

  const headerPeriodText = useMemo(() => {
    if (viewMode === 'week') {
      const start = calendarDays[0]?.date;
      const end = calendarDays[6]?.date;
      if (!start || !end) return '';
      return `${start.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric'
      })} – ${end.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      })}`;
    }
    return currentDate.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric'
    });
  }, [calendarDays, currentDate, viewMode]);

  const selectedDayVisits = useMemo(
    () => visitsByDate[selectedDateStr] || [],
    [visitsByDate, selectedDateStr]
  );

  const selectedVisit = useMemo(
    () => execVisits.find((v) => v.id === selectedVisitId) || null,
    [execVisits, selectedVisitId]
  );

  if (!isOpen || !executive) return null;

  const execName = executive.name || executive.full_name || 'Sales Executive';
  const execCity = executive.city || '';
  const selectedDayCount = selectedDayVisits.length;
  const isSelectedDayFull = selectedDayCount >= dailyAssignmentLimit;

  const handlePrev = () => {
    setCurrentDate((prev) => {
      const next = new Date(prev);
      if (viewMode === 'week') {
        next.setDate(next.getDate() - 7);
      } else {
        next.setMonth(next.getMonth() - 1);
      }
      return next;
    });
  };

  const handleNext = () => {
    setCurrentDate((prev) => {
      const next = new Date(prev);
      if (viewMode === 'week') {
        next.setDate(next.getDate() + 7);
      } else {
        next.setMonth(next.getMonth() + 1);
      }
      return next;
    });
  };

  const handleToday = () => {
    const now = new Date();
    setCurrentDate(now);
    setSelectedDateStr(toLocalDateString(now));
    setSelectedVisitId(null);
  };

  const handleSelectCell = (dateStr, visitId = null) => {
    setSelectedDateStr(dateStr);
    setSelectedVisitId(visitId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/50 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${execName} Full Schedule`}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl max-w-5xl w-full shadow-2xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0 bg-white">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
                Salesperson Calendar
              </span>
              <span className="text-xs text-slate-500 font-medium">
                {execVisits.length} Scheduled / Recorded Visits
              </span>
            </div>
            <h3 className="text-lg font-bold text-slate-900 leading-tight">{execName}</h3>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              {executive.email && (
                <span className="inline-flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span>{executive.email}</span>
                </span>
              )}
              {execCity && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{execCity}</span>
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close schedule modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar: Month / Week Toggle + Navigation */}
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <div className="inline-flex p-0.5 bg-slate-200/70 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  viewMode === 'month'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Month
              </button>
              <button
                type="button"
                onClick={() => setViewMode('week')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                  viewMode === 'week'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Week
              </button>
            </div>

            <span className="text-sm font-bold text-slate-900 pl-1">
              {headerPeriodText}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrev}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              aria-label="Previous period"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleToday}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              aria-label="Next period"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body: Calendar Grid + Selected Date/Visit Detail Panel */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* Calendar Grid */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            {/* Weekday Header */}
            <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200 text-center divide-x divide-slate-200">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
                <div
                  key={day}
                  className="py-2 text-[11px] font-bold text-slate-500 uppercase tracking-wider"
                >
                  {day}
                </div>
              ))}
            </div>

            {/* Day Cells */}
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
              {calendarDays.map(({ date: cellDate, inCurrentMonth }) => {
                const dateStr = toLocalDateString(cellDate);
                const dayVisits = visitsByDate[dateStr] || [];
                const count = dayVisits.length;
                const isFull = count >= dailyAssignmentLimit;
                const isToday = isSameDay(cellDate, today);
                const isSelected = dateStr === selectedDateStr;

                return (
                  <div
                    key={dateStr}
                    onClick={() => handleSelectCell(dateStr, null)}
                    className={`p-1.5 sm:p-2 transition cursor-pointer flex flex-col gap-1 ${
                      viewMode === 'week' ? 'min-h-[160px]' : 'min-h-[92px] sm:min-h-[104px]'
                    } ${
                      !inCurrentMonth
                        ? 'bg-slate-50/70 text-slate-400'
                        : isSelected
                          ? 'bg-indigo-50/40 ring-2 ring-inset ring-indigo-500'
                          : isToday
                            ? 'bg-indigo-50/15'
                            : 'bg-white hover:bg-slate-50/80'
                    }`}
                  >
                    {/* Date Number + Capacity Pill */}
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[11px] font-bold w-6 h-6 leading-6 text-center rounded-full ${
                          isToday
                            ? 'bg-indigo-600 text-white'
                            : inCurrentMonth
                              ? 'text-slate-800'
                              : 'text-slate-400'
                        }`}
                      >
                        {cellDate.getDate()}
                      </span>

                      {count > 0 && (
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold border ${
                            isFull
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                          title={`${count}/${dailyAssignmentLimit} visits booked`}
                        >
                          {isFull ? 'Full' : `${count}/${dailyAssignmentLimit}`}
                        </span>
                      )}
                    </div>

                    {/* Visits on this date */}
                    <div className="space-y-1 overflow-y-auto max-h-28">
                      {dayVisits.map((v) => {
                        const isItemSelected = selectedVisitId === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectCell(dateStr, v.id);
                            }}
                            className={`w-full text-left px-1.5 py-1 rounded border text-[10px] leading-tight transition cursor-pointer ${getStatusBadgeClasses(
                              v.liveStatus
                            )} ${isItemSelected ? 'ring-2 ring-indigo-500' : ''}`}
                            title={`${v.salon_name} — ${v.liveStatus}`}
                          >
                            <div className="font-bold truncate">{v.salon_name}</div>
                            <div className="flex items-center justify-between gap-1 opacity-85 text-[9px] mt-0.5">
                              <span className="truncate">{v.liveStatus}</span>
                              {viewMode === 'week' && (
                                <span className="shrink-0">{getVisitTimeString(v)}</span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Date & Visit Details Panel */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-indigo-600" />
                <span className="text-xs font-bold text-slate-900">
                  {formatDate(selectedDateStr)}
                </span>
                <span className="text-[11px] text-slate-400">({selectedDateStr})</span>
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${
                    isSelectedDayFull
                      ? 'bg-rose-100 text-rose-800 border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {selectedDayCount}/{dailyAssignmentLimit} visits booked{' '}
                  {isSelectedDayFull ? '• Full' : ''}
                </span>

                {onSelectDate && !isSelectedDayFull && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDate(selectedDateStr);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Assign on {selectedDateStr}</span>
                  </button>
                )}
              </div>
            </div>

            {selectedDayVisits.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-400">
                No visits scheduled on {formatDate(selectedDateStr)} — all {dailyAssignmentLimit} slots available.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {selectedDayVisits.map((v) => {
                  const isHighlighted = selectedVisit?.id === v.id;
                  return (
                    <div
                      key={v.id}
                      onClick={() => setSelectedVisitId(v.id)}
                      className={`p-3.5 rounded-xl bg-white border text-xs space-y-2 transition cursor-pointer ${
                        isHighlighted
                          ? 'border-indigo-500 ring-2 ring-indigo-100'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-sm truncate">
                            {v.salon_name}
                          </div>
                          {v.address && (
                            <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="truncate">{v.address}</span>
                            </div>
                          )}
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 inline-flex items-center gap-1 ${getStatusBadgeClasses(
                            v.liveStatus
                          )}`}
                        >
                          {v.liveStatus === 'Completed' && (
                            <CheckCircle2 className="w-3 h-3" />
                          )}
                          {v.liveStatus === 'Interested' && (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>{v.liveStatus}</span>
                        </span>
                      </div>

                      <div className="pt-2 border-t border-slate-100 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            <span>
                              {v.check_in_time
                                ? `Check-in: ${formatTime(v.check_in_time)}`
                                : formatVisitScheduleTime(v)}
                            </span>
                          </span>
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            {v.visit_type} Visit
                          </span>
                        </div>
                        {(() => {
                          const checkInGps = extractGpsInfo(v, 'check_in');
                          const checkOutGps = extractGpsInfo(v, 'check_out');
                          if (!checkInGps && !checkOutGps) return null;
                          return (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {checkInGps && (
                                <GpsStatusBadge
                                  labelPrefix="In:"
                                  gpsVerified={checkInGps.gpsVerified}
                                  lat={checkInGps.lat}
                                  lng={checkInGps.lng}
                                />
                              )}
                              {checkOutGps && (
                                <GpsStatusBadge
                                  labelPrefix="Out:"
                                  gpsVerified={checkOutGps.gpsVerified}
                                  lat={checkOutGps.lat}
                                  lng={checkOutGps.lng}
                                />
                              )}
                            </div>
                          );
                        })()}
                      </div>

                      {(v.feedback?.notes || (typeof v.feedback === 'string' && v.feedback)) && (
                        <div className="p-2 rounded-lg bg-slate-50 border border-slate-100 text-[11px] text-slate-600">
                          {typeof v.feedback === 'string' ? v.feedback : v.feedback.notes}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 shrink-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-semibold text-slate-600">Statuses:</span>
            {['Visit Scheduled', 'In Progress', 'Visited', 'Interested', 'Completed'].map(
              (st) => (
                <span
                  key={st}
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${getStatusBadgeClasses(
                    st
                  )}`}
                >
                  {st}
                </span>
              )
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

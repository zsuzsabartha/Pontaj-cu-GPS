
import React, { useState } from 'react';
import { DailySchedule, WorkSchedule, User, Role, Holiday, Timesheet, LeaveRequest, LeaveStatus } from '../types';
import { isDateInLockedPeriod } from '../constants';
import { formatDateRO } from '../utils/date';
import { ChevronLeft, ChevronRight, CalendarClock, Moon, Sun, Clock, PartyPopper, X, Check, Trash2, Edit, ShieldCheck, Lock, Briefcase, Palmtree, Coffee, Info, Hourglass } from 'lucide-react';

interface ScheduleCalendarProps {
    currentUser: User;
    users: User[]; // All users (for Manager to select)
    schedules: DailySchedule[];
    holidays: Holiday[];
    timesheets: Timesheet[]; // History data
    leaves: LeaveRequest[]; // Leave data
    lockedDate: string; // Passed from App state
    workSchedules: WorkSchedule[]; // New Prop
    onAssignSchedule: (userId: string, date: string, scheduleId: string) => void;
}

const ScheduleCalendar: React.FC<ScheduleCalendarProps> = ({ currentUser, users, schedules, holidays, timesheets, leaves, lockedDate, workSchedules, onAssignSchedule }) => {
    const [currentDate, setCurrentDate] = useState(new Date());
    const [selectedUser, setSelectedUser] = useState<string>(currentUser.id);
    const [selectionModal, setSelectionModal] = useState<{ isOpen: boolean, dateStr: string, day: number } | null>(null);

    const isManager = currentUser.roles.includes(Role.MANAGER) || currentUser.roles.includes(Role.ADMIN) || currentUser.roles.includes(Role.HR) || currentUser.roles.includes(Role.PONTATOR);
    const isAdmin = currentUser.roles.includes(Role.ADMIN) || currentUser.roles.includes(Role.HR);
    const isPontatorOnly = currentUser.roles.includes(Role.PONTATOR) && !isAdmin && !currentUser.roles.includes(Role.MANAGER);

    // Helpers
    const getDaysInMonth = (year: number, month: number) => new Date(year, month + 1, 0).getDate();
    const getFirstDayOfMonth = (year: number, month: number) => {
        const day = new Date(year, month, 1).getDay();
        return day === 0 ? 6 : day - 1; // Adjust for Monday start (0=Mon...6=Sun)
    };

    const formatDuration = (minutes: number) => {
        if (minutes <= 0) return '';
        if (minutes < 60) return `${Math.round(minutes)}m`;
        const h = Math.floor(minutes / 60);
        const m = Math.round(minutes % 60);
        return `${h}h ${m}m`;
    };

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);
    const monthName = currentDate.toLocaleString('ro-RO', { month: 'long', year: 'numeric' });

    const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
    const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

    const getHolidayForDay = (day: number) => {
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        return holidays.find(h => h.date === dateStr);
    };

    const handleDayClick = (day: number) => {
        if (!isManager) return;

        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        setSelectionModal({ isOpen: true, dateStr, day });
    };

    const handleScheduleSelect = (scheduleId: string) => {
        if (selectionModal) {
            onAssignSchedule(selectedUser, selectionModal.dateStr, scheduleId);
            setSelectionModal(null);
        }
    };

    const getScheduleForDay = (day: number) => {
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const plan = schedules.find(s => s.userId === selectedUser && s.date === dateStr);
        if (plan && plan.scheduleId) {
            return workSchedules.find(s => s.id === plan.scheduleId);
        }
        return null;
    };

    const getTimesheetForDay = (day: number) => {
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        return timesheets.find(t => t.userId === selectedUser && t.date === dateStr);
    };

    const getLeaveForDay = (day: number) => {
        const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        return leaves.find(l => l.userId === selectedUser && l.startDate <= dateStr && l.endDate >= dateStr && l.status === LeaveStatus.APPROVED);
    };

    // Logic: Admins see all users. Managers see only their company.
    const teamUsers = isAdmin
        ? users
        : (isPontatorOnly
            ? users.filter(u => u.timekeeperId === currentUser.id || u.id === currentUser.id)
            : (isManager ? users.filter(u => u.companyId === currentUser.companyId) : [currentUser]));

    const targetUserObj = users.find(u => u.id === selectedUser);

    // Render
    const days = [];
    // Empty slots for days before 1st
    for (let i = 0; i < firstDay; i++) {
        days.push(<div key={`empty-${i}`} className="h-32 bg-gray-50/50 border border-gray-100"></div>);
    }
    // Days
    for (let day = 1; day <= daysInMonth; day++) {
        const manualSchedule = getScheduleForDay(day);
        const holiday = getHolidayForDay(day);
        const timesheet = getTimesheetForDay(day);
        const rawLeave = getLeaveForDay(day);

        const dayDate = new Date(year, month, day);
        const dayOfWeek = dayDate.getDay();
        const isWeekend = dayOfWeek === 0 || dayOfWeek === 6; // 0=Sun, 6=Sat
        const isToday = new Date().toDateString() === dayDate.toDateString();

        const leave = (isWeekend || holiday) ? null : rawLeave;
        const defaultSchedule = (!isWeekend && !holiday && targetUserObj?.mainScheduleId)
            ? workSchedules.find(s => s.id === targetUserObj.mainScheduleId) || null
            : null;
        const schedule = manualSchedule || defaultSchedule;
        const isManualSchedule = Boolean(manualSchedule);

        // Calculate total break time & work time
        let totalBreakMinutes = 0;
        let totalWorkHours = 0;

        if (timesheet) {
            timesheet.breaks.forEach(b => {
                if (b.endTime && b.startTime) {
                    const diff = new Date(b.endTime).getTime() - new Date(b.startTime).getTime();
                    totalBreakMinutes += diff / 60000;
                }
            });

            if (timesheet.endTime) {
                const gross = new Date(timesheet.endTime).getTime() - new Date(timesheet.startTime).getTime();
                // Assuming unpaid breaks logic matches app config (simplified here)
                totalWorkHours = (gross / 3600000);
            }
        }

        const breakLabel = formatDuration(totalBreakMinutes);

        days.push(
            <div
                key={day}
                onClick={() => handleDayClick(day)}
                className={`h-32 border p-1.5 relative transition group flex flex-col justify-between ${isManager ? 'hover:bg-emerald-50 dark:hover:bg-emerald-900/20 cursor-pointer' : 'cursor-default'
                    } ${holiday
                        ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-900/40 shadow-inner'
                        : (isToday ? 'bg-emerald-50/30 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800' : 'bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800')
                    }`}
            >
                {/* Header: Day & Holiday Icon */}
                <div className="flex justify-between items-start mb-1">
                    <span className={`text-sm font-bold ${isToday ? 'text-emerald-600 dark:text-emerald-400' : (holiday ? 'text-red-600 dark:text-red-400' : 'text-gray-700 dark:text-gray-300')}`}>{day}</span>
                    {holiday && <PartyPopper size={14} className="text-red-500 animate-pulse" />}
                    {isManager && (
                        <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <Edit size={14} className="text-gray-400 dark:text-gray-500 hover:text-emerald-600 dark:hover:text-emerald-400" />
                        </div>
                    )}
                </div>

                {/* SECTION 1: Events (Holiday / Leave) */}
                <div className="flex flex-col gap-1 mb-1">
                    {holiday && (
                        <div className="text-[9px] text-red-800 font-bold bg-white/80 px-1 py-0.5 rounded border border-red-100 shadow-sm truncate text-center" title={holiday.name}>
                            {holiday.name}
                        </div>
                    )}
                    {leave && (
                        <div className="text-[9px] bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-300 font-bold px-1 py-0.5 rounded border border-purple-200 dark:border-purple-800 flex items-center justify-center gap-1" title={leave.typeName}>
                            <Palmtree size={8} /> {leave.typeName}
                        </div>
                    )}
                </div>

                {/* SECTION 2: Planned Schedule */}
                <div className="flex-1">
                    {schedule ? (
                        <div title={isManualSchedule ? 'Program planificat manual' : 'Program standard (Navigator)'} className={`p-0.5 rounded text-[9px] border flex items-center justify-center gap-1 mb-1 transition-colors ${schedule.crossesMidnight ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-400 border-indigo-100 dark:border-indigo-800' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700'} ${!isManualSchedule ? 'border-dashed opacity-85' : ''}`}>
                            {schedule.crossesMidnight ? <Moon size={8} /> : <Sun size={8} />}
                            <span className="font-mono">{schedule.startTime}-{schedule.endTime}</span>
                        </div>
                    ) : (
                        !holiday && !leave && <div className="text-[9px] text-gray-300 dark:text-gray-600 text-center italic mt-1">-</div>
                    )}
                </div>

                {/* SECTION 3: Actual History (Timesheet) */}
                {timesheet && (
                    <div className="mt-auto pt-1 border-t border-gray-100 dark:border-gray-800 transition-colors">
                        <div className="flex justify-between items-center bg-green-50 dark:bg-green-900/20 px-1 py-0.5 rounded border border-green-100 dark:border-green-800 mb-0.5">
                            <span className="text-[9px] text-green-800 dark:text-green-400 font-mono font-bold">
                                {new Date(timesheet.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                -
                                {timesheet.endTime ? new Date(timesheet.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '...'}
                            </span>
                        </div>
                        {/* ADDED: Explicit Break Duration Display */}
                        {totalBreakMinutes > 0 && (
                            <div className="flex items-center justify-center gap-1 text-[9px] text-orange-600 dark:text-orange-400 font-medium bg-orange-50 dark:bg-orange-900/20 rounded px-1 border border-orange-100 dark:border-orange-900/50 mt-0.5">
                                <Coffee size={8} /> <span>Pauză: {breakLabel}</span>
                            </div>
                        )}
                    </div>
                )}

                {/* --- HOVER DETAILS CARD (Replaces overflowing content) --- */}
                <div className="absolute left-0 bottom-full mb-1 w-[150%] min-w-[180px] bg-white dark:bg-gray-800 rounded-lg shadow-xl dark:shadow-2xl border border-emerald-100 dark:border-emerald-900 p-3 hidden group-hover:block z-50 pointer-events-none animate-in fade-in zoom-in-95 duration-100 transition-colors">
                    <div className="text-xs font-bold text-gray-800 dark:text-gray-100 border-b dark:border-gray-700 pb-1 mb-2 flex justify-between">
                        <span>{day} {monthName}</span>
                        {isToday && <span className="text-emerald-600 dark:text-emerald-400">Azi</span>}
                    </div>

                    <div className="space-y-2 text-xs">
                        {holiday && (
                            <div className="flex items-start gap-2 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30 p-1.5 rounded">
                                <PartyPopper size={12} className="mt-0.5" />
                                <span>{holiday.name}</span>
                            </div>
                        )}

                        {leave && (
                            <div className="flex items-start gap-2 text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-900/30 p-1.5 rounded">
                                <Palmtree size={12} className="mt-0.5" />
                                <div>
                                    <p className="font-bold">{leave.typeName}</p>
                                    <p className="opacity-75 text-[10px]">{leave.reason}</p>
                                </div>
                            </div>
                        )}

                        <div className="bg-gray-50 dark:bg-gray-900/50 p-1.5 rounded border border-gray-100 dark:border-gray-700">
                            <p className="text-gray-500 dark:text-gray-400 uppercase text-[9px] font-bold mb-1">Planificat</p>
                            {schedule ? (
                                <div className="flex items-center gap-2 text-gray-800 dark:text-gray-200">
                                    <Clock size={12} className="text-emerald-500 dark:text-emerald-400" />
                                    <span className="font-mono">{schedule.startTime} - {schedule.endTime}</span>
                                    <span className="text-[9px] text-gray-400 dark:text-gray-500">({schedule.name})</span>
                                </div>
                            ) : (
                                <span className="text-gray-400 dark:text-gray-500 italic">Liber / Standard</span>
                            )}
                        </div>

                        {timesheet && (
                            <div className="bg-green-50 dark:bg-green-900/20 p-1.5 rounded border border-green-100 dark:border-green-900">
                                <p className="text-green-700 dark:text-green-400 uppercase text-[9px] font-bold mb-1">Realizat</p>
                                <div className="flex items-center gap-2 mb-1">
                                    <Check size={12} className="text-green-600 dark:text-green-400" />
                                    <span className="font-mono text-green-900 dark:text-green-200">
                                        {new Date(timesheet.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} -
                                        {timesheet.endTime ? new Date(timesheet.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '...'}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between text-[10px] text-green-700 dark:text-green-400 pt-1 border-t border-green-100 dark:border-green-800">
                                    <span>Brut: {totalWorkHours.toFixed(1)}h</span>
                                    {totalBreakMinutes > 0 && <span className="text-orange-600 dark:text-orange-400 font-bold">Pauză: {breakLabel}</span>}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="bg-white dark:bg-gray-900 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 overflow-hidden relative transition-colors">
            {/* Header */}
            <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex flex-col md:flex-row justify-between items-center gap-4 transition-colors">
                <div className="flex items-center gap-4">
                    <div className="flex bg-gray-100 dark:bg-gray-800 rounded-lg p-1 transition-colors">
                        <button onClick={prevMonth} className="p-1 hover:bg-white dark:hover:bg-gray-700 rounded shadow-sm transition-colors text-gray-600 dark:text-gray-300"><ChevronLeft size={18} /></button>
                        <button onClick={nextMonth} className="p-1 hover:bg-white dark:hover:bg-gray-700 rounded shadow-sm transition-colors text-gray-600 dark:text-gray-300"><ChevronRight size={18} /></button>
                    </div>
                    <h2 className="text-lg font-bold text-gray-800 dark:text-gray-100 capitalize flex items-center gap-2">
                        <CalendarClock size={20} className="text-emerald-600 dark:text-emerald-400" /> {monthName}
                    </h2>
                </div>

                <div className="flex items-center gap-2">
                    {isManager && (
                        <>
                            <span className="text-sm text-gray-500 dark:text-gray-400">Planificare pentru:</span>
                            <select
                                value={selectedUser}
                                onChange={(e) => setSelectedUser(e.target.value)}
                                className="border border-gray-200 dark:border-gray-700 rounded-lg p-2 text-sm focus:ring-2 focus:ring-emerald-500 outline-none bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 transition-colors"
                            >
                                {teamUsers.map(u => (
                                    <option key={u.id} value={u.id}>{u.name}</option>
                                ))}
                            </select>
                        </>
                    )}
                </div>
            </div>

            {/* Legend */}
            <div className="bg-gray-50 dark:bg-gray-800/80 px-4 py-2 text-xs flex gap-4 text-gray-500 dark:text-gray-400 flex-wrap border-b border-gray-200 dark:border-gray-800 transition-colors">
                <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-red-500"></span> Sărbătoare
                </div>
                <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-purple-500"></span> Concediu
                </div>
                <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-green-500"></span> Prezență (Pontaj)
                </div>
                <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-gray-400"></span> Program Planificat
                </div>
            </div>

            {/* Calendar Grid Header */}
            <div className="grid grid-cols-7 text-center border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/80 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider transition-colors">
                <div className="py-2">Luni</div>
                <div className="py-2">Marți</div>
                <div className="py-2">Miercuri</div>
                <div className="py-2">Joi</div>
                <div className="py-2">Vineri</div>
                <div className="py-2 text-red-400 dark:text-red-500">Sâmbătă</div>
                <div className="py-2 text-red-400 dark:text-red-500">Duminică</div>
            </div>
            <div className="grid grid-cols-7 bg-white dark:bg-gray-900 transition-colors">
                {days}
            </div>

            {/* Schedule Selection Modal */}
            {selectionModal && targetUserObj && (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 transition-colors">
                    <div className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in duration-200 border dark:border-gray-800">
                        <div className="bg-emerald-600 dark:bg-emerald-700 p-4 text-white flex justify-between items-center transition-colors">
                            <div>
                                <h3 className="font-bold text-lg">Modificare Program</h3>
                                <p className="text-xs text-emerald-100 dark:text-emerald-200 opacity-90">
                                    {targetUserObj.name} - {formatDateRO(selectionModal.dateStr)}
                                </p>
                            </div>
                            <button onClick={() => setSelectionModal(null)} className="p-1 hover:bg-white/20 rounded transition-colors"><X size={20} /></button>
                        </div>

                        <div className="p-4 space-y-2">
                            {(() => {
                                const isLocked = isDateInLockedPeriod(selectionModal.dateStr, lockedDate);
                                const holiday = getHolidayForDay(selectionModal.day);

                                if (isLocked) {
                                    return (
                                        <div className="bg-red-50 dark:bg-red-900/20 p-4 rounded-lg border border-red-200 dark:border-red-900/40 text-red-800 dark:text-red-300 text-sm mb-3 flex items-center gap-3 transition-colors">
                                            <Lock size={24} className="shrink-0" />
                                            <div>
                                                <p className="font-bold">Perioadă Închisă (Contabilitate)</p>
                                                <p className="text-xs mt-1">Nu se mai pot efectua modificări de program pentru această dată.</p>
                                            </div>
                                        </div>
                                    );
                                }

                                const allAllowedSchedules = [
                                    targetUserObj.mainScheduleId,
                                    ...(targetUserObj.alternativeScheduleIds || [])
                                ];

                                const isEssentialStaff = allAllowedSchedules.some(id =>
                                    workSchedules.find(s => s.id === id)?.crossesMidnight
                                );

                                if (holiday) {
                                    return (
                                        <div className={`p-3 rounded-lg border text-xs mb-3 flex items-start gap-2 transition-colors ${isEssentialStaff ? 'bg-indigo-50 dark:bg-indigo-900/30 border-indigo-100 dark:border-indigo-800 text-indigo-800 dark:text-indigo-300' : 'bg-red-50 dark:bg-red-900/30 border-red-100 dark:border-red-900/40 text-red-800 dark:text-red-300'}`}>
                                            {isEssentialStaff ? <ShieldCheck size={16} className="shrink-0 mt-0.5" /> : <PartyPopper size={16} className="shrink-0 mt-0.5" />}
                                            <div>
                                                <p className="font-bold">Sărbătoare Legală: {holiday.name}</p>
                                                <p className="opacity-80 mt-1">
                                                    {isEssentialStaff
                                                        ? "Personal Operativ (Pază/Ture): Se permite alocarea oricărui tip de program (Zi/Noapte)."
                                                        : "Personal Standard: Nu se lucrează în zilele de sărbătoare."}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                }
                                return null;
                            })()}

                            {/* Hide selection if locked */}
                            {!isDateInLockedPeriod(selectionModal.dateStr, lockedDate) && (
                                <>
                                    <p className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-2">Selectați Orarul:</p>

                                    {workSchedules.map(schedule => {
                                        const holiday = getHolidayForDay(selectionModal.day);

                                        const allAllowedSchedules = [
                                            targetUserObj.mainScheduleId,
                                            ...(targetUserObj.alternativeScheduleIds || [])
                                        ];

                                        const hasConfiguredSchedules = Boolean(targetUserObj.mainScheduleId || (targetUserObj.alternativeScheduleIds && targetUserObj.alternativeScheduleIds.length > 0));
                                        const isAllowedUser = !hasConfiguredSchedules || allAllowedSchedules.includes(schedule.id);

                                        // Check if user has ANY night shift capability
                                        const isEssentialStaff = allAllowedSchedules.some(id =>
                                            workSchedules.find(s => s.id === id)?.crossesMidnight
                                        );

                                        let isAllowedDay = true;
                                        if (holiday && !isEssentialStaff) {
                                            isAllowedDay = false; // Standard staff blocked on holidays
                                        }

                                        const isDisabled = !isAllowedUser || !isAllowedDay;

                                        const currentPlan = schedules.find(s => s.userId === selectedUser && s.date === selectionModal.dateStr);
                                        const isActive = currentPlan?.scheduleId === schedule.id;

                                        return (
                                            <button
                                                key={schedule.id}
                                                onClick={() => !isDisabled && handleScheduleSelect(schedule.id)}
                                                disabled={isDisabled}
                                                className={`w-full flex items-center justify-between p-3 rounded-lg border transition-all ${isDisabled
                                                        ? 'bg-gray-50 dark:bg-gray-800/50 border-gray-100 dark:border-gray-800 text-gray-300 dark:text-gray-600 cursor-not-allowed grayscale opacity-60'
                                                        : (isActive ? 'bg-emerald-50 dark:bg-emerald-900/40 border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-200' : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 hover:border-emerald-300 dark:hover:border-emerald-800 hover:bg-gray-50 dark:hover:bg-gray-700')
                                                    }`}
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className={`p-2 rounded-full transition-colors ${schedule.crossesMidnight ? 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400' : 'bg-orange-100 dark:bg-orange-900/40 text-orange-600 dark:text-orange-400'}`}>
                                                        {schedule.crossesMidnight ? <Moon size={16} /> : <Sun size={16} />}
                                                    </div>
                                                    <div className="text-left">
                                                        <p className="font-bold text-sm">{schedule.name}</p>
                                                        <p className="text-xs opacity-70 font-mono">{schedule.startTime} - {schedule.endTime}</p>
                                                    </div>
                                                </div>
                                                {isActive && <Check size={18} className="text-emerald-600 dark:text-emerald-400" />}
                                                {isDisabled && <span className="text-[10px] italic">Indisponibil</span>}
                                            </button>
                                        );
                                    })}

                                    <div className="border-t border-gray-100 dark:border-gray-800 my-2 pt-2 transition-colors">
                                        <button
                                            onClick={() => handleScheduleSelect("")}
                                            className="w-full flex items-center justify-center gap-2 p-3 text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg text-sm font-bold transition-colors"
                                        >
                                            <Trash2 size={16} /> Șterge Program (Zi Liberă / Standard)
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ScheduleCalendar;

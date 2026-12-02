
import React, { useMemo } from 'react';
import { Timesheet, ShiftStatus, BreakStatus, Office, User, BreakConfig, Company, CorrectionRequest } from '../types';
import { MapPin, CheckSquare, Edit2, AlertCircle, CloudOff, Info, User as UserIcon, Bot, Clock, UserCog, FileQuestion, Hourglass, Smartphone, Monitor } from 'lucide-react';
import SmartTable, { Column } from './SmartTable';
import { formatDateRO } from '../utils/date';

interface TimesheetListProps {
    timesheets: Timesheet[];
    offices?: Office[];
    users?: User[]; // Needed for resolving names
    companies?: Company[]; // Needed for resolving company names
    breakConfigs?: BreakConfig[]; // Needed to calculate net time (unpaid breaks)
    correctionRequests?: CorrectionRequest[]; // NEW: To check for pending corrections
    isManagerView?: boolean;
    onApproveBreak?: (timesheetId: string, breakId: string, status: BreakStatus) => void;
    onEditTimesheet?: (timesheet: Timesheet) => void;
}

const TimesheetList: React.FC<TimesheetListProps> = ({ timesheets, offices = [], users = [], companies = [], breakConfigs = [], correctionRequests = [], isManagerView, onApproveBreak, onEditTimesheet }) => {

    // --- MERGE LOGIC: Combine Real Timesheets with "Virtual" Timesheets from Pending Correction Requests (Missing Punches) ---
    const combinedData = useMemo(() => {
        // 1. Start with actual timesheets
        const combined = [...timesheets];

        // 2. Look for pending correction requests that refer to dates NOT in the timesheet list
        correctionRequests.forEach(req => {
            if (req.status !== 'PENDING') return;

            // Check if a timesheet already exists for this request
            // Match by ID (if editing existing) OR by User+Date (if creating missing)
            const exists = combined.find(t =>
                t.id === req.timesheetId ||
                (t.userId === req.userId && t.date === req.requestedDate)
            );

            if (!exists && req.requestedDate) {
                // Create a "Virtual" Timesheet for display purposes
                const virtualTs: Timesheet & { isVirtual?: boolean } = {
                    id: req.id, // Use request ID temporarily
                    userId: req.userId,
                    date: req.requestedDate,
                    startTime: req.requestedStartTime,
                    endTime: req.requestedEndTime,
                    status: ShiftStatus.COMPLETED, // Placeholder status
                    breaks: [],
                    // Custom flag to identify this as a request, not a real record
                    isVirtual: true
                };
                combined.push(virtualTs);
            }
        });

        // 3. Sort by Date Descending
        return combined.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }, [timesheets, correctionRequests]);

    const calculateBalance = (ts: Timesheet, user?: User) => {
        if (!ts.endTime || !user) return null;

        const start = new Date(ts.startTime).getTime();
        const end = new Date(ts.endTime).getTime();
        const totalDuration = end - start;

        // Calculate Unpaid Breaks
        const unpaidBreakDuration = ts.breaks.reduce((acc, b) => {
            const config = breakConfigs.find(bc => bc.id === b.typeId);
            // Assuming breaks without end time are ignored for calculation or handled elsewhere
            if ((!config?.isPaid || b.status === BreakStatus.REJECTED) && b.endTime) {
                const bStart = new Date(b.startTime).getTime();
                const bEnd = new Date(b.endTime).getTime();
                return acc + (bEnd - bStart);
            }
            return acc;
        }, 0);

        const netWorkMs = totalDuration - unpaidBreakDuration;
        const contractMs = (user.contractHours || 8) * 60 * 60 * 1000;

        const balanceMs = netWorkMs - contractMs;

        const absMs = Math.abs(balanceMs);
        const h = Math.floor(absMs / 3600000);
        const m = Math.floor((absMs % 3600000) / 60000);

        const sign = balanceMs >= 0 ? '+' : '-';
        const color = balanceMs >= 0 ? 'text-green-600 bg-green-50 border-green-200 dark:text-green-400 dark:bg-green-900/30 dark:border-green-800' : 'text-red-600 bg-red-50 border-red-200 dark:text-red-400 dark:bg-red-900/30 dark:border-red-800';
        const label = `${sign}${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;

        // If deviation is less than 5 mins, treat as neutral
        if (absMs < 5 * 60000) {
            return <span className="text-xs font-mono text-gray-400 dark:text-gray-600 font-medium">Std.</span>;
        }

        return (
            <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${color}`}>
                {label}
            </span>
        );
    };

    const columns: Column<Timesheet>[] = [
        // 1. Employee Column (Manager Only)
        ...(isManagerView ? [{
            header: 'Angajat',
            accessor: (ts: Timesheet) => {
                const user = users.find(u => u.id === ts.userId);
                return user ? user.name : 'Unknown';
            },
            sortable: true,
            filterable: true,
            render: (ts: Timesheet) => {
                const user = users.find(u => u.id === ts.userId);
                const company = companies.find(c => c.id === user?.companyId);
                return (
                    <div className="flex items-center gap-2">
                        {user?.avatarUrl && <img src={user.avatarUrl} className="w-8 h-8 rounded-full border border-gray-200 dark:border-gray-700" />}
                        <div>
                            <div className="font-bold text-gray-800 dark:text-gray-200 leading-tight">{user?.name || 'Unknown User'}</div>
                            {company && <div className="text-[10px] text-gray-500 dark:text-gray-400">{company.name}</div>}
                        </div>
                    </div>
                )
            }
        } as Column<Timesheet>] : []),

        // 2. Date Column
        {
            header: 'Data',
            accessor: 'date',
            sortable: true,
            filterable: true,
            width: 'w-24',
            render: (ts: Timesheet) => <span className="font-mono text-xs">{formatDateRO(ts.date)}</span>
        },

        // 3. Interval Column
        {
            header: 'Interval Orar',
            accessor: 'startTime', // dummy accessor for sorting
            sortable: true,
            render: (ts: Timesheet) => {
                const start = new Date(ts.startTime).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });
                const end = ts.endTime ? new Date(ts.endTime).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' }) : '...';

                // Duration Calc
                let durationStr = '';
                if (ts.endTime) {
                    const diff = new Date(ts.endTime).getTime() - new Date(ts.startTime).getTime();
                    const h = Math.floor(diff / 3600000);
                    const m = Math.floor((diff % 3600000) / 60000);
                    durationStr = `${h}h ${m}m`;
                }

                return (
                    <div>
                        <div className="font-mono text-gray-700 dark:text-gray-300 font-medium">{start} - {end}</div>
                        {durationStr && <div className="text-[10px] text-gray-400 dark:text-gray-500">{durationStr} Brut</div>}
                        {(ts.startDevice || ts.endDevice) && (
                            <div className="flex items-center gap-1 mt-0.5 text-[10px] text-gray-500 dark:text-gray-400">
                                {(ts.startDevice || ts.endDevice) === 'MOBILE' ? <Smartphone size={10} className="text-emerald-600 dark:text-emerald-400 shrink-0" /> : <Monitor size={10} className="text-blue-600 dark:text-blue-400 shrink-0" />}
                                <span>
                                    {ts.startDevice && ts.endDevice && ts.endDevice !== ts.startDevice
                                        ? `Intrare: ${ts.startDevice === 'MOBILE' ? 'Mobil' : 'Calculator'} / Ieșire: ${ts.endDevice === 'MOBILE' ? 'Mobil' : 'Calculator'}`
                                        : ((ts.startDevice || ts.endDevice) === 'MOBILE' ? 'Mobil' : 'Calculator')}
                                </span>
                            </div>
                        )}
                    </div>
                );
            }
        },

        // 4. Breaks Column (NEW)
        {
            header: 'Pauze',
            accessor: 'id', // dummy
            render: (ts: Timesheet) => {
                if (!ts.breaks || ts.breaks.length === 0) return <span className="text-gray-400 dark:text-gray-600">-</span>;
                return (
                    <div className="flex flex-col gap-1">
                        {ts.breaks.map((b, i) => {
                            const bStart = new Date(b.startTime).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });
                            const bEnd = b.endTime ? new Date(b.endTime).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' }) : '...';
                            const config = breakConfigs.find(bc => bc.id === b.typeId);
                            const name = config ? config.name : 'Pauză';
                            const isPending = b.status === BreakStatus.PENDING;
                            return (
                                <div key={b.id || i} className="text-xs flex items-center gap-1 bg-gray-50 dark:bg-gray-800 px-1.5 py-0.5 rounded border border-gray-100 dark:border-gray-700">
                                    <span className="font-medium text-gray-700 dark:text-gray-300">{name}:</span>
                                    <span className="font-mono text-gray-500 dark:text-gray-400">{bStart}-{bEnd}</span>
                                    {isPending && <span className="text-[9px] text-orange-500 ml-1">(În curs)</span>}
                                </div>
                            );
                        })}
                    </div>
                );
            }
        },

        // 5. Balance Column (NEW)
        {
            header: 'Bilanț',
            accessor: 'id', // dummy
            render: (ts: any) => {
                if (ts.isVirtual) return <span className="text-xs text-gray-400 dark:text-gray-600">-</span>;
                if (ts.status === ShiftStatus.WORKING || ts.status === ShiftStatus.ON_BREAK) return <span className="text-xs text-emerald-500 dark:text-emerald-400 italic">În lucru...</span>;
                const user = users.find(u => u.id === ts.userId);
                return calculateBalance(ts, user);
            }
        },

        // 5. Location Column
        {
            header: 'Locație',
            accessor: (ts: Timesheet) => {
                if (ts.matchedOfficeId) return offices.find(o => o.id === ts.matchedOfficeId)?.name || 'Sediu';
                return 'Extern';
            },
            filterable: true,
            render: (ts: any) => {
                if (ts.isVirtual) return <span className="text-xs text-orange-400 italic">Corecție</span>;

                const matchedOffice = ts.matchedOfficeId ? offices.find(o => o.id === ts.matchedOfficeId) : null;
                const dist = ts.distanceToOffice !== undefined ? (ts.distanceToOffice > 1000 ? `${(ts.distanceToOffice / 1000).toFixed(1)}km` : `${ts.distanceToOffice}m`) : null;

                if (!matchedOffice && !dist) return <span className="text-gray-400">-</span>;

                return (
                    <div className="flex flex-col items-start">
                        {matchedOffice ? (
                            <span className="bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 border border-emerald-100 dark:border-emerald-800">
                                <MapPin size={10} /> {matchedOffice.name}
                            </span>
                        ) : (
                            <span className="text-gray-500 dark:text-gray-400 text-xs">Locație Externă</span>
                        )}
                        {dist && <span className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5 ml-1">la {dist} de sediu</span>}
                    </div>
                );
            }
        },

        // 6. Status Column
        {
            header: 'Status',
            accessor: 'status',
            sortable: true,
            filterable: true,
            render: (ts: any) => {
                // Virtual Timesheet Handling (Missing Punch Request)
                if (ts.isVirtual) {
                    return (
                        <div className="flex flex-col gap-1">
                            <div className="bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 text-orange-800 dark:text-orange-300 px-2 py-1 rounded w-fit">
                                <div className="flex items-center gap-1 font-bold text-[10px] uppercase">
                                    <Hourglass size={12} /> Solicitare Corecție
                                </div>
                                <div className="text-[9px] text-orange-600 dark:text-orange-400 font-medium ml-4">
                                    Așteaptă Aprobare
                                </div>
                            </div>
                        </div>
                    );
                }

                const isSyncing = ts.syncStatus === 'PENDING_SYNC';
                const isManagerModified = ts.logs?.some((l: any) => l.changedByUserId !== ts.userId && l.changedByUserId !== 'system');

                // Check for pending correction request on EXISTING timesheet
                const pendingCorrection = correctionRequests.find(c =>
                    c.userId === ts.userId &&
                    c.status === 'PENDING' &&
                    (c.timesheetId === ts.id || c.requestedDate === ts.date)
                );

                return (
                    <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                            {ts.status === ShiftStatus.WORKING && <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>}
                            <span className={`text-xs font-bold ${ts.status === ShiftStatus.WORKING ? 'text-green-600 dark:text-green-400' : 'text-gray-600 dark:text-gray-400'}`}>
                                {ts.status === ShiftStatus.WORKING ? 'ACTIV' : ts.status === ShiftStatus.ON_BREAK ? 'PAUZĂ' : 'FINALIZAT'}
                            </span>
                        </div>

                        {/* Flags */}
                        {pendingCorrection && (
                            <div className="bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 text-orange-800 dark:text-orange-300 px-2 py-1 rounded w-fit mt-1">
                                <div className="flex items-center gap-1 font-bold text-[10px] uppercase">
                                    <FileQuestion size={12} /> Corecție Cerută
                                </div>
                                <div className="text-[9px] text-orange-600 dark:text-orange-400 font-medium ml-4">
                                    Așteaptă Aprobare
                                </div>
                            </div>
                        )}
                        {isSyncing && <span className="text-[9px] bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 px-1 rounded flex items-center gap-1 w-fit border border-yellow-200 dark:border-yellow-800"><CloudOff size={8} /> Nesincronizat</span>}
                        {ts.isSystemAutoCheckout && (
                            <span className="text-[9px] bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 px-1 rounded flex items-center gap-1 w-fit border border-red-200 dark:border-red-800" title="Check-out realizat automat de sistem">
                                <AlertCircle size={8} /> AUTO-CHECKOUT
                            </span>
                        )}
                        {ts.isHoliday && <span className="text-[9px] bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400 px-1 rounded w-fit border border-purple-200 dark:border-purple-800">Sărbătoare</span>}
                        {isManagerModified && (
                            <span className="text-[9px] bg-emerald-100 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-300 px-1 rounded flex items-center gap-1 w-fit border border-emerald-200 dark:border-emerald-800" title="Modificat de un superior">
                                <UserCog size={10} /> MODIFICAT
                            </span>
                        )}
                    </div>
                )
            }
        },

        // 7. Actions (Breaks, Edit)
        {
            header: 'Acțiuni',
            accessor: 'id',
            width: 'w-32',
            render: (ts: any) => {
                const pendingBreaks = ts.breaks.filter((b: any) => b.status === BreakStatus.PENDING).length;

                return (
                    <div className="flex items-center justify-end gap-2">
                        {pendingBreaks > 0 && isManagerView && onApproveBreak && (
                            <button
                                className="bg-orange-100 hover:bg-orange-200 text-orange-700 px-2 py-1 rounded text-xs flex items-center gap-1 font-bold transition"
                                title="Confirmă Pauze"
                                onClick={() => {
                                    // Auto approve first pending break for demo simplicity, or open modal in real app
                                    const firstPending = ts.breaks.find((b: any) => b.status === BreakStatus.PENDING);
                                    if (firstPending) onApproveBreak(ts.id, firstPending.id, BreakStatus.APPROVED);
                                }}
                            >
                                <CheckSquare size={12} /> {pendingBreaks} Pauze
                            </button>
                        )}

                        {onEditTimesheet && !ts.isVirtual && (
                            <button
                                onClick={() => onEditTimesheet(ts)}
                                className="p-1.5 text-gray-400 dark:text-gray-500 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 rounded transition"
                                title={isManagerView ? "Editează" : "Solicită Corecție"}
                            >
                                <Edit2 size={16} />
                            </button>
                        )}
                        {ts.isVirtual && (
                            <span className="text-xs text-gray-400 italic">În așteptare...</span>
                        )}
                    </div>
                )
            }
        }
    ];

    return (
        <div className="space-y-4">
            <h3 className="text-lg font-bold text-gray-800 dark:text-gray-200 flex items-center gap-2">
                <UserIcon size={20} className="text-emerald-600 dark:text-emerald-400" />
                Istoric Pontaje {isManagerView ? '(Toată Echipa)' : '(Personal)'}
            </h3>

            <SmartTable
                data={combinedData}
                columns={columns}
                pageSize={isManagerView ? 15 : 10}
                className="shadow-md"
            />
        </div>
    );
};

export default TimesheetList;

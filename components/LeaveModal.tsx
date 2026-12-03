
import React, { useState, useEffect } from 'react';
import { LeaveRequest, LeaveConfig, Holiday } from '../types';
import { X, CheckSquare, Lock } from 'lucide-react';
import { checkComplianceAI } from '../services/geminiService';
import { isDateInLockedPeriod } from '../constants';
import { countWorkingDays } from '../utils/date';

import { SQLService } from '../services/sqlService';

interface CoBalanceInfo {
  year: number;
  source: 'NAVIGATOR' | 'LOCAL';
  totalAnual: number;
  ramasAnTrecut: number;
  efectuatNavigator: number;
  rezervatPontaj: number;
  rezervatCor?: number;
  disponibilCor?: number;
  disponibil: number;
  lockedDate: string | null;
}

interface LeaveModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string;
  leaveConfigs: LeaveConfig[];
  holidays?: Holiday[];
  lockedDate: string; // Dynamic locked date
  onSubmit: (req: Omit<LeaveRequest, 'id' | 'status' | 'userId'>) => void;
}

const LeaveModal: React.FC<LeaveModalProps> = ({ isOpen, onClose, userId, leaveConfigs, holidays = [], lockedDate, onSubmit }) => {
  const [typeId, setTypeId] = useState<string>(leaveConfigs[0]?.id || '');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const selectedCfg = leaveConfigs.find(lc => lc.id === typeId) || leaveConfigs[0];
  const isHourlyInvoire = Boolean(selectedCfg && (/[iî]nvoire|bilet de voie/i.test(selectedCfg.name) || selectedCfg.code === 'INV'));
  const isCorLeave = Boolean(selectedCfg && String(selectedCfg.code || '').toUpperCase() === 'COR');
  const isCoLeave = Boolean(selectedCfg && (isCorLeave || String(selectedCfg.code || '').toUpperCase() === 'CO' || /odihn/i.test(selectedCfg.name || '')));
  const targetYear = startDate ? (Number(startDate.slice(0, 4)) || new Date().getFullYear()) : new Date().getFullYear();
  const [reason, setReason] = useState('');
  const [coBalance, setCoBalance] = useState<CoBalanceInfo | null>(null);
  const [isLoadingCo, setIsLoadingCo] = useState(false);

  useEffect(() => {
    if (!isOpen || !userId || !isCoLeave) {
      setCoBalance(null);
      return;
    }
    let cancelled = false;
    setIsLoadingCo(true);
    SQLService.getCoBalance(userId, targetYear)
      .then(data => { if (!cancelled) setCoBalance(data); })
      .catch(() => { if (!cancelled) setCoBalance(null); })
      .finally(() => { if (!cancelled) setIsLoadingCo(false); });
    return () => { cancelled = true; };
  }, [isOpen, userId, isCoLeave, targetYear]);

  const requestedWorkingDays = (!isHourlyInvoire && startDate && endDate) ? countWorkingDays(startDate, endDate, holidays) : 0;
  const activeAvailableDays = coBalance ? (isCorLeave ? (coBalance.disponibilCor ?? 0) : coBalance.disponibil) : 0;
  const isOverCoLimit = Boolean(isCoLeave && coBalance && requestedWorkingDays > activeAvailableDays);
  const [validationMsg, setValidationMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTypeId(prev => (prev && leaveConfigs.some(lc => lc.id === prev)) ? prev : (leaveConfigs[0]?.id || ''));
      setValidationMsg(null);
    }
  }, [isOpen, leaveConfigs]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (isDateInLockedPeriod(startDate, lockedDate)) {
      setValidationMsg("Data de început se află într-o lună închisă. Nu se pot adăuga concedii retroactiv.");
      return;
    }

    const selectedConfig = leaveConfigs.find(lc => lc.id === typeId) || leaveConfigs[0];
    if (!selectedConfig) {
      setValidationMsg("Nu există tipuri de concediu configurate.");
      return;
    }
    if (!isHourlyInvoire && endDate < startDate) {
      setValidationMsg("Data de sfârșit nu poate fi anterioară datei de început.");
      return;
    }
    if (isHourlyInvoire && endTime <= startTime) {
      setValidationMsg("Ora de sfârșit a învoirii trebuie să fie după ora de început.");
      return;
    }
    if (countWorkingDays(startDate, isHourlyInvoire ? startDate : endDate, holidays) <= 0) {
      setValidationMsg("Intervalul selectat conține 0 zile lucrătoare (doar weekend sau sărbători legale).");
      return;
    }
    if (isOverCoLimit && coBalance) {
      setValidationMsg(
        isCorLeave
          ? `Disponibil COR (zile restante) insuficient pentru anul ${targetYear}: aveți ${activeAvailableDays} zile COR disponibile și solicitați ${requestedWorkingDays} zile.`
          : `Disponibil CO insuficient pentru anul ${targetYear}: aveți ${activeAvailableDays} zile disponibile și solicitați ${requestedWorkingDays} zile.`
      );
      return;
    }
    if (!selectedConfig) return;

    const finalEndDate = isHourlyInvoire ? startDate : endDate;
    const invoireDiffHrs = isHourlyInvoire ? Math.max(0, ((parseInt(endTime.slice(0,2))*60 + parseInt(endTime.slice(3,5))) - (parseInt(startTime.slice(0,2))*60 + parseInt(startTime.slice(3,5)))) / 60) : 0;
    const finalReason = isHourlyInvoire && !reason.includes('[Interval Orar:') ? `[Interval Orar: ${startTime} - ${endTime} (${invoireDiffHrs.toFixed(1)}h)] ${reason}`.trim() : reason;
    onSubmit({ typeId: selectedConfig.id, typeName: selectedConfig.name, startDate, endDate: finalEndDate, reason: finalReason });
    if (false) onSubmit({
      typeId: selectedConfig.id,
      typeName: selectedConfig.name,
      startDate,
      endDate,
      reason
    });
    onClose();
  };

  const handleValidate = async () => {
    const result = await checkComplianceAI(reason);
    setValidationMsg(result.feedback);
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-gray-900 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden border border-gray-100 dark:border-gray-800 transition-all duration-300">
        <div className="bg-emerald-600 dark:bg-emerald-700 p-4 flex justify-between items-center text-white">
          <h3 className="font-bold text-lg">Cerere Concediu Nouă</h3>
          <button onClick={onClose} className="hover:bg-emerald-700 p-1 rounded"><X size={20} /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Tip Concediu</label>
            <select
              value={typeId}
              onChange={(e) => setTypeId(e.target.value)}
              className="w-full p-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
            >
              {leaveConfigs.map((cfg) => (
                <option key={cfg.id} value={cfg.id}>{cfg.name} ({cfg.code})</option>
              ))}
            </select>
            {isCoLeave && (
              <div className={`mt-2 p-2.5 rounded-lg border text-xs ${isOverCoLimit ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300' : 'bg-slate-50 dark:bg-gray-800/70 border-slate-200 dark:border-gray-700 text-slate-700 dark:text-slate-300'}`}>
                {isLoadingCo ? (
                  <span>Se verifică disponibilul CO pentru {targetYear} în Navigator...</span>
                ) : coBalance ? (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between font-bold">
                      <span>{isCorLeave ? `Disponibil COR ${coBalance.year}` : `Disponibil CO ${coBalance.year}`} ({coBalance.source === 'NAVIGATOR' ? 'Navigator' : 'Local'}):</span>
                      <span className={activeAvailableDays <= 0 || isOverCoLimit ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}>
                        {activeAvailableDays} zile
                      </span>
                    </div>
                    <div className="text-[11px] opacity-80">
                      Cuvenite an: {coBalance.totalAnual}
                      {` • COR (restant): ${coBalance.disponibilCor ?? coBalance.ramasAnTrecut}`}
                      {` • Efectuate: ${coBalance.efectuatNavigator}`}
                      {coBalance.rezervatPontaj > 0 ? ` • Rezervate: ${coBalance.rezervatPontaj}` : ''}
                    </div>
                    {isOverCoLimit && (
                      <div className="font-bold text-red-600 dark:text-red-400 pt-0.5">
                        Solicitați {requestedWorkingDays} zile, dar aveți doar {activeAvailableDays} zile {isCorLeave ? 'COR ' : ''}disponibile în {coBalance.year}.
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="opacity-75">Disponibil CO {targetYear}: indisponibil momentan</span>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{isHourlyInvoire ? 'Data Învoirii' : 'De la'}</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (isHourlyInvoire) setEndDate(e.target.value);
                  if (isDateInLockedPeriod(e.target.value, lockedDate)) {
                    setValidationMsg("Data este într-o perioadă închisă!");
                  } else {
                    setValidationMsg(null);
                  }
                }}
                className={`w-full p-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 focus:ring-2 focus:ring-emerald-500 outline-none transition-all ${isDateInLockedPeriod(startDate, lockedDate) ? 'border-red-500 bg-red-50 dark:bg-red-900/20 text-red-900 dark:text-red-400' : ''}`}
              />
            </div>
            <div>
            {isHourlyInvoire ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">De la ora</label>
                  <input type="time" required value={startTime} onChange={e => setStartTime(e.target.value)} className="w-full p-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 focus:ring-2 focus:ring-emerald-500 outline-none" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Până la ora</label>
                  <input type="time" required value={endTime} onChange={e => setEndTime(e.target.value)} className="w-full p-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 focus:ring-2 focus:ring-emerald-500 outline-none" />
                </div>
              </div>
            ) : (
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Până la</label>
              <input
                type="date"
                required
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full p-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 focus:ring-2 focus:ring-emerald-500 outline-none transition-all"
              />
            </div>
            )}
            <input className="hidden"
              />
            </div>
          </div>

          {startDate && (isHourlyInvoire || endDate) && (
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 px-3 py-2 rounded-lg border border-emerald-100 dark:border-emerald-800">
              {isHourlyInvoire ? (
                <>Durată învoire: <span className="font-bold">{startTime} – {endTime} ({Math.max(0, ((parseInt(endTime.slice(0,2))*60 + parseInt(endTime.slice(3,5))) - (parseInt(startTime.slice(0,2))*60 + parseInt(startTime.slice(3,5)))) / 60).toFixed(1)} ore)</span> • Orele lucrate în ziua respectivă rămân în pontaj</>
              ) : (
                <>Durată calculată: <span className="font-bold">{countWorkingDays(startDate, endDate, holidays)} zile lucrătoare</span> (fără weekend și sărbători legale)</>
              )}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Motiv / Comentarii</label>
            <div className="relative">
              <textarea
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full p-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 focus:ring-2 focus:ring-emerald-500 outline-none resize-none transition-all"
                placeholder="Ex: Plecare în vacanță cu familia..."
              ></textarea>
              <button
                type="button"
                onClick={handleValidate}
                className="absolute bottom-2 right-2 text-gray-400 dark:text-gray-600 hover:text-emerald-600 dark:hover:text-emerald-400 p-1 rounded transition-colors"
                title="Verifică validitate"
              >
                <CheckSquare size={16} />
              </button>
            </div>
            {validationMsg && (
              <p className={`text-xs mt-1 p-2 rounded flex items-center gap-1 ${validationMsg.includes('închisă') || validationMsg.includes('invalid') ? 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 font-bold' : 'bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 italic'}`}>
                {validationMsg.includes('închisă') && <Lock size={12} />}
                Info: {validationMsg}
              </p>
            )}
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={isDateInLockedPeriod(startDate, lockedDate) || isOverCoLimit}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-3 rounded-xl transition-all shadow-lg shadow-emerald-200 dark:shadow-emerald-900/20 disabled:opacity-50 disabled:grayscale"
            >
              Trimite Cererea
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default LeaveModal;
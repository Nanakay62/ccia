import React from 'react';
import { useAuth } from '../context/AuthContext.js';
import { Check, Shield, X } from 'lucide-react';
import { useModalEscape } from '../utils/useModalEscape.js';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const RoleSwitcherModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const { currentUser, availableUsers, switchUser } = useAuth();

  useModalEscape(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-switcher-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden my-auto">
        <div className="px-5 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800 shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
            <Shield className="w-5 h-5 text-blue-600 shrink-0" />
            <span id="role-switcher-title">Switch Role / User (Testing)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close role switcher"
            className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1 rounded"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 overflow-y-auto flex-1 min-h-0 space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Select a role to verify permission gates, giving privacy, and workflow approvals:
          </p>

          <div className="space-y-2">
            {Object.entries(availableUsers).map(([key, u]) => {
              const isSelected = currentUser.id === u.id;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    switchUser(key);
                    onClose();
                  }}
                  className={`w-full text-left p-3 rounded-lg border transition flex items-center justify-between ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-100 font-medium'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div>
                    <div className="text-sm font-medium flex flex-wrap items-center gap-2">
                      <span>{u.fullName}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {u.role}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Prefix: {u.devicePrefix} • Device: {u.deviceId}
                    </div>
                  </div>
                  {isSelected && <Check className="w-5 h-5 text-blue-600 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 shrink-0 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded font-medium text-xs"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

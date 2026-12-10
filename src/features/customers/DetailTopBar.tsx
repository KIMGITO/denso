// The customer page's sticky bar: back (phones) or close (wide screens), the name, what they owe
// and their wallet, and a ⋯ menu with Edit, statement and the danger actions.
import React, { useState } from 'react';
import { ArrowLeft, Download, Mail, MoreHorizontal, Pencil, Trash2, UserX, X } from 'lucide-react';
import { FormSheet } from '../../components/shared/FormSheet';
import { customerName } from '../../utils/stringUtils';
import type { Customer } from '../../types';
import type { BalanceSummary } from './customerSummary';

export interface TopBarActions {
  onEdit: () => void;
  onStatement?: () => void;
  onDelete?: () => void;
  onErase?: () => void;
  /** Data Protection Act request: everything held about them, as one workbook. */
  onExport?: () => void;
}

interface Props extends TopBarActions {
  customer: Customer;
  balance: BalanceSummary;
  onClose: () => void;
}

interface MenuItem {
  label: string;
  icon: React.ReactNode;
  onClick?: () => void;
  danger?: boolean;
}

export function DetailTopBar({ customer, balance, onClose, onEdit, onStatement, onDelete, onErase, onExport }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const items: MenuItem[] = [
    { label: 'Edit details', icon: <Pencil size={18} />, onClick: onEdit },
    { label: 'Email statement', icon: <Mail size={18} />, onClick: onStatement },
    { label: 'Export their data', icon: <Download size={18} />, onClick: onExport },
    { label: 'Delete customer', icon: <Trash2 size={18} />, onClick: onDelete, danger: true },
    { label: 'Erase personal details', icon: <UserX size={18} />, onClick: onErase, danger: true },
  ].filter((i) => !!i.onClick);

  return (
    <div className="sticky top-[env(safe-area-inset-top,0px)] z-20 bg-app-bg/95 backdrop-blur border-b border-app-border/60">
      <div className="max-w-6xl mx-auto min-h-14 px-2 lg:px-4 flex items-center gap-1">
        <button type="button" onClick={onClose} aria-label="Back to customers" className="lg:hidden p-2.5 rounded-xl text-app-text hover:bg-app-card cursor-pointer">
          <ArrowLeft size={20} />
        </button>
        <div className="min-w-0 flex-1 py-1.5 sm:flex sm:items-center sm:gap-4">
          <h2 className="text-base font-semibold text-app-text truncate">{customerName(customer.name)}</h2>
          <div className="flex items-center gap-3 text-xs sm:text-sm tabular-nums">
            <span className={balance.owes > 0 ? 'font-semibold text-red-600 dark:text-red-400' : 'text-app-text-muted'}>
              Owes {balance.owesText}
            </span>
            <span className={balance.wallet > 0 ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-app-text-muted'}>
              Wallet {balance.walletText}
            </span>
          </div>
        </div>
        <button type="button" onClick={() => setMenuOpen(true)} aria-label="More actions" className="p-2.5 rounded-xl text-app-text hover:bg-app-card cursor-pointer">
          <MoreHorizontal size={20} />
        </button>
        <button type="button" onClick={onClose} aria-label="Close" className="hidden lg:grid place-items-center p-2.5 rounded-xl text-app-text-muted hover:bg-app-card cursor-pointer">
          <X size={18} />
        </button>
      </div>

      {menuOpen && (
        <FormSheet title={customerName(customer.name)} onClose={() => setMenuOpen(false)}>
          <ul className="-mx-2">
            {items.map((item) => (
              <li key={item.label}>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    item.onClick?.();
                  }}
                  className={`w-full flex items-center gap-3 px-3 min-h-12 rounded-xl text-sm font-medium hover:bg-app-bg cursor-pointer ${
                    item.danger ? 'text-red-600 dark:text-red-400' : 'text-app-text'
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </FormSheet>
      )}
    </div>
  );
}

export default DetailTopBar;

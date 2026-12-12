// src/features/settings/icons.ts
// The icon beside each Settings section (kept apart from sections.ts, which must stay free of React).
import { Archive, Bot, CreditCard, Download, FileText, Globe, Landmark, ReceiptText, Smartphone, Wallet, Wand2 } from 'lucide-react';
import type { SettingsSectionId } from './sections';

export const SECTION_ICONS: Record<SettingsSectionId, React.ElementType> = {
  methods: Wallet,
  mpesa: Smartphone,
  airtel: Smartphone,
  paystack: CreditCard,
  kra: Landmark,
  ai: Bot,
  canva: Wand2,
  receipts: ReceiptText,
  invoices: FileText,
  online: Globe,
  export: Download,
  records: Archive,
};

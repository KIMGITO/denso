// The first-run tour of the app shell. Steps for screens a role can't open are left out.
import type { TourStep } from '../components/InteractiveGuide';
import { canOpenScreen } from '../utils/screens';
import { hasRolePermission } from '../utils/permissions';

// Each step with a tab is only shown to roles that can open that screen (see utils/screens.ts).
const tourSteps: TourStep[] = [
  {
    title: "Welcome to Denso POS",
    content: 'A quick tour of your screens.',
    placement: 'bottom',
  },
  {
    targetSelector: '#sidebar-brand-header',
    title: 'Your business',
    content: 'Your branch. Switch here if you have several.',
    placement: 'right',
  },
  {
    targetSelector: '#clock-bar',
    title: 'Clock in and out',
    content: 'On the Shift screen. Out sends the report.',
    placement: 'bottom',
    tab: 'dashboard',
  },
  {
    targetSelector: '#sidebar-tab-home',
    title: 'Home',
    content: 'Sales, stock and customer figures.',
    placement: 'right',
    tab: 'home',
  },
  {
    targetSelector: '#sidebar-tab-dashboard',
    title: 'Shift',
    content: 'Your shift so far: time, sales, deliveries.',
    placement: 'right',
    tab: 'dashboard',
  },
  {
    targetSelector: '#sidebar-tab-pos',
    title: 'POS',
    content: 'Full checkout: cart, discounts, customers, credit.',
    placement: 'right',
    tab: 'pos',
  },
  {
    targetSelector: '#sidebar-tab-inventory',
    title: 'Inventory',
    content: 'Products, stock levels and categories.',
    placement: 'right',
    tab: 'inventory',
  },
  {
    targetSelector: '#sidebar-tab-stock-history',
    title: 'Stock History',
    content: 'Every stock change, and who made it.',
    placement: 'right',
    tab: 'stock-history',
  },
  {
    targetSelector: '#sidebar-tab-stock-transfers',
    title: 'Stock Transfers',
    content: 'Send, request and receive stock between branches.',
    placement: 'right',
    tab: 'stock-transfers',
  },
  {
    targetSelector: '#sidebar-tab-buying',
    title: 'Buying',
    content: 'Suppliers, orders, deliveries and bills.',
    placement: 'right',
    tab: 'buying',
  },
  {
    targetSelector: '#sidebar-tab-sales',
    title: 'Sales Log',
    content: 'Every sale and receipt. Reprint or refund.',
    placement: 'right',
    tab: 'sales',
  },
  {
    targetSelector: '#sidebar-tab-customers',
    title: 'Customers',
    content: 'Customers, their debts, wallets and invoices.',
    placement: 'right',
    tab: 'customers',
  },
  {
    targetSelector: '#sidebar-tab-promotions',
    title: 'Promotions & Points',
    content: 'Points settings, promo codes and referrals.',
    placement: 'right',
    tab: 'promotions',
    permissions: ['loyalty.configure'],
  },
  {
    targetSelector: '#sidebar-tab-money',
    title: 'Payments & Expenses',
    content: 'Record payments and expenses. Match till payments.',
    placement: 'right',
    tab: 'money',
  },
  {
    targetSelector: '#sidebar-tab-prompt',
    title: 'Payment Prompts',
    content: "Send a payment prompt to a customer's phone.",
    placement: 'right',
    tab: 'prompt',
    permissions: ['payments.prompt_debt'],
    desktopOnly: true,
  },
  {
    targetSelector: '#sidebar-tab-petty-cash',
    title: 'Petty Cash',
    content: 'Money taken from the till, and why.',
    placement: 'right',
    tab: 'petty-cash',
  },
  {
    targetSelector: '#sidebar-tab-audit',
    title: 'Audit Log',
    content: 'Who changed what, and when.',
    placement: 'right',
    tab: 'audit',
  },
  {
    targetSelector: '#sidebar-tab-finance',
    title: 'Finance & Accounting',
    content: 'Profit, money in and out, debts and VAT.',
    placement: 'right',
    tab: 'finance',
  },
  {
    targetSelector: '#sidebar-tab-deliveries',
    title: 'Deliveries',
    content: 'Delivery requests, each rider\'s deliveries, and delivery areas.',
    placement: 'right',
    tab: 'deliveries',
  },
  {
    targetSelector: '#sidebar-tab-online-store',
    title: 'Online orders',
    content: 'Orders and messages from customers using the website.',
    placement: 'right',
    tab: 'online-store',
  },
  {
    targetSelector: '#sidebar-tab-website',
    title: 'Your website',
    content: 'Brand, design, pages and menu. Publish when ready.',
    placement: 'right',
    tab: 'website',
    permissions: ['business.update'],
  },
  {
    targetSelector: '#sidebar-tab-marketing',
    title: 'Marketing',
    content: 'Banners, cards and pop-ups on your website.',
    placement: 'right',
    tab: 'marketing',
    permissions: ['marketing.view', 'marketing.manage'],
  },
  {
    targetSelector: '#sidebar-tab-feedback',
    title: 'Feedback',
    content: 'Reviews, suggestions and complaints from customers.',
    placement: 'right',
    tab: 'feedback',
  },
  {
    targetSelector: '#sidebar-tab-workers',
    title: 'Workers',
    content: 'Your team, invitations and schedules.',
    placement: 'right',
    tab: 'workers',
  },
  {
    targetSelector: '#sidebar-tab-ai',
    title: 'Assistant',
    content: 'Ask questions about your sales, stock and customers.',
    placement: 'right',
    tab: 'ai',
  },
  {
    targetSelector: '#sidebar-tab-permissions',
    title: 'Roles',
    content: 'What each role can see and do.',
    placement: 'right',
    tab: 'permissions',
  },
  {
    targetSelector: '#sidebar-tab-ingredients',
    title: 'Ingredients',
    content: 'What recipes use: rice, flour, oil, and products you also sell, like milk, from the same stock.',
    placement: 'right',
    tab: 'ingredients',
  },
  {
    targetSelector: '#sidebar-tab-production',
    title: 'Recipes',
    content: 'Recipes and production batches.',
    placement: 'right',
    tab: 'production',
  },
  {
    targetSelector: '#sidebar-tab-business-management',
    title: 'Business',
    content: 'Your plan, payments, branches and support.',
    placement: 'right',
    tab: 'business-management',
  },
  {
    targetSelector: '#sidebar-tab-settings',
    title: 'Settings',
    content: 'Receipts, printers, SMS, WhatsApp and backups.',
    placement: 'right',
    tab: 'settings',
  },
  {
    targetSelector: '#sidebar-tab-profile',
    title: 'My Profile',
    content: 'Your name, photo and password.',
    placement: 'right',
    tab: 'profile',
  },
  {
    targetSelector: '#sidebar-tab-about',
    title: 'About this app',
    content: 'Your version, updates and keyboard shortcuts.',
    placement: 'right',
    tab: 'about',
  },
  {
    targetSelector: '#mobile-tab-more',
    title: 'More',
    content: 'More screens, including Settings and About.',
    placement: 'top',
  },
  {
    targetSelector: '#global-search-container',
    title: 'Search',
    content: 'Find any screen, product, customer, receipt or setting.',
    placement: 'bottom',
  },
  {
    title: 'Keyboard shortcuts',
    content: 'Ctrl+K searches, ? shows shortcuts, G jumps.',
    placement: 'bottom',
    desktopOnly: true,
  },
  {
    targetSelector: '#header-notification-bell',
    title: 'Notifications',
    content: 'Low stock, payments, shift reports and alerts.',
    placement: 'left',
  },
  {
    targetSelector: '#restart-tour-button',
    title: 'Take the tour again',
    content: 'Start this tour again any time from here.',
    placement: 'right',
  },
];

/** The tour for one role: steps for screens it can't open are left out. */
export function tourStepsFor(role: string | undefined): TourStep[] {
  const onPhone = typeof window !== 'undefined' && window.innerWidth < 768;
  return tourSteps.filter((step) => {
    if (step.tab && !canOpenScreen(role, step.tab)) return false;
    if (step.permissions?.length && !(role && step.permissions.some((code) => hasRolePermission(role, code as any)))) return false;
    if (step.desktopOnly && onPhone) return false;
    // "More" only exists on phones.
    if (step.targetSelector === '#mobile-tab-more' && !onPhone) return false;
    return true;
  });
}

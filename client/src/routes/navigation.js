import {
  ArrowLeftRight,
  BarChart3,
  Bot,
  Boxes,
  BrainCircuit,
  Building2,
  CalendarClock,
  CreditCard,
  FileSpreadsheet,
  FolderTree,
  LayoutDashboard,
  LineChart,
  Megaphone,
  Package,
  PieChart,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Wallet,
  Warehouse,
} from 'lucide-react';

export const SIDEBAR_NAVIGATION = [
  {
    section: 'Overview',
    items: [
      {
        key: 'dashboard',
        label: 'Dashboard',
        to: '/',
        icon: LayoutDashboard,
      },
    ],
  },
  {
    section: 'Catalog & Inventory',
    items: [
      {
        key: 'products',
        label: 'Products',
        to: '/products',
        icon: Package,
        permission: ['products', 'read'],
      },
      {
        key: 'categories',
        label: 'Categories',
        to: '/categories',
        icon: FolderTree,
        permission: ['categories', 'read'],
      },
      {
        key: 'inventory',
        label: 'Inventory',
        to: '/inventory',
        icon: Boxes,
        permission: ['inventory', 'read'],
      },
      {
        key: 'warehouses',
        label: 'Warehouses',
        to: '/warehouses',
        icon: Warehouse,
        permission: ['warehouses', 'read'],
      },
      {
        key: 'stock-movements',
        label: 'Stock Movements',
        to: '/stock-movements',
        icon: ArrowLeftRight,
        permission: ['stock_movements', 'read'],
      },
    ],
  },
  {
    section: 'Procurement',
    items: [
      {
        key: 'suppliers',
        label: 'Suppliers',
        to: '/suppliers',
        icon: Truck,
        permission: ['suppliers', 'read'],
      },
      {
        key: 'purchases',
        label: 'Purchases',
        to: '/purchases',
        icon: ShoppingBag,
        permission: ['purchases', 'read'],
      },
    ],
  },
  {
    section: 'Sales & Finance',
    items: [
      {
        key: 'customers',
        label: 'Customers',
        to: '/customers',
        icon: UserCheck,
        permission: ['customers', 'read'],
      },
      {
        key: 'pos',
        label: 'Sales / POS',
        to: '/pos',
        icon: ShoppingCart,
        permission: ['orders', 'create'],
      },
      {
        key: 'orders',
        label: 'Orders',
        to: '/orders',
        icon: FileSpreadsheet,
        permission: ['orders', 'read'],
      },
      {
        key: 'payments',
        label: 'Payments',
        to: '/payments',
        icon: CreditCard,
        permission: ['payments', 'read'],
      },
      {
        key: 'invoices',
        label: 'Invoices',
        to: '/invoices',
        icon: Receipt,
        permission: ['invoices', 'read'],
      },
      {
        key: 'expenses',
        label: 'Expenses',
        to: '/expenses',
        icon: Wallet,
        permission: ['expenses', 'read'],
      },
      {
        key: 'reports',
        label: 'Reports',
        to: '/reports',
        icon: BarChart3,
        permission: ['reports', 'read'],
      },
      {
        key: 'ai-insights',
        label: 'AI Insights',
        to: '/ai-insights',
        icon: BrainCircuit,
        permission: ['ai_insights', 'read'],
      },
      {
        key: 'ai-assistant',
        label: 'AI Assistant',
        to: '/assistant',
        icon: Bot,
        permission: ['assistant', 'read'],
      },
    ],
  },
  {
    section: 'Growth Intelligence',
    items: [
      {
        key: 'growth-overview',
        label: 'Overview',
        to: '/growth/overview',
        icon: TrendingUp,
        permission: ['growth_intelligence', 'read'],
      },
      {
        key: 'growth-sales-trends',
        label: 'Sales Trends',
        to: '/growth/sales-trends',
        icon: LineChart,
        permission: ['growth_intelligence', 'read'],
      },
      {
        key: 'growth-seasonal',
        label: 'Seasonal Forecast',
        to: '/growth/seasonal',
        icon: CalendarClock,
        permission: ['growth_intelligence', 'read'],
      },
      {
        key: 'growth-product-demand',
        label: 'Product Demand',
        to: '/growth/product-demand',
        icon: Boxes,
        permission: ['growth_intelligence', 'read'],
      },
      {
        key: 'growth-campaigns',
        label: 'Marketing Campaigns',
        to: '/growth/campaigns',
        icon: Megaphone,
        permission: ['growth_intelligence', 'read'],
      },
      {
        key: 'growth-campaign-performance',
        label: 'Campaign Performance',
        to: '/growth/campaign-performance',
        icon: PieChart,
        permission: ['growth_intelligence', 'read'],
      },
      {
        key: 'growth-recommendations',
        label: 'AI Recommendations',
        to: '/growth/recommendations',
        icon: Sparkles,
        permission: ['growth_intelligence', 'read'],
      },
    ],
  },
  {
    section: 'Administration',
    items: [
      {
        key: 'users-roles',
        label: 'Users & Roles',
        to: '/users-roles',
        icon: Users,
        permission: ['users', 'read'],
      },
      {
        key: 'company-settings',
        label: 'Company Settings',
        to: '/company-settings',
        icon: Building2,
        permission: ['company', 'read'],
      },
    ],
  },
];

export function getFlatNavigationItems(hasPermission) {
  return SIDEBAR_NAVIGATION.flatMap((group) =>
    group.items.filter(
      (item) =>
        !item.permission ||
        hasPermission(item.permission[0], item.permission[1])
    )
  );
}

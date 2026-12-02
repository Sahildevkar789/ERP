import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  BrainCircuit,
  Building2,
  CreditCard,
  FileSpreadsheet,
  FolderTree,
  LayoutDashboard,
  Package,
  Receipt,
  ShoppingBag,
  ShoppingCart,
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

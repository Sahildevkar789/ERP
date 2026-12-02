import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, PublicOnlyRoute } from '@/routes/ProtectedRoute';
import DashboardLayout from '@/layouts/DashboardLayout';
import { LoadingState } from '@/components/common/LoadingState';

const HomePage = lazy(() => import('@/pages/dashboard/HomePage'));
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('@/pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/pages/auth/ResetPasswordPage'));
const UsersRolesPage = lazy(() => import('@/pages/auth/UsersRolesPage'));
const CompanySettingsPage = lazy(() => import('@/pages/auth/CompanySettingsPage'));
const ProductsPage = lazy(() => import('@/pages/products/ProductsPage'));
const CategoriesPage = lazy(() => import('@/pages/products/CategoriesPage'));
const InventoryPage = lazy(() => import('@/pages/inventory/InventoryPage'));
const WarehousesPage = lazy(() => import('@/pages/inventory/WarehousesPage'));
const StockMovementsPage = lazy(() => import('@/pages/inventory/StockMovementsPage'));
const SuppliersPage = lazy(() => import('@/pages/suppliers/SuppliersPage'));
const PurchasesPage = lazy(() => import('@/pages/purchases/PurchasesPage'));
const CustomersPage = lazy(() => import('@/pages/customers/CustomersPage'));
const PosPage = lazy(() => import('@/pages/sales/PosPage'));
const OrdersPage = lazy(() => import('@/pages/sales/OrdersPage'));
const PaymentsPage = lazy(() => import('@/pages/invoices/PaymentsPage'));
const InvoicesPage = lazy(() => import('@/pages/invoices/InvoicesPage'));
const ExpensesPage = lazy(() => import('@/pages/invoices/ExpensesPage'));
const ReportsPage = lazy(() => import('@/pages/reports/ReportsPage'));
const AiInsightsPage = lazy(() => import('@/pages/reports/AiInsightsPage'));
const AssistantPage = lazy(() => import('@/pages/assistant/AssistantPage'));
const GrowthOverviewPage = lazy(() => import('@/pages/growth/GrowthOverviewPage'));
const SalesTrendsPage = lazy(() => import('@/pages/growth/SalesTrendsPage'));
const SeasonalForecastPage = lazy(() => import('@/pages/growth/SeasonalForecastPage'));
const ProductDemandPage = lazy(() => import('@/pages/growth/ProductDemandPage'));
const MarketingCampaignsPage = lazy(() => import('@/pages/growth/MarketingCampaignsPage'));
const CampaignPerformancePage = lazy(() => import('@/pages/growth/CampaignPerformancePage'));
const AiRecommendationsPage = lazy(() => import('@/pages/growth/AiRecommendationsPage'));
const DemoStorePage = lazy(() => import('@/pages/demo/DemoStorePage'));
const DemoCheckoutPage = lazy(() => import('@/pages/demo/DemoCheckoutPage'));
const DemoPaymentSuccessPage = lazy(() => import('@/pages/demo/DemoPaymentSuccessPage'));
const DemoPaymentFailurePage = lazy(() => import('@/pages/demo/DemoPaymentFailurePage'));

function RouteLoadingFallback() {
  return (
    <div className="mx-auto max-w-5xl p-6">
      <LoadingState label="Loading page..." rows={5} />
    </div>
  );
}

function AppRoutes() {
  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        <Route path="/demo/store" element={<DemoStorePage />} />
        <Route path="/demo/checkout" element={<DemoCheckoutPage />} />
        <Route path="/demo/payment/success" element={<DemoPaymentSuccessPage />} />
        <Route path="/demo/payment/failure" element={<DemoPaymentFailurePage />} />

        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route element={<DashboardLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/categories" element={<CategoriesPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route
              path="/inventory/low-stock"
              element={<InventoryPage initialLowStock />}
            />
            <Route path="/warehouses" element={<WarehousesPage />} />
            <Route path="/stock-movements" element={<StockMovementsPage />} />
            <Route path="/suppliers" element={<SuppliersPage />} />
            <Route path="/purchases" element={<PurchasesPage />} />
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/pos" element={<PosPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/payments" element={<PaymentsPage />} />
            <Route path="/invoices" element={<InvoicesPage />} />
            <Route path="/expenses" element={<ExpensesPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/ai-insights" element={<AiInsightsPage />} />
            <Route path="/assistant" element={<AssistantPage />} />
            <Route path="/growth/overview" element={<GrowthOverviewPage />} />
            <Route path="/growth/sales-trends" element={<SalesTrendsPage />} />
            <Route path="/growth/seasonal" element={<SeasonalForecastPage />} />
            <Route path="/growth/product-demand" element={<ProductDemandPage />} />
            <Route path="/growth/campaigns" element={<MarketingCampaignsPage />} />
            <Route path="/growth/campaign-performance" element={<CampaignPerformancePage />} />
            <Route path="/growth/recommendations" element={<AiRecommendationsPage />} />
            <Route path="/users-roles" element={<UsersRolesPage />} />
            <Route path="/company-settings" element={<CompanySettingsPage />} />
            <Route
              path="/company/onboarding"
              element={<Navigate to="/company-settings" replace />}
            />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default AppRoutes;

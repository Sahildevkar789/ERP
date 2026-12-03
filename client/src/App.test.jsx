import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from './App';
import * as authService from '@/services/authService';
import * as dashboardService from '@/services/dashboardService';
import * as notificationService from '@/services/notificationService';
import * as productService from '@/services/productService';
import * as categoryService from '@/services/categoryService';
import * as inventoryService from '@/services/inventoryService';
import * as warehouseService from '@/services/warehouseService';
import * as supplierService from '@/services/supplierService';
import * as purchaseService from '@/services/purchaseService';
import * as customerService from '@/services/customerService';
import * as orderService from '@/services/orderService';
import * as paymentService from '@/services/paymentService';
import * as invoiceService from '@/services/invoiceService';
import * as expenseService from '@/services/expenseService';
import * as reportService from '@/services/reportService';
import * as aiService from '@/services/aiService';
import * as growthService from '@/services/growthService';
import * as razorpayService from '@/services/razorpayService';
import * as assistantService from '@/services/assistantService';

vi.mock('@/services/authService', () => ({
  fetchCurrentUser: vi.fn(),
  loginUser: vi.fn(),
  registerCompany: vi.fn(),
  logoutUser: vi.fn(),
  ensureCsrfToken: vi.fn(),
  changeUserPassword: vi.fn(),
  forgotUserPassword: vi.fn(),
  resetUserPassword: vi.fn(),
}));

vi.mock('@/services/dashboardService', () => ({
  fetchDashboardOverview: vi.fn(),
}));

vi.mock('@/services/notificationService', () => ({
  fetchNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));

vi.mock('@/services/productService', () => ({
  fetchProducts: vi.fn(),
  searchProducts: vi.fn(),
  fetchProductDetails: vi.fn(),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  deleteProduct: vi.fn(),
  uploadProductImage: vi.fn(),
  exportProductsCsv: vi.fn(),
  importProductsCsv: vi.fn(),
}));

vi.mock('@/services/categoryService', () => ({
  fetchCategories: vi.fn(),
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  deleteCategory: vi.fn(),
}));

vi.mock('@/services/inventoryService', () => ({
  fetchInventory: vi.fn(),
  fetchLowStock: vi.fn(),
  fetchStockMovements: vi.fn(),
  adjustStock: vi.fn(),
  transferStock: vi.fn(),
}));

vi.mock('@/services/warehouseService', () => ({
  fetchWarehouses: vi.fn(),
  createWarehouse: vi.fn(),
  updateWarehouse: vi.fn(),
}));

vi.mock('@/services/supplierService', () => ({
  fetchSuppliers: vi.fn(),
  createSupplier: vi.fn(),
  updateSupplier: vi.fn(),
  deleteSupplier: vi.fn(),
}));

vi.mock('@/services/purchaseService', () => ({
  fetchPurchases: vi.fn(),
  fetchPurchaseDetails: vi.fn(),
  createPurchase: vi.fn(),
  updatePurchase: vi.fn(),
  approvePurchase: vi.fn(),
  receivePurchase: vi.fn(),
  cancelPurchase: vi.fn(),
}));

vi.mock('@/services/customerService', () => ({
  fetchCustomers: vi.fn(),
  fetchCustomerDetails: vi.fn(),
  createCustomer: vi.fn(),
  updateCustomer: vi.fn(),
}));

vi.mock('@/services/orderService', () => ({
  fetchOrders: vi.fn(),
  fetchOrderDetails: vi.fn(),
  createOrder: vi.fn(),
  cancelOrder: vi.fn(),
  fetchPosProducts: vi.fn(),
  posCheckout: vi.fn(),
  downloadPastSalesTemplate: vi.fn(),
  importPastSalesCsv: vi.fn(),
}));

vi.mock('@/services/paymentService', () => ({
  fetchPayments: vi.fn(),
  fetchPaymentDetails: vi.fn(),
  createPayment: vi.fn(),
}));

vi.mock('@/services/invoiceService', () => ({
  fetchInvoices: vi.fn(),
  fetchInvoiceDetails: vi.fn(),
  downloadInvoicePdf: vi.fn(),
}));

vi.mock('@/services/expenseService', () => ({
  fetchExpenses: vi.fn(),
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  uploadExpenseAttachment: vi.fn(),
  exportExpensesCsv: vi.fn(),
}));

vi.mock('@/services/reportService', () => ({
  fetchSalesReport: vi.fn(),
  fetchInventoryReport: vi.fn(),
  fetchPurchasesReport: vi.fn(),
  fetchExpensesReport: vi.fn(),
  fetchProfitReport: vi.fn(),
}));

vi.mock('@/services/aiService', () => ({
  fetchSalesForecast: vi.fn(),
  fetchInventoryForecast: vi.fn(),
  fetchAiInsights: vi.fn(),
}));

vi.mock('@/services/growthService', () => ({
  fetchGrowthOverview: vi.fn(),
  fetchGrowthSalesTrends: vi.fn(),
  exportGrowthSalesTrendsCsv: vi.fn(),
  fetchSeasonalAnalysis: vi.fn(),
  fetchBusinessEvents: vi.fn(),
  createBusinessEvent: vi.fn(),
  updateBusinessEvent: vi.fn(),
  fetchGrowthSalesForecast: vi.fn(),
  fetchGrowthProductDemand: vi.fn(),
  fetchCampaigns: vi.fn(),
  exportCampaignsCsv: vi.fn(),
  createCampaign: vi.fn(),
  updateCampaign: vi.fn(),
  fetchCampaignPerformance: vi.fn(),
  recordCampaignPerformance: vi.fn(),
  fetchGrowthRecommendations: vi.fn(),
  fetchGrowthIntegrations: vi.fn(),
  triggerCsvDownload: vi.fn(),
}));

vi.mock('@/services/razorpayService', () => ({
  readDemoCart: vi.fn(() => []),
  writeDemoCart: vi.fn(),
  loadRazorpayCheckoutScript: vi.fn(),
  fetchDemoCatalog: vi.fn(),
  createRazorpayOrder: vi.fn(),
  verifyRazorpayPayment: vi.fn(),
  reportRazorpayFailure: vi.fn(),
  fetchRazorpayPayments: vi.fn(),
}));

vi.mock('@/services/assistantService', () => ({
  sendAssistantMessage: vi.fn(),
  fetchAssistantConversations: vi.fn(),
  fetchAssistantConversation: vi.fn(),
  deleteAssistantConversation: vi.fn(),
  fetchAssistantDocuments: vi.fn(),
  uploadAssistantDocument: vi.fn(),
  reindexAssistantDocument: vi.fn(),
  deleteAssistantDocument: vi.fn(),
}));

const emptyDashboardPayload = {
  range: '30d',
  kpis: {
    totalRevenuePaise: 0,
    totalOrders: 0,
    totalProducts: 0,
    totalCustomers: 0,
    lowStockItems: 0,
    pendingPurchases: 0,
  },
  charts: {
    salesOverview: [],
    revenueTrends: [],
    topSellingProducts: [],
    inventoryOverview: {
      totalUnits: 0,
      breakdown: [
        { name: 'Healthy Stock', value: 0 },
        { name: 'Low Stock', value: 0 },
        { name: 'Out of Stock', value: 0 },
      ],
    },
  },
  tables: {
    recentOrders: [],
    lowStockProducts: [],
    recentStockMovements: [],
  },
};

describe('RetailFlow ERP Frontend Integration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, '', '/');
    dashboardService.fetchDashboardOverview.mockResolvedValue(
      emptyDashboardPayload
    );
    notificationService.fetchNotifications.mockResolvedValue({
      notifications: [],
      unreadCount: 0,
    });
    categoryService.fetchCategories.mockResolvedValue({
      categories: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    productService.fetchProducts.mockResolvedValue({
      products: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    warehouseService.fetchWarehouses.mockResolvedValue({ warehouses: [] });
    inventoryService.fetchInventory.mockResolvedValue({
      items: [],
      summary: { totalUnits: 0, totalValuationPaise: 0, lowStockCount: 0 },
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    inventoryService.fetchStockMovements.mockResolvedValue({
      movements: [],
      pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
    });
    supplierService.fetchSuppliers.mockResolvedValue({
      suppliers: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    purchaseService.fetchPurchases.mockResolvedValue({
      purchases: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    customerService.fetchCustomers.mockResolvedValue({
      customers: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    orderService.fetchOrders.mockResolvedValue({
      orders: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    orderService.fetchPosProducts.mockResolvedValue([]);
    paymentService.fetchPayments.mockResolvedValue({
      payments: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    invoiceService.fetchInvoices.mockResolvedValue({
      invoices: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    expenseService.fetchExpenses.mockResolvedValue({
      expenses: [],
      summary: { totalApprovedPaise: 0 },
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    reportService.fetchSalesReport.mockResolvedValue({
      granularity: 'daily',
      timezone: 'Asia/Kolkata',
      summary: {
        totalRevenuePaise: 0,
        orderCount: 0,
        averageOrderValuePaise: 0,
        totalDiscountsPaise: 0,
      },
      series: [],
      productPerformance: [],
      customerReport: [],
    });
    aiService.fetchSalesForecast.mockResolvedValue({
      model_version: 'sales-forecaster-v1.0',
      model_used: 'baseline_moving_average',
      prediction_timestamp: new Date().toISOString(),
      insufficient_data: true,
      history_days: 0,
      disclaimer: 'Forecasts are estimates.',
      forecast_7d_total_paise: 0,
      forecast_30d_total_paise: 0,
      forecast_series: [],
      historical_series: [],
      model_comparison: [],
    });
    aiService.fetchInventoryForecast.mockResolvedValue({ items: [] });
    aiService.fetchAiInsights.mockResolvedValue({
      best_selling_products: [],
      slow_moving_products: [],
      rising_demand_products: [],
      declining_demand_products: [],
      insights: [],
    });
    growthService.fetchGrowthOverview.mockResolvedValue({
      sales: {
        kpis: {
          totalSalesPaise: 0,
          totalRevenuePaise: 0,
          orderCount: 0,
          averageOrderValuePaise: 0,
          revenueGrowthPercent: null,
          newCustomers: 0,
          returningCustomers: 0,
        },
        salesByCategory: [],
        salesByProduct: [],
        salesByWarehouse: [],
      },
      marketingSummary: { totalSpendPaise: 0, totalAttributedRevenuePaise: 0, roas: null },
      recommendationsCount: 0,
      topRecommendations: [],
      upcomingEventsCount: 0,
      upcomingOpportunities: [],
    });
    growthService.fetchGrowthSalesTrends.mockResolvedValue({
      kpis: { totalSalesPaise: 0, orderCount: 0, averageOrderValuePaise: 0, previousPeriodSalesPaise: 0, revenueGrowthPercent: null, newCustomers: 0, returningCustomers: 0 },
      salesByDay: [],
      salesByMonth: [],
      salesByProduct: [],
      salesByWarehouse: [],
    });
    growthService.fetchGrowthSalesForecast.mockResolvedValue({
      model_version: 'sales-forecaster-v2.0',
      model_used: 'baseline_moving_average',
      prediction_timestamp: new Date().toISOString(),
      insufficient_data: true,
      history_days: 0,
      forecast_7d_total_paise: 0,
      forecast_30d_total_paise: 0,
      forecast_90d_total_paise: 0,
      forecast_series: [],
      historical_series: [],
      model_comparison: [],
    });
    growthService.fetchSeasonalAnalysis.mockResolvedValue({ seasons: [], events: [] });
    growthService.fetchGrowthProductDemand.mockResolvedValue({ items: [], category_summaries: [] });
    growthService.fetchCampaigns.mockResolvedValue({
      campaigns: [],
      channelPerformance: [],
      summary: { totalSpendPaise: 0, totalClicks: 0, totalImpressions: 0, totalConversions: 0, ctrPercent: null, conversionRatePercent: null, cpcPaise: null, cpaPaise: null, roas: null },
    });
    growthService.fetchGrowthRecommendations.mockResolvedValue({ recommendations: [] });
    growthService.fetchGrowthIntegrations.mockResolvedValue({ connectors: [] });
    razorpayService.fetchRazorpayPayments.mockResolvedValue({
      mode: 'test',
      payments: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
    });
    razorpayService.fetchDemoCatalog.mockResolvedValue({
      mode: 'test',
      demoStoreAvailable: true,
      companyName: '[DEMO] RetailFlow Flagship Store',
      currency: 'INR',
      products: [
        {
          id: 'p_demo_1',
          name: 'Demo Himalayan Tea',
          sku: 'DEMO-TEA-500',
          description: 'Controlled demo tea',
          categoryName: 'Beverages',
          sellingPricePaise: 26000,
          taxRateBps: 500,
          availableStock: 10,
          isDemoProduct: true,
        },
      ],
    });
  });

  it('redirects unauthenticated visitors to Login and validates empty form', async () => {
    authService.fetchCurrentUser.mockRejectedValueOnce(new Error('Unauthorized'));

    render(<App />);

    expect(
      await screen.findByText('Sign in to RetailFlow ERP', {}, { timeout: 8000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(
      await screen.findByText('Enter a valid email address')
    ).toBeInTheDocument();
  });

  it('renders Company Admin dashboard and navigates across ERP modules including Payments, Invoices, Expenses, and Reports', async () => {
    authService.fetchCurrentUser.mockResolvedValueOnce({
      id: 'u1',
      name: 'Alice Admin',
      email: 'alice@alpha.test',
      companyId: 'c1',
      role: {
        id: 'r1',
        name: 'Company Admin',
        permissions: [
          'company:read',
          'users:read',
          'products:read',
          'payments:read',
          'invoices:read',
          'expenses:read',
          'reports:read',
          'ai_insights:read',
          'notifications:read',
        ],
      },
      company: {
        id: 'c1',
        name: 'Alpha Retail Pvt Ltd',
        businessType: 'retail_shop',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
      },
    });

    render(<App />);

    expect(
      await screen.findByText('Executive Dashboard', {}, { timeout: 8000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Payments' }));
    expect(
      await screen.findByText('Payment Ledger', {}, { timeout: 5000 })
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Razorpay Gateway Transactions', {}, { timeout: 5000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Invoices' }));
    expect(
      await screen.findByText('Invoice Register', {}, { timeout: 5000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Expenses' }));
    expect(
      await screen.findByText('Operating Expenses', {}, { timeout: 5000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Reports' }));
    expect(
      await screen.findByText('Reports & Business Analytics', {}, { timeout: 5000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'AI Insights' }));
    expect(
      await screen.findByText(
        'AI Business Insights & Forecasting',
        {},
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
  });

  it('hides restricted sidebar items for Employee role based on permissions', async () => {
    authService.fetchCurrentUser.mockResolvedValueOnce({
      id: 'u2',
      name: 'Evan Employee',
      email: 'evan@alpha.test',
      companyId: 'c1',
      role: {
        id: 'r2',
        name: 'Employee',
        permissions: ['company:read', 'products:read', 'notifications:read'],
      },
      company: {
        id: 'c1',
        name: 'Alpha Retail Pvt Ltd',
        businessType: 'retail_shop',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
      },
    });

    render(<App />);

    expect(
      await screen.findByText('Executive Dashboard', {}, { timeout: 8000 })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Products' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users & Roles' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Reports' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Marketing Campaigns' })).toBeNull();
  });

  it('navigates across all 7 Growth Intelligence subpages for authorized roles', async () => {
    authService.fetchCurrentUser.mockResolvedValueOnce({
      id: 'u1',
      name: 'Alice Admin',
      email: 'alice@alpha.test',
      companyId: 'c1',
      role: {
        id: 'r1',
        name: 'Company Admin',
        permissions: ['company:read', 'growth_intelligence:read', 'notifications:read'],
      },
      company: {
        id: 'c1',
        name: 'Alpha Retail Pvt Ltd',
        businessType: 'retail_shop',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
      },
    });

    render(<App />);
    expect(
      await screen.findByText('Executive Dashboard', {}, { timeout: 8000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Overview' }));
    expect(
      await screen.findByText('Growth Intelligence Overview', {}, { timeout: 5000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Sales Trends' }));
    expect(
      await screen.findByText('Sales Trends & Channel Analytics', {}, { timeout: 5000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Seasonal Forecast' }));
    expect(
      await screen.findByText('Seasonal Analysis & AI Sales Forecasting', {}, { timeout: 5000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Product Demand' }));
    expect(
      await screen.findByText('Product & Category Demand Forecasting', {}, { timeout: 5000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Marketing Campaigns' }));
    expect(
      await screen.findByRole('heading', { name: 'Marketing Campaigns' }, { timeout: 5000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Campaign Performance' }));
    expect(
      await screen.findByText('Campaign Performance & ROAS Analytics', {}, { timeout: 5000 })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'AI Recommendations' }));
    expect(
      await screen.findByText('AI Business Recommendations & Integrations', {}, { timeout: 5000 })
    ).toBeInTheDocument();
  });

  it('renders /demo/store public Razorpay TEST MODE storefront and supports Add to Cart', async () => {
    window.history.pushState({}, '', '/demo/store');
    authService.fetchCurrentUser.mockRejectedValueOnce(new Error('Unauthorized'));

    render(<App />);

    expect(
      await screen.findByText('Demo Himalayan Tea', {}, { timeout: 5000 })
    ).toBeInTheDocument();
    expect(screen.getByText('TEST MODE')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /add to cart/i }));
    expect(await screen.findByText('1 in cart')).toBeInTheDocument();

    window.history.pushState({}, '', '/');
  });

  it('displays error state when dashboard API fails and allows retry', async () => {
    authService.fetchCurrentUser.mockResolvedValueOnce({
      id: 'u1',
      name: 'Alice Admin',
      email: 'alice@alpha.test',
      companyId: 'c1',
      role: {
        id: 'r1',
        name: 'Company Admin',
        permissions: ['company:read', 'notifications:read'],
      },
      company: {
        id: 'c1',
        name: 'Alpha Retail Pvt Ltd',
        businessType: 'retail_shop',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
      },
    });
    dashboardService.fetchDashboardOverview.mockRejectedValueOnce(
      new Error('Service temporarily unavailable')
    );

    render(<App />);

    expect(
      await screen.findByText('Unable to load dashboard metrics')
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: /retry/i }).length
    ).toBeGreaterThan(0);
  });

  it('renders /assistant chatbot, sends a question with cited sources, and displays Knowledge Base tab', async () => {
    authService.fetchCurrentUser.mockResolvedValueOnce({
      id: 'u1',
      name: 'Alice Admin',
      email: 'alice@alpha.test',
      companyId: 'c1',
      role: {
        id: 'r1',
        name: 'Company Admin',
        permissions: ['company:read', 'notifications:read', 'assistant:read', 'assistant:create', 'assistant:update', 'assistant:deactivate'],
      },
      company: {
        id: 'c1',
        name: 'Alpha Retail Pvt Ltd',
        businessType: 'retail_shop',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
      },
    });
    assistantService.fetchAssistantConversations.mockResolvedValue({
      conversations: [],
      pagination: { page: 1, limit: 30, total: 0, totalPages: 1 },
    });
    assistantService.fetchAssistantDocuments.mockResolvedValue([
      {
        _id: 'doc1',
        title: 'Store Return SOP',
        originalFilename: 'returns.pdf',
        fileExt: '.pdf',
        sizeBytes: 2048,
        chunkCount: 4,
        status: 'indexed',
        embeddingModel: 'all-MiniLM-L6-v2',
      },
    ]);
    assistantService.fetchAssistantConversation.mockResolvedValue({
      _id: 'conv1',
      title: 'What was our total sales revenue last month?',
      messages: [
        {
          role: 'user',
          content: 'What was our total sales revenue last month?',
        },
        {
          role: 'assistant',
          content: 'Total verified sales revenue is ₹1,250.00.',
          modelProvider: 'grounded_local',
          reportingPeriod: 'Last Calendar Month',
          currency: 'INR',
          sources: [
            {
              sourceType: 'erp_tool',
              title: 'ERP Query: sales_summary',
              reference: 'Last Calendar Month',
              excerpt: 'Total verified sales revenue is ₹1,250.00.',
              score: 1,
            },
          ],
        },
      ],
    });
    assistantService.sendAssistantMessage.mockResolvedValue({
      conversationId: 'conv1',
      title: 'What was our total sales revenue last month?',
      message: {
        role: 'assistant',
        content: 'Total verified sales revenue is ₹1,250.00.',
        modelProvider: 'grounded_local',
        reportingPeriod: 'Last Calendar Month',
        currency: 'INR',
        dataLimitations: [],
        sources: [
          {
            sourceType: 'erp_tool',
            title: 'ERP Query: sales_summary',
            reference: 'Last Calendar Month',
            excerpt: 'Total verified sales revenue is ₹1,250.00.',
            score: 1,
          },
        ],
      },
      conversation: {
        _id: 'conv1',
        messages: [
          {
            role: 'user',
            content: 'What was our total sales revenue last month?',
          },
          {
            role: 'assistant',
            content: 'Total verified sales revenue is ₹1,250.00.',
            modelProvider: 'grounded_local',
            reportingPeriod: 'Last Calendar Month',
            currency: 'INR',
            sources: [
              {
                sourceType: 'erp_tool',
                title: 'ERP Query: sales_summary',
                reference: 'Last Calendar Month',
                excerpt: 'Total verified sales revenue is ₹1,250.00.',
                score: 1,
              },
            ],
          },
        ],
      },
    });

    window.history.pushState({}, '', '/assistant');
    render(<App />);

    expect(
      await screen.findByText('AI Business Assistant & Knowledge Base', {}, { timeout: 5000 })
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'What was our total sales revenue last month?',
      })
    );

    expect(
      (
        await screen.findAllByText(
          'Total verified sales revenue is ₹1,250.00.',
          {},
          { timeout: 5000 }
        )
      ).length
    ).toBeGreaterThan(0);
    expect(screen.getByText('ERP Query: sales_summary')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Knowledge Base \(1\)/i }));
    expect(await screen.findByText('Store Return SOP')).toBeInTheDocument();
  });
});

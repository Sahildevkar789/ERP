# RetailFlow ERP — Database Schema & ER Diagram

## 1. Design Principles

1. **Strict Tenant Isolation**: Every business document carries `companyId` referencing `Company`, indexed as the leading prefix on compound indexes (`{ companyId: 1, ... }`).
2. **Integer Paise Currency**: All monetary values (`costPricePaise`, `sellingPricePaise`, `totalPaise`, `amountPaise`, `creditLimitPaise`, `outstandingBalancePaise`) are validated integers in paise (`1 INR = 100 paise`).
3. **Basis Points Tax Rates**: `taxRateBps` stores GST/tax percentages in basis points (`1800` = `18.00%`).
4. **Immutable Ledgers & Transaction Snapshots**:
   - `StockMovement` logs `balanceBefore` and `balanceAfter` for every adjustment, transfer, GRN receipt, sale, and cancellation.
   - `Purchase`, `GoodsReceipt`, `Order`, and `Invoice` embed historical product names, SKUs, and prices so later catalog edits do not rewrite past financials.

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    Company ||--o{ Role : defines
    Company ||--o{ User : employs
    Role ||--o{ User : assigned_to
    User ||--o{ RefreshToken : owns
    Permission }o--o{ Role : granted_to

    Company ||--o{ Category : organizes
    Category ||--o{ Product : classifies
    Company ||--o{ Warehouse : operates
    Product ||--o{ Inventory : stocked_in
    Warehouse ||--o{ Inventory : stores
    Product ||--o{ StockMovement : tracks
    Warehouse ||--o{ StockMovement : records

    Company ||--o{ Supplier : sources_from
    Supplier ||--o{ Purchase : receives_po
    Warehouse ||--o{ Purchase : destination
    Purchase ||--o{ GoodsReceipt : fulfilled_by

    Company ||--o{ Customer : serves
    Customer ||--o{ Order : places
    Warehouse ||--o{ Order : fulfills
    Order ||--|| Invoice : billed_by
    Order ||--o{ Payment : paid_with

    Company ||--o{ Expense : incurs
    Company ||--o{ Notification : alerts
    Company ||--o{ AuditLog : audits
```

## 3. Collections & Indexes Reference (24 Models)

| Collection / Model | Key Fields | Indexes & Uniqueness Constraints |
| --- | --- | --- |
| `Company` | `name`, `slug`, `businessType`, `email`, `phone`, `gstin`, `currency`, `settings`, `status` | `slug` (unique), `email` (unique) |
| `Permission` | `resource`, `action`, `code`, `description` | `code` (unique), `{ resource, action }` (unique) |
| `Role` | `companyId`, `name`, `permissions`, `isSystem`, `isActive` | `{ companyId, name }` (unique) |
| `User` | `companyId`, `name`, `email`, `passwordHash` (`select: false`), `roleId`, `status` | `email` (unique), `{ companyId, status }`, `{ companyId, roleId }` |
| `RefreshToken` | `companyId`, `userId`, `tokenHash`, `familyId`, `expiresAt`, `revokedAt` | `tokenHash` (unique), `familyId`, TTL `expiresAt` (`expireAfterSeconds: 0`) |
| `Category` | `companyId`, `name`, `slug`, `parentCategoryId`, `isActive` | `{ companyId, slug }` (unique), `{ companyId, name }` (unique) |
| `Product` | `companyId`, `name`, `sku`, `barcode`, `categoryId`, `costPricePaise`, `sellingPricePaise`, `taxRateBps`, `unit`, `minStockLevel`, `reorderQuantity`, `status` | `{ companyId, sku }` (unique), `{ companyId, barcode }` (partial unique when string exists) |
| `Warehouse` | `companyId`, `name`, `code`, `type`, `address`, `isDefault`, `status` | `{ companyId, code }` (unique) |
| `Inventory` | `companyId`, `productId`, `warehouseId`, `quantityOnHand`, `reservedQuantity`, `reorderLevel`, `binLocation` | `{ companyId, productId, warehouseId }` (unique) |
| `StockMovement` | `companyId`, `productId`, `warehouseId`, `movementType`, `quantityDelta`, `balanceBefore`, `balanceAfter`, `referenceType`, `referenceId` | `{ companyId, productId, createdAt }`, `{ companyId, warehouseId, createdAt }` |
| `Supplier` | `companyId`, `name`, `code`, `contactPerson`, `email`, `phone`, `gstin`, `paymentTerms`, `status` | `{ companyId, code }` (unique) |
| `Purchase` | `companyId`, `poNumber`, `supplierId`, `warehouseId`, `items[]`, `subtotalPaise`, `taxPaise`, `discountPaise`, `totalPaise`, `status` | `{ companyId, poNumber }` (unique) |
| `GoodsReceipt` | `companyId`, `grnNumber`, `purchaseId`, `warehouseId`, `items[]`, `supplierBillNumber`, `receivedBy`, `receivedAt` | `{ companyId, grnNumber }` (unique) |
| `Customer` | `companyId`, `name`, `customerCode`, `phone`, `email`, `gstin`, `creditLimitPaise`, `outstandingBalancePaise`, `status` | `{ companyId, customerCode }` (unique) |
| `Order` | `companyId`, `orderNumber`, `source` (`pos`/`sales_order`), `customerId`, `warehouseId`, `items[]`, `totalPaise`, `paidPaise`, `status` | `{ companyId, orderNumber }` (unique) |
| `Invoice` | `companyId`, `invoiceNumber`, `orderId`, `customerId`, `items[]`, `subtotalPaise`, `taxPaise`, `discountPaise`, `totalPaise`, `paidPaise`, `paymentStatus`, `issuedAt` | `{ companyId, invoiceNumber }` (unique) |
| `Payment` | `companyId`, `paymentNumber`, `orderId`, `invoiceId`, `customerId`, `direction` (`inbound`/`outbound`), `method`, `amountPaise`, `status`, `gatewayReference`, `idempotencyKey` | `{ companyId, paymentNumber }` (unique), sparse/scoped idempotency lookup |
| `Expense` | `companyId`, `expenseNumber`, `category`, `title`, `amountPaise`, `expenseDate`, `paymentMethod`, `vendorName`, `attachmentUrl`, `status` | `{ companyId, expenseNumber }` (unique) |
| `Notification` | `companyId`, `userId`, `type`, `severity`, `title`, `message`, `isRead`, `readAt` | `{ companyId, userId, isRead, createdAt }` |
| `AuditLog` | `companyId`, `actorUserId`, `resource`, `action`, `targetId`, `metadata`, `createdAt` | `{ companyId, createdAt }`, `{ companyId, resource, action }` |
| `MarketingCampaign` | `companyId`, `name`, `channel`, `utmCampaign`, `budgetPaise`, `startDate`, `endDate`, `status` | `{ companyId, utmCampaign }` (unique), `{ companyId, status, startDate }`, `{ companyId, channel }` |
| `MarketingAttribution` | `companyId`, `campaignId`, `recordType` (`manual_metric` / `utm_order`), `orderId`, `impressions`, `clicks`, `attributedRevenuePaise`, `spendPaise` | `{ companyId, campaignId, periodStart }`, `{ companyId, orderId }` (partial unique) |
| `BusinessEvent` | `companyId`, `name`, `eventType`, `seasonTag`, `startDate`, `endDate`, `isRecurringAnnual`, `expectedLiftPercent` | `{ companyId, startDate, endDate }`, `{ companyId, seasonTag, isActive }` |
| `ForecastRun` | `companyId`, `forecastType` (`sales`/`products`/`seasonal`), `horizonDays`, `modelVersion`, `modelUsed`, `metricsSummary`, `fallbackUsed` | `{ companyId, forecastType, generatedAt }` |

## 4. Index Synchronization Command

Run the following command in `server/` to ensure MongoDB Atlas / local MongoDB has every schema index built and verify replica-set transaction support:

```bash
cd server
npm run db:indexes
```

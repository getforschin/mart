/* tslint:disable */
/* eslint-disable */
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import type { TsoaRoute } from '@tsoa/runtime';
import {  fetchMiddlewares, ExpressTemplateService } from '@tsoa/runtime';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { WhatsAppController } from './../controllers/WhatsAppController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { SyncController } from './../controllers/SyncController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { SupportController } from './../controllers/SupportController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { StockController } from './../controllers/StockController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { SmsController } from './../controllers/SmsController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { SchemeController } from './../controllers/SchemeController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { SalesController } from './../controllers/SalesController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { ReportController } from './../controllers/ReportController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { ReceiptPrintController } from './../controllers/ReceiptPrintController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { PurchaseController } from './../controllers/PurchaseController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { PosReleaseController } from './../controllers/PosReleaseController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { PartyController } from './../controllers/PartyController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { HealthController } from './../controllers/HealthController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { ExpenseController } from './../controllers/ExpenseController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { EcommerceController } from './../controllers/EcommerceController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { DashboardController } from './../controllers/DashboardController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { CatalogController } from './../controllers/CatalogController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { BarcodeController } from './../controllers/BarcodeController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { AuthController } from './../controllers/AuthController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { AppearanceController } from './../controllers/AppearanceController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { AnalyticsController } from './../controllers/AnalyticsController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { AdminReleaseController } from './../controllers/AdminReleaseController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { AdminImportController } from './../controllers/AdminImportController';
// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
import { AccountController } from './../controllers/AccountController';
import { expressAuthentication } from './../core/security/authentication';
// @ts-ignore - no great way to install types from subpackage
import type { Request as ExRequest, Response as ExResponse, RequestHandler, Router } from 'express';

const expressAuthenticationRecasted = expressAuthentication as (req: ExRequest, securityName: string, scopes?: string[], res?: ExResponse) => Promise<any>;


// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

const models: TsoaRoute.Models = {
    "SmsChannel": {
        "dataType": "refEnum",
        "enums": ["SMS","WHATSAPP"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SmsMessage": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "channel": {"ref":"SmsChannel","required":true},
            "mobile": {"dataType":"string","required":true},
            "message": {"dataType":"string","required":true},
            "status": {"dataType":"string","required":true},
            "templateName": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "purpose": {"dataType":"string","required":true},
            "invoiceId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "broadcastId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "providerMessageId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "errorMessage": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "templateParams": {"dataType":"union","subSchemas":[{"dataType":"array","array":{"dataType":"string"}},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "WhatsAppBroadcast": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "templateName": {"dataType":"string","required":true},
            "templateParams": {"dataType":"union","subSchemas":[{"dataType":"array","array":{"dataType":"string"}},{"dataType":"enum","enums":[null]}],"required":true},
            "status": {"dataType":"string","required":true},
            "totalRecipients": {"dataType":"double","required":true},
            "sentCount": {"dataType":"double","required":true},
            "failedCount": {"dataType":"double","required":true},
            "notes": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "startedAt": {"dataType":"union","subSchemas":[{"dataType":"datetime"},{"dataType":"enum","enums":[null]}],"required":true},
            "completedAt": {"dataType":"union","subSchemas":[{"dataType":"datetime"},{"dataType":"enum","enums":[null]}],"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncResultStatus": {
        "dataType": "refEnum",
        "enums": ["ACCEPTED","DUPLICATE","REJECTED"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncEventResultDto": {
        "dataType": "refObject",
        "properties": {
            "clientEventId": {"dataType":"string","required":true},
            "eventType": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":["ORDER_INVOICE"]},{"dataType":"enum","enums":["WORKFORCE_ATTENDANCE"]},{"dataType":"enum","enums":["CUSTOMER"]},{"dataType":"enum","enums":["SUPPLIER"]},{"dataType":"enum","enums":["PURCHASE"]},{"dataType":"enum","enums":["STOCK_EVENT"]},{"dataType":"enum","enums":["SUPPLIER_PAYMENT"]},{"dataType":"enum","enums":["EXPENSE"]},{"dataType":"enum","enums":["EXPENSE_SCHEDULE"]},{"dataType":"enum","enums":["PRODUCT_DISCARD"]}],"required":true},
            "status": {"ref":"SyncResultStatus","required":true},
            "message": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncPushResponseDto": {
        "dataType": "refObject",
        "properties": {
            "processedCount": {"dataType":"double","required":true},
            "acceptedCount": {"dataType":"double","required":true},
            "duplicateCount": {"dataType":"double","required":true},
            "rejectedCount": {"dataType":"double","required":true},
            "results": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncEventResultDto"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "Record_string.unknown_": {
        "dataType": "refAlias",
        "type": {"dataType":"nestedObjectLiteral","nestedProperties":{},"additionalProperties":{"dataType":"any"},"validators":{}},
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ApiErrorResponse": {
        "dataType": "refObject",
        "properties": {
            "success": {"dataType":"enum","enums":[false],"required":true},
            "errorCode": {"dataType":"string","required":true},
            "message": {"dataType":"string","required":true},
            "details": {"ref":"Record_string.unknown_"},
            "timestamp": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "CustomerPayload": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "name": {"dataType":"string","required":true},
            "phone": {"dataType":"string"},
            "email": {"dataType":"string"},
            "loyaltyId": {"dataType":"string"},
            "billingAddress": {"dataType":"string"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PaymentChannel": {
        "dataType": "refEnum",
        "enums": ["CASH","CARD","UPI","WALLET","CREDIT","MIXED"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "OrderOriginSource": {
        "dataType": "refEnum",
        "enums": ["OFFLINE_POS","WEB_STOREFRONT"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncOrderItemDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "productId": {"dataType":"string","required":true},
            "lotId": {"dataType":"string","required":true},
            "quantity": {"dataType":"double","required":true},
            "unitPrice": {"dataType":"double","required":true},
            "calculatedTax": {"dataType":"double","required":true},
            "netAmount": {"dataType":"double","required":true},
            "barcode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "batchNumber": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "mrp": {"dataType":"double"},
            "discountPercent": {"dataType":"double"},
            "discountAmount": {"dataType":"double"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncOrderInvoiceDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "cashierId": {"dataType":"string","required":true},
            "cashierName": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "customerPayload": {"ref":"CustomerPayload","required":true},
            "invoiceNumber": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "saleType": {"dataType":"string"},
            "status": {"dataType":"string"},
            "customerMobile": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "subtotal": {"dataType":"double","required":true},
            "taxableValue": {"dataType":"double"},
            "taxTotal": {"dataType":"double","required":true},
            "discountTotal": {"dataType":"double","required":true},
            "billDiscountPercent": {"dataType":"double"},
            "redeemAmount": {"dataType":"double"},
            "grossSale": {"dataType":"double"},
            "roundOff": {"dataType":"double"},
            "amountTendered": {"dataType":"double"},
            "changeDue": {"dataType":"double"},
            "returnOfInvoiceId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "finalPayable": {"dataType":"double","required":true},
            "paymentChannel": {"ref":"PaymentChannel","required":true},
            "originSource": {"ref":"OrderOriginSource","required":true},
            "createdAt": {"dataType":"string","required":true},
            "syncClientEventId": {"dataType":"string"},
            "amendVersion": {"dataType":"double"},
            "isAmend": {"dataType":"boolean"},
            "items": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncOrderItemDto"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncAttendanceDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "userId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "clockIn": {"dataType":"string","required":true},
            "clockOut": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "biometricSignatureHash": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncCustomerDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "name": {"dataType":"string","required":true},
            "mobile": {"dataType":"string","required":true},
            "email": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "address": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "city": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "state": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "pincode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "previousDue": {"dataType":"double"},
            "membershipCard": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "loyaltyPoints": {"dataType":"double"},
            "whatsappOptIn": {"dataType":"boolean"},
            "updatedAt": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncSupplierDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "name": {"dataType":"string","required":true},
            "mobile": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "email": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "gstin": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "outstandingDue": {"dataType":"double"},
            "updatedAt": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncPurchaseItemDto": {
        "dataType": "refObject",
        "properties": {
            "productId": {"dataType":"string"},
            "productName": {"dataType":"string","required":true},
            "barcode": {"dataType":"string"},
            "sku": {"dataType":"string"},
            "quantity": {"dataType":"double","required":true},
            "purchaseRate": {"dataType":"double","required":true},
            "mrp": {"dataType":"double","required":true},
            "saleRate": {"dataType":"double","required":true},
            "gstPercent": {"dataType":"double"},
            "lotId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "isNewProduct": {"dataType":"boolean"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncPurchaseDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "supplierId": {"dataType":"string","required":true},
            "invoiceNumber": {"dataType":"string"},
            "invoiceDate": {"dataType":"string","required":true},
            "gstMode": {"dataType":"string"},
            "remark": {"dataType":"string"},
            "status": {"dataType":"string"},
            "otherCharges": {"dataType":"double"},
            "paidAmount": {"dataType":"double"},
            "paymentMode": {"dataType":"string"},
            "items": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncPurchaseItemDto"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncSupplierPaymentDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "supplierId": {"dataType":"string","required":true},
            "amount": {"dataType":"double","required":true},
            "paymentMode": {"dataType":"string","required":true},
            "entryDate": {"dataType":"string","required":true},
            "remark": {"dataType":"string"},
            "referenceNo": {"dataType":"string"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncExpenseDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string"},
            "expenseDate": {"dataType":"string","required":true},
            "amount": {"dataType":"double","required":true},
            "purpose": {"dataType":"string","required":true},
            "category": {"dataType":"string"},
            "paymentMode": {"dataType":"string"},
            "payee": {"dataType":"string"},
            "notes": {"dataType":"string"},
            "scheduleId": {"dataType":"string"},
            "periodKey": {"dataType":"string"},
            "isRecurringGenerated": {"dataType":"boolean"},
            "createdBy": {"dataType":"string"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncExpenseScheduleDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string"},
            "purpose": {"dataType":"string","required":true},
            "amount": {"dataType":"double","required":true},
            "dayOfMonth": {"dataType":"double","required":true},
            "category": {"dataType":"string"},
            "paymentMode": {"dataType":"string"},
            "payee": {"dataType":"string"},
            "notes": {"dataType":"string"},
            "isActive": {"dataType":"boolean"},
            "startMonth": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "endMonth": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncStockEventDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "eventType": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":["DUMP"]},{"dataType":"enum","enums":["CORRECTION"]},{"dataType":"enum","enums":["TRANSFER"]}],"required":true},
            "productId": {"dataType":"string","required":true},
            "lotId": {"dataType":"string","required":true},
            "quantity": {"dataType":"double","required":true},
            "newQuantity": {"dataType":"double"},
            "toFacilityId": {"dataType":"string"},
            "remark": {"dataType":"string"},
            "createdAt": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncProductDiscardDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "productId": {"dataType":"string","required":true},
            "action": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":["DISCARD"]},{"dataType":"enum","enums":["RESTORE"]}],"required":true},
            "reason": {"dataType":"string"},
            "createdAt": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncPushRequestDto": {
        "dataType": "refObject",
        "properties": {
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "deviceId": {"dataType":"string","required":true},
            "invoices": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncOrderInvoiceDto"}},
            "attendanceRecords": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncAttendanceDto"}},
            "customers": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncCustomerDto"}},
            "suppliers": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncSupplierDto"}},
            "purchases": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncPurchaseDto"}},
            "supplierPayments": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncSupplierPaymentDto"}},
            "expenses": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncExpenseDto"}},
            "expenseSchedules": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncExpenseScheduleDto"}},
            "stockEvents": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncStockEventDto"}},
            "productDiscards": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncProductDiscardDto"}},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncPullCustomerDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "name": {"dataType":"string","required":true},
            "mobile": {"dataType":"string","required":true},
            "email": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "address": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "city": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "state": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "pincode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "previousDue": {"dataType":"double","required":true},
            "membershipCard": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "loyaltyPoints": {"dataType":"double","required":true},
            "whatsappOptIn": {"dataType":"boolean","required":true},
            "updatedAt": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncPullSupplierDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "name": {"dataType":"string","required":true},
            "mobile": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "email": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "gstin": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "outstandingDue": {"dataType":"double","required":true},
            "updatedAt": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncPullLotDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "productId": {"dataType":"string","required":true},
            "productName": {"dataType":"string","required":true},
            "productSku": {"dataType":"string","required":true},
            "baseBarcode": {"dataType":"string","required":true},
            "company": {"dataType":"string","required":true},
            "size": {"dataType":"string","required":true},
            "color": {"dataType":"string","required":true},
            "hsnCode": {"dataType":"string","required":true},
            "batchNumber": {"dataType":"string","required":true},
            "costPrice": {"dataType":"double","required":true},
            "mrp": {"dataType":"double","required":true},
            "saleRate": {"dataType":"double","required":true},
            "manufactureDate": {"dataType":"string","required":true},
            "expiryDate": {"dataType":"string","required":true},
            "lotBarcode": {"dataType":"string","required":true},
            "quantityOnHand": {"dataType":"double","required":true},
            "aisleShelfLocation": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "facilityId": {"dataType":"string","required":true},
            "updatedAt": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncPullProductDiscardDto": {
        "dataType": "refObject",
        "properties": {
            "productId": {"dataType":"string","required":true},
            "productName": {"dataType":"string","required":true},
            "productSku": {"dataType":"string","required":true},
            "baseBarcode": {"dataType":"string","required":true},
            "isDiscarded": {"dataType":"boolean","required":true},
            "discardedAt": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "discardReason": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "updatedAt": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncPullResponseDto": {
        "dataType": "refObject",
        "properties": {
            "pulledAt": {"dataType":"string","required":true},
            "customers": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncPullCustomerDto"},"required":true},
            "suppliers": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncPullSupplierDto"}},
            "lots": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncPullLotDto"},"required":true},
            "productDiscards": {"dataType":"array","array":{"dataType":"refObject","ref":"SyncPullProductDiscardDto"}},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SyncPullRequestDto": {
        "dataType": "refObject",
        "properties": {
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "deviceId": {"dataType":"string","required":true},
            "since": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SupportMessageDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "ticketId": {"dataType":"string","required":true},
            "authorUserId": {"dataType":"string","required":true},
            "authorName": {"dataType":"string","required":true},
            "authorRole": {"dataType":"string","required":true},
            "body": {"dataType":"string","required":true},
            "isInternal": {"dataType":"boolean","required":true},
            "createdAt": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SupportTicketCategory": {
        "dataType": "refEnum",
        "enums": ["SUGGESTION","BUG","FEATURE","COMPLAINT","OTHER"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SupportTicketPriority": {
        "dataType": "refEnum",
        "enums": ["LOW","NORMAL","HIGH","URGENT"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SupportTicketStatus": {
        "dataType": "refEnum",
        "enums": ["OPEN","IN_PROGRESS","WAITING_ON_CLIENT","RESOLVED","CLOSED"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SupportTicketDetailDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "tenantName": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "category": {"ref":"SupportTicketCategory","required":true},
            "priority": {"ref":"SupportTicketPriority","required":true},
            "status": {"ref":"SupportTicketStatus","required":true},
            "subject": {"dataType":"string","required":true},
            "createdByUserId": {"dataType":"string","required":true},
            "createdByName": {"dataType":"string","required":true},
            "createdByRole": {"dataType":"string","required":true},
            "assigneeUserId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "assigneeName": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "closedAt": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "closedByUserId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "closeNote": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "lastActivityAt": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"string","required":true},
            "updatedAt": {"dataType":"string","required":true},
            "messageCount": {"dataType":"double"},
            "messages": {"dataType":"array","array":{"dataType":"refObject","ref":"SupportMessageDto"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "CreateTicketBody": {
        "dataType": "refObject",
        "properties": {
            "category": {"ref":"SupportTicketCategory","required":true},
            "priority": {"ref":"SupportTicketPriority"},
            "subject": {"dataType":"string","required":true},
            "body": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SupportTicketDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "tenantName": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "category": {"ref":"SupportTicketCategory","required":true},
            "priority": {"ref":"SupportTicketPriority","required":true},
            "status": {"ref":"SupportTicketStatus","required":true},
            "subject": {"dataType":"string","required":true},
            "createdByUserId": {"dataType":"string","required":true},
            "createdByName": {"dataType":"string","required":true},
            "createdByRole": {"dataType":"string","required":true},
            "assigneeUserId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "assigneeName": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "closedAt": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "closedByUserId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "closeNote": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "lastActivityAt": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"string","required":true},
            "updatedAt": {"dataType":"string","required":true},
            "messageCount": {"dataType":"double"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ReplyBody": {
        "dataType": "refObject",
        "properties": {
            "body": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "UpdateStatusBody": {
        "dataType": "refObject",
        "properties": {
            "status": {"ref":"SupportTicketStatus","required":true},
            "closeNote": {"dataType":"string"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SupportStatsDto": {
        "dataType": "refObject",
        "properties": {
            "open": {"dataType":"double","required":true},
            "inProgress": {"dataType":"double","required":true},
            "waitingOnClient": {"dataType":"double","required":true},
            "resolved": {"dataType":"double","required":true},
            "closed": {"dataType":"double","required":true},
            "total": {"dataType":"double","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "StockMovementType": {
        "dataType": "refEnum",
        "enums": ["DUMP","AUDIT","CONVERSION","CORRECTION","TRANSFER_OUT","TRANSFER_IN","PURCHASE","SALE","RETURN"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "StockMovement": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "productId": {"dataType":"string","required":true},
            "lotId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "movementType": {"ref":"StockMovementType","required":true},
            "quantity": {"dataType":"double","required":true},
            "remark": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "referenceId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "StocktakeStatus": {
        "dataType": "refEnum",
        "enums": ["IN_PROGRESS","COMMITTED","CANCELLED"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "StocktakeSession": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "startedBy": {"dataType":"string","required":true},
            "status": {"ref":"StocktakeStatus","required":true},
            "remark": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "committedAt": {"dataType":"union","subSchemas":[{"dataType":"datetime"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "lines": {"dataType":"array","array":{"dataType":"refObject","ref":"StocktakeLine"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "StocktakeLine": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "sessionId": {"dataType":"string","required":true},
            "productId": {"dataType":"string","required":true},
            "lotId": {"dataType":"string","required":true},
            "expectedQty": {"dataType":"double","required":true},
            "countedQty": {"dataType":"union","subSchemas":[{"dataType":"double"},{"dataType":"enum","enums":[null]}],"required":true},
            "remark": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "session": {"ref":"StocktakeSession","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "TransferStatus": {
        "dataType": "refEnum",
        "enums": ["PENDING","IN_TRANSIT","RECEIVED","CANCELLED"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "StockTransfer": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "fromFacilityId": {"dataType":"string","required":true},
            "toFacilityId": {"dataType":"string","required":true},
            "productId": {"dataType":"string","required":true},
            "lotId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "quantity": {"dataType":"double","required":true},
            "status": {"ref":"TransferStatus","required":true},
            "transportDetail": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "remark": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PackingOrderStatus": {
        "dataType": "refEnum",
        "enums": ["COMPLETED","CANCELLED"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PackingLineDirection": {
        "dataType": "refEnum",
        "enums": ["IN","OUT"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PackingOrder": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "bulkProductId": {"dataType":"string","required":true},
            "status": {"ref":"PackingOrderStatus","required":true},
            "totalBulkConsumed": {"dataType":"double","required":true},
            "remark": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdBy": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "lines": {"dataType":"array","array":{"dataType":"refObject","ref":"PackingOrderLine"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PackingOrderLine": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "packingOrderId": {"dataType":"string","required":true},
            "direction": {"ref":"PackingLineDirection","required":true},
            "productId": {"dataType":"string","required":true},
            "lotId": {"dataType":"string","required":true},
            "quantity": {"dataType":"double","required":true},
            "unitCost": {"dataType":"double","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "packingOrder": {"ref":"PackingOrder","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SchemeType": {
        "dataType": "refEnum",
        "enums": ["FREE_ITEM","DISCOUNT_ITEM","BILL_DISCOUNT","PERCENT_OFF"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "Scheme": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "name": {"dataType":"string","required":true},
            "schemeType": {"ref":"SchemeType","required":true},
            "description": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "buyQuantity": {"dataType":"double","required":true},
            "getQuantity": {"dataType":"double","required":true},
            "discountPercent": {"dataType":"double","required":true},
            "minBillAmount": {"dataType":"double","required":true},
            "startDate": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "endDate": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "isActive": {"dataType":"boolean","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SchemeBody": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string"},
            "name": {"dataType":"string","required":true},
            "schemeType": {"ref":"SchemeType","required":true},
            "description": {"dataType":"string"},
            "buyQuantity": {"dataType":"double"},
            "getQuantity": {"dataType":"double"},
            "discountPercent": {"dataType":"double"},
            "minBillAmount": {"dataType":"double"},
            "startDate": {"dataType":"string"},
            "endDate": {"dataType":"string"},
            "isActive": {"dataType":"boolean"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "TenantStatus": {
        "dataType": "refEnum",
        "enums": ["ACTIVE","SUSPENDED","PROVISIONING","DECOMMISSIONED"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "TenantThemeVariables": {
        "dataType": "refObject",
        "properties": {
            "primaryColor": {"dataType":"string","required":true},
            "secondaryColor": {"dataType":"string","required":true},
            "accentColor": {"dataType":"string","required":true},
            "logoUrl": {"dataType":"string","required":true},
            "fontFamily": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "TenantTaxParameters": {
        "dataType": "refObject",
        "properties": {
            "regionCode": {"dataType":"string","required":true},
            "standardVatRate": {"dataType":"double","required":true},
            "reducedVatRate": {"dataType":"double","required":true},
            "gstRate": {"dataType":"double","required":true},
            "pricesIncludeTax": {"dataType":"boolean","required":true},
            "currencyCode": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "TenantFeatureFlags": {
        "dataType": "refObject",
        "properties": {
            "enableLotTracking": {"dataType":"boolean","required":true},
            "enableOfflinePos": {"dataType":"boolean","required":true},
            "enableWebStorefront": {"dataType":"boolean","required":true},
            "enableExpiryAlerts": {"dataType":"boolean","required":true},
            "enableBiometricAttendance": {"dataType":"boolean","required":true},
            "enableMultiMrpSelection": {"dataType":"boolean","required":true},
            "enableWhatsApp": {"dataType":"boolean"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "TenantWhatsAppSettings": {
        "dataType": "refObject",
        "properties": {
            "invoiceEnabled": {"dataType":"boolean"},
            "invoiceTemplateName": {"dataType":"string"},
            "marketingTemplateName": {"dataType":"string"},
            "shopDisplayName": {"dataType":"string"},
            "requireOptInForInvoice": {"dataType":"boolean"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "TenantReceiptShopProfile": {
        "dataType": "refObject",
        "properties": {
            "legalName": {"dataType":"string"},
            "addressLines": {"dataType":"array","array":{"dataType":"string"}},
            "phone": {"dataType":"string"},
            "gstin": {"dataType":"string"},
            "fssai": {"dataType":"string"},
            "upiId": {"dataType":"string"},
            "footerLines": {"dataType":"array","array":{"dataType":"string"}},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "TenantReceiptPrintSettings": {
        "dataType": "refObject",
        "properties": {
            "paperWidthMm": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":[58]},{"dataType":"enum","enums":[80]}]},
            "templateId": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":["gst-classic"]},{"dataType":"enum","enums":["compact-58"]},{"dataType":"enum","enums":["upi-fast-pay"]}]},
            "shopProfile": {"ref":"TenantReceiptShopProfile"},
            "updatedAt": {"dataType":"string"},
            "updatedByUserId": {"dataType":"string"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "TenantAppearanceSettings": {
        "dataType": "refObject",
        "properties": {
            "colorScheme": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":["light"]},{"dataType":"enum","enums":["dark"]}]},
            "updatedAt": {"dataType":"string"},
            "updatedByUserId": {"dataType":"string"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "TenantMetadataSchema": {
        "dataType": "refObject",
        "properties": {
            "theme": {"ref":"TenantThemeVariables","required":true},
            "taxParameters": {"ref":"TenantTaxParameters","required":true},
            "featureFlags": {"ref":"TenantFeatureFlags","required":true},
            "customDomain": {"dataType":"string"},
            "supportEmail": {"dataType":"string"},
            "whatsapp": {"ref":"TenantWhatsAppSettings"},
            "receiptPrint": {"ref":"TenantReceiptPrintSettings"},
            "appearance": {"ref":"TenantAppearanceSettings"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "UserRole": {
        "dataType": "refEnum",
        "enums": ["SUPERADMIN","MART_ADMIN","STORE_MANAGER","CASHIER","DELIVERY_AGENT","SALESMAN","CUSTOMER"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "Tenant": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "name": {"dataType":"string","required":true},
            "subdomain": {"dataType":"string","required":true},
            "status": {"ref":"TenantStatus","required":true},
            "metadata": {"ref":"TenantMetadataSchema","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "users": {"dataType":"array","array":{"dataType":"refObject","ref":"User"},"required":true},
            "facilities": {"dataType":"array","array":{"dataType":"refObject","ref":"Facility"},"required":true},
            "products": {"dataType":"array","array":{"dataType":"refObject","ref":"Product"},"required":true},
            "orders": {"dataType":"array","array":{"dataType":"refObject","ref":"OrderInvoice"},"required":true},
            "attendanceRecords": {"dataType":"array","array":{"dataType":"refObject","ref":"WorkforceAttendance"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "OrderInvoice": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "cashierId": {"dataType":"string","required":true},
            "customerPayload": {"ref":"CustomerPayload","required":true},
            "subtotal": {"dataType":"double","required":true},
            "taxTotal": {"dataType":"double","required":true},
            "discountTotal": {"dataType":"double","required":true},
            "invoiceNumber": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "saleType": {"dataType":"string","required":true},
            "status": {"dataType":"string","required":true},
            "customerMobile": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "taxableValue": {"dataType":"double","required":true},
            "redeemAmount": {"dataType":"double","required":true},
            "grossSale": {"dataType":"double","required":true},
            "roundOff": {"dataType":"double","required":true},
            "couponCode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "billDiscountPercent": {"dataType":"double","required":true},
            "amountTendered": {"dataType":"double","required":true},
            "changeDue": {"dataType":"double","required":true},
            "returnOfInvoiceId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "cashierName": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "finalPayable": {"dataType":"double","required":true},
            "paymentChannel": {"ref":"PaymentChannel","required":true},
            "originSource": {"ref":"OrderOriginSource","required":true},
            "isSynced": {"dataType":"boolean","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "tenant": {"ref":"Tenant","required":true},
            "facility": {"ref":"Facility","required":true},
            "cashier": {"ref":"User","required":true},
            "items": {"dataType":"array","array":{"dataType":"refObject","ref":"OrderItem"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "User": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "email": {"dataType":"string","required":true},
            "username": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "fullName": {"dataType":"string","required":true},
            "mobile": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "passwordHash": {"dataType":"string","required":true},
            "role": {"ref":"UserRole","required":true},
            "isActive": {"dataType":"boolean","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "tenant": {"ref":"Tenant","required":true},
            "processedOrders": {"dataType":"array","array":{"dataType":"refObject","ref":"OrderInvoice"},"required":true},
            "attendanceRecords": {"dataType":"array","array":{"dataType":"refObject","ref":"WorkforceAttendance"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "FacilityType": {
        "dataType": "refEnum",
        "enums": ["WAREHOUSE","RETAIL_STORE"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "GeoCoordinates": {
        "dataType": "refObject",
        "properties": {
            "latitude": {"dataType":"double","required":true},
            "longitude": {"dataType":"double","required":true},
            "altitudeMeters": {"dataType":"double"},
            "accuracyMeters": {"dataType":"double"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ProductKind": {
        "dataType": "refEnum",
        "enums": ["STANDARD","BULK","PACK"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ProductLot": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "productId": {"dataType":"string","required":true},
            "batchNumber": {"dataType":"string","required":true},
            "costPrice": {"dataType":"double","required":true},
            "mrp": {"dataType":"double","required":true},
            "manufactureDate": {"dataType":"datetime","required":true},
            "expiryDate": {"dataType":"datetime","required":true},
            "lotBarcode": {"dataType":"string","required":true},
            "isActive": {"dataType":"boolean","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "product": {"ref":"Product","required":true},
            "inventoryStocks": {"dataType":"array","array":{"dataType":"refObject","ref":"LotInventoryStock"},"required":true},
            "orderItems": {"dataType":"array","array":{"dataType":"refObject","ref":"OrderItem"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "Product": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "sku": {"dataType":"string","required":true},
            "baseBarcode": {"dataType":"string","required":true},
            "name": {"dataType":"string","required":true},
            "productKind": {"ref":"ProductKind","required":true},
            "packInputProductId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "packInputQtyPerOutput": {"dataType":"union","subSchemas":[{"dataType":"double"},{"dataType":"enum","enums":[null]}],"required":true},
            "packWastagePercent": {"dataType":"double","required":true},
            "company": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "size": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "color": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "hsnCode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "category": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "brand": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "subCategory": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "unit": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "gstPercent": {"dataType":"double","required":true},
            "saleRate": {"dataType":"double","required":true},
            "mrp": {"dataType":"double","required":true},
            "purchaseRate": {"dataType":"double","required":true},
            "minStock": {"dataType":"double","required":true},
            "maxStock": {"dataType":"double","required":true},
            "description": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "imageUrl": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "showOnEcommerce": {"dataType":"boolean","required":true},
            "isActive": {"dataType":"boolean","required":true},
            "discardedAt": {"dataType":"union","subSchemas":[{"dataType":"datetime"},{"dataType":"enum","enums":[null]}],"required":true},
            "discardReason": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "tenant": {"ref":"Tenant","required":true},
            "lots": {"dataType":"array","array":{"dataType":"refObject","ref":"ProductLot"},"required":true},
            "orderItems": {"dataType":"array","array":{"dataType":"refObject","ref":"OrderItem"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "OrderItem": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "orderId": {"dataType":"string","required":true},
            "productId": {"dataType":"string","required":true},
            "lotId": {"dataType":"string","required":true},
            "quantity": {"dataType":"double","required":true},
            "unitPrice": {"dataType":"double","required":true},
            "barcode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "batchNumber": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "mrp": {"dataType":"double","required":true},
            "discountPercent": {"dataType":"double","required":true},
            "discountAmount": {"dataType":"double","required":true},
            "calculatedTax": {"dataType":"double","required":true},
            "netAmount": {"dataType":"double","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "order": {"ref":"OrderInvoice","required":true},
            "product": {"ref":"Product","required":true},
            "lot": {"ref":"ProductLot","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "LotInventoryStock": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "lotId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "quantityOnHand": {"dataType":"double","required":true},
            "aisleShelfLocation": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "lot": {"ref":"ProductLot","required":true},
            "facility": {"ref":"Facility","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "Facility": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "type": {"ref":"FacilityType","required":true},
            "name": {"dataType":"string","required":true},
            "shortcut": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "state": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "gstin": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "mobile": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "registerType": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "geoCoordinates": {"ref":"GeoCoordinates","required":true},
            "isActive": {"dataType":"boolean","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "tenant": {"ref":"Tenant","required":true},
            "lotStocks": {"dataType":"array","array":{"dataType":"refObject","ref":"LotInventoryStock"},"required":true},
            "orders": {"dataType":"array","array":{"dataType":"refObject","ref":"OrderInvoice"},"required":true},
            "attendanceRecords": {"dataType":"array","array":{"dataType":"refObject","ref":"WorkforceAttendance"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "WorkforceAttendance": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "userId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "clockIn": {"dataType":"datetime","required":true},
            "clockOut": {"dataType":"union","subSchemas":[{"dataType":"datetime"},{"dataType":"enum","enums":[null]}],"required":true},
            "biometricSignatureHash": {"dataType":"string","required":true},
            "isSynced": {"dataType":"boolean","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "tenant": {"ref":"Tenant","required":true},
            "user": {"ref":"User","required":true},
            "facility": {"ref":"Facility","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SaleBody": {
        "dataType": "refObject",
        "properties": {
            "facilityId": {"dataType":"string","required":true},
            "cashierId": {"dataType":"string","required":true},
            "customerMobile": {"dataType":"string"},
            "customerName": {"dataType":"string"},
            "customerId": {"dataType":"string"},
            "paymentChannel": {"ref":"PaymentChannel","required":true},
            "originSource": {"ref":"OrderOriginSource","required":true},
            "discountTotal": {"dataType":"double"},
            "saleType": {"dataType":"string"},
            "returnOfInvoiceId": {"dataType":"string"},
            "amountTendered": {"dataType":"double"},
            "items": {"dataType":"array","array":{"dataType":"nestedObjectLiteral","nestedProperties":{"discountAmount":{"dataType":"double"},"discountPercent":{"dataType":"double"},"mrp":{"dataType":"double"},"unitPrice":{"dataType":"double","required":true},"quantity":{"dataType":"double","required":true},"lotId":{"dataType":"string","required":true},"productId":{"dataType":"string","required":true}}},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "AmendSaleBody": {
        "dataType": "refObject",
        "properties": {
            "facilityId": {"dataType":"string","required":true},
            "saleType": {"dataType":"string"},
            "paymentChannel": {"ref":"PaymentChannel","required":true},
            "customerMobile": {"dataType":"string"},
            "customerName": {"dataType":"string"},
            "customerId": {"dataType":"string"},
            "discountTotal": {"dataType":"double"},
            "billDiscountPercent": {"dataType":"double"},
            "roundOff": {"dataType":"double"},
            "amountTendered": {"dataType":"double"},
            "remark": {"dataType":"string"},
            "items": {"dataType":"array","array":{"dataType":"nestedObjectLiteral","nestedProperties":{"batchNumber":{"dataType":"string"},"barcode":{"dataType":"string"},"discountAmount":{"dataType":"double"},"discountPercent":{"dataType":"double"},"mrp":{"dataType":"double"},"unitPrice":{"dataType":"double","required":true},"quantity":{"dataType":"double","required":true},"lotId":{"dataType":"string","required":true},"productId":{"dataType":"string","required":true},"id":{"dataType":"string"}}},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ReceiptTemplateId": {
        "dataType": "refAlias",
        "type": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":["gst-classic"]},{"dataType":"enum","enums":["compact-58"]},{"dataType":"enum","enums":["upi-fast-pay"]}],"validators":{}},
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ReceiptPaperWidthMm": {
        "dataType": "refAlias",
        "type": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":[58]},{"dataType":"enum","enums":[80]}],"validators":{}},
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ReceiptTemplateMetaDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"ref":"ReceiptTemplateId","required":true},
            "name": {"dataType":"string","required":true},
            "description": {"dataType":"string","required":true},
            "recommendedWidthMm": {"dataType":"array","array":{"dataType":"refAlias","ref":"ReceiptPaperWidthMm"},"required":true},
            "requiresUpi": {"dataType":"boolean","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ReceiptShopProfileDto": {
        "dataType": "refObject",
        "properties": {
            "legalName": {"dataType":"string","required":true},
            "addressLines": {"dataType":"array","array":{"dataType":"string"},"required":true},
            "phone": {"dataType":"string","required":true},
            "gstin": {"dataType":"string","required":true},
            "fssai": {"dataType":"string","required":true},
            "upiId": {"dataType":"string","required":true},
            "footerLines": {"dataType":"array","array":{"dataType":"string"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ReceiptPrintSettingsDto": {
        "dataType": "refObject",
        "properties": {
            "paperWidthMm": {"ref":"ReceiptPaperWidthMm","required":true},
            "templateId": {"ref":"ReceiptTemplateId","required":true},
            "shopProfile": {"ref":"ReceiptShopProfileDto","required":true},
            "updatedAt": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "updatedByUserId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "Partial_ReceiptShopProfileDto_": {
        "dataType": "refAlias",
        "type": {"dataType":"nestedObjectLiteral","nestedProperties":{"legalName":{"dataType":"string"},"addressLines":{"dataType":"array","array":{"dataType":"string"}},"phone":{"dataType":"string"},"gstin":{"dataType":"string"},"fssai":{"dataType":"string"},"upiId":{"dataType":"string"},"footerLines":{"dataType":"array","array":{"dataType":"string"}}},"validators":{}},
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "UpdateReceiptPrintBody": {
        "dataType": "refObject",
        "properties": {
            "paperWidthMm": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":[58]},{"dataType":"enum","enums":[80]}]},
            "templateId": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":["gst-classic"]},{"dataType":"enum","enums":["compact-58"]},{"dataType":"enum","enums":["upi-fast-pay"]}]},
            "shopProfile": {"ref":"Partial_ReceiptShopProfileDto_"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "GstMode": {
        "dataType": "refEnum",
        "enums": ["NON_GST","EXCLUSIVE","INCLUSIVE"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PurchaseStatus": {
        "dataType": "refEnum",
        "enums": ["DRAFT","COMPLETED","RETURNED","CANCELLED"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PurchasePaymentStatus": {
        "dataType": "refEnum",
        "enums": ["UNPAID","PARTIAL","PAID"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "Purchase": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "supplierId": {"dataType":"string","required":true},
            "invoiceNumber": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "invoiceDate": {"dataType":"string","required":true},
            "gstMode": {"ref":"GstMode","required":true},
            "status": {"ref":"PurchaseStatus","required":true},
            "remark": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "subtotal": {"dataType":"double","required":true},
            "taxTotal": {"dataType":"double","required":true},
            "otherCharges": {"dataType":"double","required":true},
            "grandTotal": {"dataType":"double","required":true},
            "paidAmount": {"dataType":"double","required":true},
            "dueAmount": {"dataType":"double","required":true},
            "paymentStatus": {"ref":"PurchasePaymentStatus","required":true},
            "paymentMode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "items": {"dataType":"array","array":{"dataType":"refObject","ref":"PurchaseItem"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PurchaseItem": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "purchaseId": {"dataType":"string","required":true},
            "productId": {"dataType":"string","required":true},
            "lotId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "productName": {"dataType":"string","required":true},
            "barcode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "quantity": {"dataType":"double","required":true},
            "purchaseRate": {"dataType":"double","required":true},
            "mrp": {"dataType":"double","required":true},
            "saleRate": {"dataType":"double","required":true},
            "gstPercent": {"dataType":"double","required":true},
            "lineTotal": {"dataType":"double","required":true},
            "purchase": {"ref":"Purchase","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PurchaseItemBody": {
        "dataType": "refObject",
        "properties": {
            "productId": {"dataType":"string"},
            "productName": {"dataType":"string","required":true},
            "barcode": {"dataType":"string"},
            "sku": {"dataType":"string"},
            "brand": {"dataType":"string"},
            "category": {"dataType":"string"},
            "hsnCode": {"dataType":"string"},
            "quantity": {"dataType":"double","required":true},
            "purchaseRate": {"dataType":"double","required":true},
            "mrp": {"dataType":"double","required":true},
            "saleRate": {"dataType":"double","required":true},
            "gstPercent": {"dataType":"double"},
            "isNewProduct": {"dataType":"boolean"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PurchaseBody": {
        "dataType": "refObject",
        "properties": {
            "facilityId": {"dataType":"string","required":true},
            "supplierId": {"dataType":"string","required":true},
            "invoiceNumber": {"dataType":"string"},
            "invoiceDate": {"dataType":"string","required":true},
            "gstMode": {"ref":"GstMode"},
            "remark": {"dataType":"string"},
            "status": {"ref":"PurchaseStatus"},
            "otherCharges": {"dataType":"double"},
            "paidAmount": {"dataType":"double"},
            "paymentMode": {"dataType":"string"},
            "items": {"dataType":"array","array":{"dataType":"refObject","ref":"PurchaseItemBody"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PurchaseReturnBody": {
        "dataType": "refObject",
        "properties": {
            "facilityId": {"dataType":"string","required":true},
            "supplierId": {"dataType":"string","required":true},
            "debitNoteNumber": {"dataType":"string"},
            "returnDate": {"dataType":"string","required":true},
            "remark": {"dataType":"string"},
            "items": {"dataType":"array","array":{"dataType":"refObject","ref":"PurchaseItemBody"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PurchaseUpdateBody": {
        "dataType": "refObject",
        "properties": {
            "facilityId": {"dataType":"string"},
            "supplierId": {"dataType":"string"},
            "invoiceNumber": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "invoiceDate": {"dataType":"string"},
            "remark": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "paidAmount": {"dataType":"double"},
            "paymentMode": {"dataType":"string"},
            "items": {"dataType":"array","array":{"dataType":"refObject","ref":"PurchaseItemBody"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PosReleaseDownloads": {
        "dataType": "refObject",
        "properties": {
            "setupExe": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "portableExe": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "pdfGuide": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "featuresPdf": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "readme": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "latestYml": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PosReleaseHistoryEntry": {
        "dataType": "refObject",
        "properties": {
            "version": {"dataType":"string","required":true},
            "buildDate": {"dataType":"string","required":true},
            "changelog": {"dataType":"array","array":{"dataType":"string"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PosReleaseLatestResponse": {
        "dataType": "refObject",
        "properties": {
            "version": {"dataType":"string","required":true},
            "buildDate": {"dataType":"string","required":true},
            "productName": {"dataType":"string","required":true},
            "changelog": {"dataType":"array","array":{"dataType":"string"},"required":true},
            "comingSoon": {"dataType":"array","array":{"dataType":"string"},"required":true},
            "minSupportedVersion": {"dataType":"string","required":true},
            "mandatory": {"dataType":"boolean","required":true},
            "downloads": {"ref":"PosReleaseDownloads","required":true},
            "history": {"dataType":"array","array":{"dataType":"refObject","ref":"PosReleaseHistoryEntry"},"required":true},
            "publishedAt": {"dataType":"string","required":true},
            "baseUrl": {"dataType":"string","required":true},
            "otaFeedUrl": {"dataType":"string","required":true},
            "notes": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "Customer": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "name": {"dataType":"string","required":true},
            "mobile": {"dataType":"string","required":true},
            "email": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "address": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "city": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "state": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "pincode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "gstin": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "membershipCard": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "discountPercent": {"dataType":"double","required":true},
            "priceType": {"dataType":"string","required":true},
            "outstandingDue": {"dataType":"double","required":true},
            "creditLimit": {"dataType":"double","required":true},
            "passwordHash": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "isActive": {"dataType":"boolean","required":true},
            "whatsappOptIn": {"dataType":"boolean","required":true},
            "whatsappOptInAt": {"dataType":"union","subSchemas":[{"dataType":"datetime"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "CustomerBody": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string"},
            "name": {"dataType":"string","required":true},
            "mobile": {"dataType":"string","required":true},
            "email": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "address": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "city": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "state": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "pincode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "gstin": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "membershipCard": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "discountPercent": {"dataType":"double"},
            "priceType": {"dataType":"string"},
            "creditLimit": {"dataType":"double"},
            "isActive": {"dataType":"boolean"},
            "whatsappOptIn": {"dataType":"boolean"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "Supplier": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "name": {"dataType":"string","required":true},
            "mobile": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "email": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "address": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "state": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "gstin": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "outstandingDue": {"dataType":"double","required":true},
            "isActive": {"dataType":"boolean","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "SupplierBody": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string"},
            "name": {"dataType":"string","required":true},
            "mobile": {"dataType":"string"},
            "email": {"dataType":"string"},
            "address": {"dataType":"string"},
            "state": {"dataType":"string"},
            "gstin": {"dataType":"string"},
            "isActive": {"dataType":"boolean"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "AccountEntryType": {
        "dataType": "refEnum",
        "enums": ["PAYMENT","RECEIPT","JOURNAL","CONTRA","BILL"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PartyType": {
        "dataType": "refEnum",
        "enums": ["SUPPLIER","CUSTOMER","EMPLOYEE"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "AccountEntry": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "entryType": {"ref":"AccountEntryType","required":true},
            "accountHeadId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "partyType": {"dataType":"union","subSchemas":[{"ref":"PartyType"},{"dataType":"enum","enums":[null]}],"required":true},
            "partyId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "partyName": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "entryDate": {"dataType":"string","required":true},
            "amount": {"dataType":"double","required":true},
            "paymentMode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "narration": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "referenceNo": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "HealthCheckDto": {
        "dataType": "refObject",
        "properties": {
            "status": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":["healthy"]},{"dataType":"enum","enums":["degraded"]},{"dataType":"enum","enums":["unhealthy"]}],"required":true},
            "database": {"dataType":"boolean","required":true},
            "redis": {"dataType":"boolean","required":true},
            "uptimeSeconds": {"dataType":"double","required":true},
            "version": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ExpenseCategory": {
        "dataType": "refEnum",
        "enums": ["RENT","SALARY","UTILITIES","TRANSPORT","MAINTENANCE","PACKAGING","MISC"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "Expense": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "expenseDate": {"dataType":"string","required":true},
            "amount": {"dataType":"double","required":true},
            "purpose": {"dataType":"string","required":true},
            "category": {"ref":"ExpenseCategory","required":true},
            "paymentMode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "payee": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "notes": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "isRecurringGenerated": {"dataType":"boolean","required":true},
            "scheduleId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "periodKey": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdBy": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ExpenseSchedule": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "purpose": {"dataType":"string","required":true},
            "category": {"ref":"ExpenseCategory","required":true},
            "amount": {"dataType":"double","required":true},
            "dayOfMonth": {"dataType":"double","required":true},
            "paymentMode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "payee": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "notes": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "isActive": {"dataType":"boolean","required":true},
            "startMonth": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "endMonth": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "StorefrontImageStatus": {
        "dataType": "refEnum",
        "enums": ["PENDING","RESOLVED","EMPTY"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "StorefrontCatalogProduct": {
        "dataType": "refAlias",
        "type": {"dataType":"nestedObjectLiteral","nestedProperties":{"categorySlug":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},"searchAliases":{"dataType":"array","array":{"dataType":"string"},"required":true},"imageSource":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},"imageStatus":{"dataType":"union","subSchemas":[{"ref":"StorefrontImageStatus"},{"dataType":"enum","enums":[null]}],"required":true},"imageUrl":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},"availableStock":{"dataType":"double","required":true},"saleRate":{"dataType":"double","required":true},"mrp":{"dataType":"double","required":true},"baseBarcode":{"dataType":"string","required":true},"unit":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},"size":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},"subCategory":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},"category":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},"brand":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},"name":{"dataType":"string","required":true},"id":{"dataType":"string","required":true}},"validators":{}},
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "CartValidateResult": {
        "dataType": "refAlias",
        "type": {"dataType":"nestedObjectLiteral","nestedProperties":{"lines":{"dataType":"array","array":{"dataType":"nestedObjectLiteral","nestedProperties":{"reason":{"dataType":"string"},"ok":{"dataType":"boolean","required":true},"lineTotal":{"dataType":"double","required":true},"mrp":{"dataType":"double","required":true},"unitPrice":{"dataType":"double","required":true},"availableStock":{"dataType":"double","required":true},"requestedQty":{"dataType":"double","required":true},"name":{"dataType":"string","required":true},"productId":{"dataType":"string","required":true}}},"required":true},"grandTotal":{"dataType":"double","required":true},"subtotal":{"dataType":"double","required":true},"deliveryCharge":{"dataType":"double","required":true},"ok":{"dataType":"boolean","required":true}},"validators":{}},
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "Coupon": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "code": {"dataType":"string","required":true},
            "title": {"dataType":"string","required":true},
            "percentOff": {"dataType":"double","required":true},
            "flatOff": {"dataType":"double","required":true},
            "minOrderAmount": {"dataType":"double","required":true},
            "validFrom": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "validTo": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "isActive": {"dataType":"boolean","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "EcommerceFulfillmentType": {
        "dataType": "refEnum",
        "enums": ["DELIVERY","PICKUP"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "EcommerceOrderItemSnapshot": {
        "dataType": "refAlias",
        "type": {"dataType":"nestedObjectLiteral","nestedProperties":{"allocations":{"dataType":"array","array":{"dataType":"nestedObjectLiteral","nestedProperties":{"quantity":{"dataType":"double","required":true},"lotId":{"dataType":"string","required":true}}}},"lineTotal":{"dataType":"double","required":true},"unitPrice":{"dataType":"double","required":true},"quantity":{"dataType":"double","required":true},"name":{"dataType":"string","required":true},"productId":{"dataType":"string","required":true}},"validators":{}},
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "EcommerceOrderStatus": {
        "dataType": "refEnum",
        "enums": ["PLACED","CONFIRMED","PACKED","OUT_FOR_DELIVERY","DELIVERED","CANCELLED"],
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "EcommerceOrder": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "fulfillmentType": {"ref":"EcommerceFulfillmentType","required":true},
            "customerId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "customerName": {"dataType":"string","required":true},
            "customerMobile": {"dataType":"string","required":true},
            "shippingAddress": {"dataType":"string","required":true},
            "pincode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "items": {"dataType":"array","array":{"dataType":"refAlias","ref":"EcommerceOrderItemSnapshot"},"required":true},
            "subtotal": {"dataType":"double","required":true},
            "discountTotal": {"dataType":"double","required":true},
            "deliveryCharge": {"dataType":"double","required":true},
            "grandTotal": {"dataType":"double","required":true},
            "couponCode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "paymentChannel": {"ref":"PaymentChannel","required":true},
            "status": {"ref":"EcommerceOrderStatus","required":true},
            "orderInvoiceId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
            "lineItems": {"dataType":"array","array":{"dataType":"refObject","ref":"EcommerceOrderItem"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "EcommerceOrderItem": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "orderId": {"dataType":"string","required":true},
            "productId": {"dataType":"string","required":true},
            "lotId": {"dataType":"string","required":true},
            "name": {"dataType":"string","required":true},
            "quantity": {"dataType":"double","required":true},
            "unitPrice": {"dataType":"double","required":true},
            "lineTotal": {"dataType":"double","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "order": {"ref":"EcommerceOrder","required":true},
            "product": {"ref":"Product","required":true},
            "lot": {"ref":"ProductLot","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "BarcodeLookupSource": {
        "dataType": "refAlias",
        "type": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":["local"]},{"dataType":"enum","enums":["openfoodfacts"]},{"dataType":"enum","enums":["openproducts"]},{"dataType":"enum","enums":["openbeauty"]},{"dataType":"enum","enums":[null]}],"validators":{}},
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "BarcodeLookupResult": {
        "dataType": "refObject",
        "properties": {
            "found": {"dataType":"boolean","required":true},
            "source": {"ref":"BarcodeLookupSource","required":true},
            "barcode": {"dataType":"string","required":true},
            "productId": {"dataType":"string"},
            "name": {"dataType":"string"},
            "brand": {"dataType":"string"},
            "category": {"dataType":"string"},
            "sku": {"dataType":"string"},
            "imageUrl": {"dataType":"string"},
            "mrp": {"dataType":"union","subSchemas":[{"dataType":"double"},{"dataType":"enum","enums":[null]}]},
            "saleRate": {"dataType":"union","subSchemas":[{"dataType":"double"},{"dataType":"enum","enums":[null]}]},
            "purchaseRate": {"dataType":"union","subSchemas":[{"dataType":"double"},{"dataType":"enum","enums":[null]}]},
            "hsnCode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "gstPercent": {"dataType":"union","subSchemas":[{"dataType":"double"},{"dataType":"enum","enums":[null]}]},
            "unit": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "message": {"dataType":"string"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ProductBody": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string"},
            "name": {"dataType":"string","required":true},
            "sku": {"dataType":"string","required":true},
            "baseBarcode": {"dataType":"string","required":true},
            "company": {"dataType":"string"},
            "category": {"dataType":"string"},
            "brand": {"dataType":"string"},
            "subCategory": {"dataType":"string"},
            "unit": {"dataType":"string"},
            "hsnCode": {"dataType":"string"},
            "gstPercent": {"dataType":"double"},
            "saleRate": {"dataType":"double"},
            "mrp": {"dataType":"double"},
            "purchaseRate": {"dataType":"double"},
            "minStock": {"dataType":"double"},
            "maxStock": {"dataType":"double"},
            "description": {"dataType":"string"},
            "imageUrl": {"dataType":"string"},
            "showOnEcommerce": {"dataType":"boolean"},
            "isActive": {"dataType":"boolean"},
            "productKind": {"ref":"ProductKind"},
            "packInputProductId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "packInputQtyPerOutput": {"dataType":"union","subSchemas":[{"dataType":"double"},{"dataType":"enum","enums":[null]}]},
            "packWastagePercent": {"dataType":"double"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "OperatorBody": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string"},
            "email": {"dataType":"string","required":true},
            "username": {"dataType":"string"},
            "fullName": {"dataType":"string","required":true},
            "mobile": {"dataType":"string"},
            "role": {"ref":"UserRole","required":true},
            "password": {"dataType":"string"},
            "isActive": {"dataType":"boolean"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "FinancialSession": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "name": {"dataType":"string","required":true},
            "startDate": {"dataType":"string","required":true},
            "endDate": {"dataType":"string","required":true},
            "isCurrent": {"dataType":"boolean","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "EnrichImagesResult": {
        "dataType": "refAlias",
        "type": {"dataType":"nestedObjectLiteral","nestedProperties":{"errors":{"dataType":"array","array":{"dataType":"nestedObjectLiteral","nestedProperties":{"message":{"dataType":"string","required":true},"productId":{"dataType":"string","required":true}}},"required":true},"skipped":{"dataType":"double","required":true},"empty":{"dataType":"double","required":true},"resolved":{"dataType":"double","required":true},"scanned":{"dataType":"double","required":true}},"validators":{}},
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ProductLotResponseDto": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "productId": {"dataType":"string","required":true},
            "batchNumber": {"dataType":"string","required":true},
            "costPrice": {"dataType":"double","required":true},
            "mrp": {"dataType":"double","required":true},
            "saleRate": {"dataType":"double","required":true},
            "manufactureDate": {"dataType":"string","required":true},
            "expiryDate": {"dataType":"string","required":true},
            "lotBarcode": {"dataType":"string","required":true},
            "quantityOnHand": {"dataType":"double","required":true},
            "aisleShelfLocation": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "BarcodeResolutionResultDto": {
        "dataType": "refObject",
        "properties": {
            "resolutionType": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":["SINGLE_LOT"]},{"dataType":"enum","enums":["MULTI_MRP_SELECTION"]},{"dataType":"enum","enums":["COMPOSITE_LOT_DIRECT"]}],"required":true},
            "productId": {"dataType":"string","required":true},
            "productName": {"dataType":"string","required":true},
            "productSku": {"dataType":"string","required":true},
            "suggestedLot": {"dataType":"union","subSchemas":[{"ref":"ProductLotResponseDto"},{"dataType":"enum","enums":[null]}],"required":true},
            "candidateLots": {"dataType":"array","array":{"dataType":"refObject","ref":"ProductLotResponseDto"},"required":true},
            "fifoRecommendation": {"dataType":"union","subSchemas":[{"ref":"ProductLotResponseDto"},{"dataType":"enum","enums":[null]}],"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "LoginBody": {
        "dataType": "refObject",
        "properties": {
            "username": {"dataType":"string","required":true},
            "password": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "AppearanceColorScheme": {
        "dataType": "refAlias",
        "type": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":["light"]},{"dataType":"enum","enums":["dark"]}],"validators":{}},
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "AppearanceSettingsDto": {
        "dataType": "refObject",
        "properties": {
            "colorScheme": {"ref":"AppearanceColorScheme","required":true},
            "updatedAt": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
            "updatedByUserId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}],"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "UpdateAppearanceBody": {
        "dataType": "refObject",
        "properties": {
            "colorScheme": {"ref":"AppearanceColorScheme"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ExpiryAlertDto": {
        "dataType": "refObject",
        "properties": {
            "lotId": {"dataType":"string","required":true},
            "productId": {"dataType":"string","required":true},
            "productName": {"dataType":"string","required":true},
            "productSku": {"dataType":"string","required":true},
            "batchNumber": {"dataType":"string","required":true},
            "expiryDate": {"dataType":"string","required":true},
            "daysUntilExpiry": {"dataType":"double","required":true},
            "quantityOnHand": {"dataType":"double","required":true},
            "facilityId": {"dataType":"string","required":true},
            "facilityName": {"dataType":"string","required":true},
            "priority": {"dataType":"union","subSchemas":[{"dataType":"enum","enums":["CRITICAL"]},{"dataType":"enum","enums":["WARNING"]},{"dataType":"enum","enums":["NORMAL"]}],"required":true},
            "recommendedAction": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ExpiryDashboardDto": {
        "dataType": "refObject",
        "properties": {
            "tenantId": {"dataType":"string","required":true},
            "criticalWindowDays": {"dataType":"double","required":true},
            "totalLotsScanned": {"dataType":"double","required":true},
            "criticalAlerts": {"dataType":"array","array":{"dataType":"refObject","ref":"ExpiryAlertDto"},"required":true},
            "warningAlerts": {"dataType":"array","array":{"dataType":"refObject","ref":"ExpiryAlertDto"},"required":true},
            "generatedAt": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PosReleaseManifest": {
        "dataType": "refObject",
        "properties": {
            "version": {"dataType":"string","required":true},
            "buildDate": {"dataType":"string","required":true},
            "productName": {"dataType":"string","required":true},
            "changelog": {"dataType":"array","array":{"dataType":"string"},"required":true},
            "comingSoon": {"dataType":"array","array":{"dataType":"string"},"required":true},
            "minSupportedVersion": {"dataType":"string","required":true},
            "mandatory": {"dataType":"boolean","required":true},
            "downloads": {"ref":"PosReleaseDownloads","required":true},
            "history": {"dataType":"array","array":{"dataType":"refObject","ref":"PosReleaseHistoryEntry"},"required":true},
            "publishedAt": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PublishManifestResponse": {
        "dataType": "refObject",
        "properties": {
            "ok": {"dataType":"enum","enums":[true],"required":true},
            "manifest": {"ref":"PosReleaseManifest","required":true},
            "files": {"dataType":"array","array":{"dataType":"string"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PublishManifestBody": {
        "dataType": "refObject",
        "properties": {
            "version": {"dataType":"string","required":true},
            "buildDate": {"dataType":"string","required":true},
            "productName": {"dataType":"string"},
            "changelog": {"dataType":"array","array":{"dataType":"string"}},
            "comingSoon": {"dataType":"array","array":{"dataType":"string"}},
            "minSupportedVersion": {"dataType":"string"},
            "mandatory": {"dataType":"boolean"},
            "downloads": {"dataType":"nestedObjectLiteral","nestedProperties":{"latestYml":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},"readme":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},"featuresPdf":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},"pdfGuide":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},"portableExe":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},"setupExe":{"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]}}},
            "history": {"dataType":"array","array":{"dataType":"nestedObjectLiteral","nestedProperties":{"changelog":{"dataType":"array","array":{"dataType":"string"},"required":true},"buildDate":{"dataType":"string","required":true},"version":{"dataType":"string","required":true}}}},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ListReleaseFilesResponse": {
        "dataType": "refObject",
        "properties": {
            "files": {"dataType":"array","array":{"dataType":"string"},"required":true},
            "filesWithSizes": {"dataType":"array","array":{"dataType":"nestedObjectLiteral","nestedProperties":{"bytes":{"dataType":"double","required":true},"name":{"dataType":"string","required":true}}}},
            "releasesDir": {"dataType":"string","required":true},
            "manifest": {"ref":"PosReleaseManifest","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "PruneReleaseFilesResponse": {
        "dataType": "refObject",
        "properties": {
            "ok": {"dataType":"enum","enums":[true],"required":true},
            "dryRun": {"dataType":"boolean","required":true},
            "kept": {"dataType":"array","array":{"dataType":"string"},"required":true},
            "deleted": {"dataType":"array","array":{"dataType":"string"},"required":true},
            "freedBytes": {"dataType":"double","required":true},
            "files": {"dataType":"array","array":{"dataType":"string"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "BootstrapResponse": {
        "dataType": "refObject",
        "properties": {
            "tenantId": {"dataType":"string","required":true},
            "facilityId": {"dataType":"string","required":true},
            "message": {"dataType":"string","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ImportBatchResponse": {
        "dataType": "refObject",
        "properties": {
            "imported": {"dataType":"double","required":true},
            "totalQty": {"dataType":"double","required":true},
            "stats": {"dataType":"nestedObjectLiteral","nestedProperties":{"qty":{"dataType":"double","required":true},"lots":{"dataType":"double","required":true},"products":{"dataType":"double","required":true}},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "StockImportItem": {
        "dataType": "refObject",
        "properties": {
            "itemId": {"dataType":"double","required":true},
            "name": {"dataType":"string","required":true},
            "barcode": {"dataType":"string","required":true},
            "brand": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "size": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "color": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "mrp": {"dataType":"double","required":true},
            "saleRate": {"dataType":"double","required":true},
            "costPrice": {"dataType":"double","required":true},
            "quantityOnHand": {"dataType":"double","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ImportBatchBody": {
        "dataType": "refObject",
        "properties": {
            "clearExisting": {"dataType":"boolean"},
            "items": {"dataType":"array","array":{"dataType":"refObject","ref":"StockImportItem"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "HistoricalSalesImportResult": {
        "dataType": "refObject",
        "properties": {
            "importedInvoices": {"dataType":"double","required":true},
            "importedLines": {"dataType":"double","required":true},
            "skippedExisting": {"dataType":"double","required":true},
            "replaced": {"dataType":"double","required":true},
            "stubsCreated": {"dataType":"double","required":true},
            "matchedBarcode": {"dataType":"double","required":true},
            "matchedName": {"dataType":"double","required":true},
            "netTotal": {"dataType":"double","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "HistoricalSaleLine": {
        "dataType": "refObject",
        "properties": {
            "externalLineId": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"double"},{"dataType":"enum","enums":[null]}]},
            "itemName": {"dataType":"string","required":true},
            "barcode": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "quantity": {"dataType":"double","required":true},
            "unitPrice": {"dataType":"double","required":true},
            "mrp": {"dataType":"double"},
            "netAmount": {"dataType":"double"},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "HistoricalSaleInvoice": {
        "dataType": "refObject",
        "properties": {
            "invoiceNumber": {"dataType":"string","required":true},
            "billDate": {"dataType":"string","required":true},
            "customerName": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "customerMobile": {"dataType":"union","subSchemas":[{"dataType":"string"},{"dataType":"enum","enums":[null]}]},
            "lines": {"dataType":"array","array":{"dataType":"refObject","ref":"HistoricalSaleLine"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "ImportHistoricalSalesBody": {
        "dataType": "refObject",
        "properties": {
            "replaceExisting": {"dataType":"boolean"},
            "invoices": {"dataType":"array","array":{"dataType":"refObject","ref":"HistoricalSaleInvoice"},"required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
    "AccountHead": {
        "dataType": "refObject",
        "properties": {
            "id": {"dataType":"string","required":true},
            "tenantId": {"dataType":"string","required":true},
            "name": {"dataType":"string","required":true},
            "groupName": {"dataType":"string","required":true},
            "nature": {"dataType":"string","required":true},
            "openingBalance": {"dataType":"double","required":true},
            "isActive": {"dataType":"boolean","required":true},
            "createdAt": {"dataType":"datetime","required":true},
            "updatedAt": {"dataType":"datetime","required":true},
        },
        "additionalProperties": false,
    },
    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
};
const templateService = new ExpressTemplateService(models, {"noImplicitAdditionalProperties":"silently-remove-extras","bodyCoercion":true});

// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa




export function RegisterRoutes(app: Router) {

    // ###########################################################################################################
    //  NOTE: If you do not see routes for all of your controllers in this file, then you might not have informed tsoa of where to look
    //      Please look into the "controllerPathGlobs" config option described in the readme: https://github.com/lukeautry/tsoa
    // ###########################################################################################################


    
        const argsWhatsAppController_getSettings: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/whatsapp/settings',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController)),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController.prototype.getSettings)),

            async function WhatsAppController_getSettings(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsWhatsAppController_getSettings, request, response });

                const controller = new WhatsAppController();

              await templateService.apiHandler({
                methodName: 'getSettings',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsWhatsAppController_updateSettings: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"requireOptInForInvoice":{"dataType":"boolean"},"shopDisplayName":{"dataType":"string"},"marketingTemplateName":{"dataType":"string"},"invoiceTemplateName":{"dataType":"string"},"invoiceEnabled":{"dataType":"boolean"},"enableWhatsApp":{"dataType":"boolean"}}},
        };
        app.put('/api/v1/whatsapp/settings',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController)),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController.prototype.updateSettings)),

            async function WhatsAppController_updateSettings(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsWhatsAppController_updateSettings, request, response });

                const controller = new WhatsAppController();

              await templateService.apiHandler({
                methodName: 'updateSettings',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsWhatsAppController_listMessages: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                limit: {"in":"query","name":"limit","dataType":"double"},
        };
        app.get('/api/v1/whatsapp/messages',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController)),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController.prototype.listMessages)),

            async function WhatsAppController_listMessages(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsWhatsAppController_listMessages, request, response });

                const controller = new WhatsAppController();

              await templateService.apiHandler({
                methodName: 'listMessages',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsWhatsAppController_send: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"templateParams":{"dataType":"array","array":{"dataType":"string"}},"templateName":{"dataType":"string"},"message":{"dataType":"string"},"mobile":{"dataType":"string","required":true}}},
        };
        app.post('/api/v1/whatsapp/send',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController)),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController.prototype.send)),

            async function WhatsAppController_send(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsWhatsAppController_send, request, response });

                const controller = new WhatsAppController();

              await templateService.apiHandler({
                methodName: 'send',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsWhatsAppController_listBroadcasts: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/whatsapp/broadcasts',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController)),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController.prototype.listBroadcasts)),

            async function WhatsAppController_listBroadcasts(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsWhatsAppController_listBroadcasts, request, response });

                const controller = new WhatsAppController();

              await templateService.apiHandler({
                methodName: 'listBroadcasts',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsWhatsAppController_createBroadcast: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"notes":{"dataType":"string"},"templateParams":{"dataType":"array","array":{"dataType":"string"}},"templateName":{"dataType":"string"}}},
        };
        app.post('/api/v1/whatsapp/broadcasts',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController)),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController.prototype.createBroadcast)),

            async function WhatsAppController_createBroadcast(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsWhatsAppController_createBroadcast, request, response });

                const controller = new WhatsAppController();

              await templateService.apiHandler({
                methodName: 'createBroadcast',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsWhatsAppController_cancelBroadcast: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                broadcastId: {"in":"path","name":"broadcastId","required":true,"dataType":"string"},
        };
        app.post('/api/v1/whatsapp/broadcasts/:broadcastId/cancel',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController)),
            ...(fetchMiddlewares<RequestHandler>(WhatsAppController.prototype.cancelBroadcast)),

            async function WhatsAppController_cancelBroadcast(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsWhatsAppController_cancelBroadcast, request, response });

                const controller = new WhatsAppController();

              await templateService.apiHandler({
                methodName: 'cancelBroadcast',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSyncController_pushOfflineEvents: Record<string, TsoaRoute.ParameterSchema> = {
                body: {"in":"body","name":"body","required":true,"ref":"SyncPushRequestDto"},
        };
        app.post('/api/v1/sync/push',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SyncController)),
            ...(fetchMiddlewares<RequestHandler>(SyncController.prototype.pushOfflineEvents)),

            async function SyncController_pushOfflineEvents(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSyncController_pushOfflineEvents, request, response });

                const controller = new SyncController();

              await templateService.apiHandler({
                methodName: 'pushOfflineEvents',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSyncController_pullCentralState: Record<string, TsoaRoute.ParameterSchema> = {
                body: {"in":"body","name":"body","required":true,"ref":"SyncPullRequestDto"},
        };
        app.post('/api/v1/sync/pull',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SyncController)),
            ...(fetchMiddlewares<RequestHandler>(SyncController.prototype.pullCentralState)),

            async function SyncController_pullCentralState(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSyncController_pullCentralState, request, response });

                const controller = new SyncController();

              await templateService.apiHandler({
                methodName: 'pullCentralState',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSupportController_createTicket: Record<string, TsoaRoute.ParameterSchema> = {
                req: {"in":"request","name":"req","required":true,"dataType":"object"},
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"CreateTicketBody"},
        };
        app.post('/api/v1/support/tickets',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SupportController)),
            ...(fetchMiddlewares<RequestHandler>(SupportController.prototype.createTicket)),

            async function SupportController_createTicket(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSupportController_createTicket, request, response });

                const controller = new SupportController();

              await templateService.apiHandler({
                methodName: 'createTicket',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSupportController_listTickets: Record<string, TsoaRoute.ParameterSchema> = {
                req: {"in":"request","name":"req","required":true,"dataType":"object"},
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                status: {"in":"query","name":"status","ref":"SupportTicketStatus"},
                category: {"in":"query","name":"category","ref":"SupportTicketCategory"},
                query: {"in":"query","name":"query","dataType":"string"},
                allTenants: {"in":"query","name":"allTenants","dataType":"boolean"},
                filterTenantId: {"in":"query","name":"filterTenantId","dataType":"string"},
        };
        app.get('/api/v1/support/tickets',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SupportController)),
            ...(fetchMiddlewares<RequestHandler>(SupportController.prototype.listTickets)),

            async function SupportController_listTickets(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSupportController_listTickets, request, response });

                const controller = new SupportController();

              await templateService.apiHandler({
                methodName: 'listTickets',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSupportController_getTicket: Record<string, TsoaRoute.ParameterSchema> = {
                req: {"in":"request","name":"req","required":true,"dataType":"object"},
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                ticketId: {"in":"path","name":"ticketId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/support/tickets/:ticketId',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SupportController)),
            ...(fetchMiddlewares<RequestHandler>(SupportController.prototype.getTicket)),

            async function SupportController_getTicket(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSupportController_getTicket, request, response });

                const controller = new SupportController();

              await templateService.apiHandler({
                methodName: 'getTicket',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSupportController_addMessage: Record<string, TsoaRoute.ParameterSchema> = {
                req: {"in":"request","name":"req","required":true,"dataType":"object"},
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                ticketId: {"in":"path","name":"ticketId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"ReplyBody"},
        };
        app.post('/api/v1/support/tickets/:ticketId/messages',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SupportController)),
            ...(fetchMiddlewares<RequestHandler>(SupportController.prototype.addMessage)),

            async function SupportController_addMessage(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSupportController_addMessage, request, response });

                const controller = new SupportController();

              await templateService.apiHandler({
                methodName: 'addMessage',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSupportController_updateStatus: Record<string, TsoaRoute.ParameterSchema> = {
                req: {"in":"request","name":"req","required":true,"dataType":"object"},
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                ticketId: {"in":"path","name":"ticketId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"UpdateStatusBody"},
        };
        app.patch('/api/v1/support/tickets/:ticketId/status',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SupportController)),
            ...(fetchMiddlewares<RequestHandler>(SupportController.prototype.updateStatus)),

            async function SupportController_updateStatus(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSupportController_updateStatus, request, response });

                const controller = new SupportController();

              await templateService.apiHandler({
                methodName: 'updateStatus',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSupportController_getStats: Record<string, TsoaRoute.ParameterSchema> = {
                req: {"in":"request","name":"req","required":true,"dataType":"object"},
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                allTenants: {"in":"query","name":"allTenants","dataType":"boolean"},
        };
        app.get('/api/v1/support/stats',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SupportController)),
            ...(fetchMiddlewares<RequestHandler>(SupportController.prototype.getStats)),

            async function SupportController_getStats(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSupportController_getStats, request, response });

                const controller = new SupportController();

              await templateService.apiHandler({
                methodName: 'getStats',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_list: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                facilityId: {"in":"query","name":"facilityId","dataType":"string"},
        };
        app.get('/api/v1/stock',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.list)),

            async function StockController_list(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_list, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'list',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_movements: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/stock/movements',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.movements)),

            async function StockController_movements(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_movements, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'movements',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_listStocktakes: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                facilityId: {"in":"query","name":"facilityId","dataType":"string"},
        };
        app.get('/api/v1/stock/stocktakes',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.listStocktakes)),

            async function StockController_listStocktakes(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_listStocktakes, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'listStocktakes',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_getStocktake: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                sessionId: {"in":"path","name":"sessionId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/stock/stocktakes/:sessionId',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.getStocktake)),

            async function StockController_getStocktake(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_getStocktake, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'getStocktake',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_startStocktake: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"remark":{"dataType":"string"},"startedBy":{"dataType":"string","required":true},"facilityId":{"dataType":"string","required":true}}},
        };
        app.post('/api/v1/stock/stocktakes',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.startStocktake)),

            async function StockController_startStocktake(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_startStocktake, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'startStocktake',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_updateStocktakeCount: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"remark":{"dataType":"string"},"countedQty":{"dataType":"double","required":true},"lotId":{"dataType":"string","required":true},"sessionId":{"dataType":"string","required":true}}},
        };
        app.post('/api/v1/stock/stocktakes/count',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.updateStocktakeCount)),

            async function StockController_updateStocktakeCount(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_updateStocktakeCount, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'updateStocktakeCount',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_commitStocktake: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                sessionId: {"in":"path","name":"sessionId","required":true,"dataType":"string"},
        };
        app.post('/api/v1/stock/stocktakes/:sessionId/commit',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.commitStocktake)),

            async function StockController_commitStocktake(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_commitStocktake, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'commitStocktake',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_cancelStocktake: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                sessionId: {"in":"path","name":"sessionId","required":true,"dataType":"string"},
        };
        app.post('/api/v1/stock/stocktakes/:sessionId/cancel',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.cancelStocktake)),

            async function StockController_cancelStocktake(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_cancelStocktake, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'cancelStocktake',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_dump: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"remark":{"dataType":"string"},"quantity":{"dataType":"double","required":true},"lotId":{"dataType":"string","required":true},"productId":{"dataType":"string","required":true},"facilityId":{"dataType":"string","required":true}}},
        };
        app.post('/api/v1/stock/dump',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.dump)),

            async function StockController_dump(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_dump, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'dump',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_correct: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"remark":{"dataType":"string"},"newQuantity":{"dataType":"double","required":true},"lotId":{"dataType":"string","required":true},"productId":{"dataType":"string","required":true},"facilityId":{"dataType":"string","required":true}}},
        };
        app.post('/api/v1/stock/correct',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.correct)),

            async function StockController_correct(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_correct, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'correct',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_transfers: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/stock/transfers',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.transfers)),

            async function StockController_transfers(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_transfers, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'transfers',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_createTransfer: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"remark":{"dataType":"string"},"transportDetail":{"dataType":"string"},"quantity":{"dataType":"double","required":true},"lotId":{"dataType":"string","required":true},"productId":{"dataType":"string","required":true},"toFacilityId":{"dataType":"string","required":true},"fromFacilityId":{"dataType":"string","required":true}}},
        };
        app.post('/api/v1/stock/transfers',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.createTransfer)),

            async function StockController_createTransfer(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_createTransfer, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'createTransfer',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_listPacking: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                facilityId: {"in":"query","name":"facilityId","dataType":"string"},
        };
        app.get('/api/v1/stock/packing',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.listPacking)),

            async function StockController_listPacking(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_listPacking, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'listPacking',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsStockController_createPacking: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"createdBy":{"dataType":"string"},"remark":{"dataType":"string"},"outputs":{"dataType":"array","array":{"dataType":"nestedObjectLiteral","nestedProperties":{"saleRate":{"dataType":"double"},"mrp":{"dataType":"double"},"quantity":{"dataType":"double","required":true},"productId":{"dataType":"string","required":true}}},"required":true},"bulkLotId":{"dataType":"string"},"bulkProductId":{"dataType":"string","required":true},"facilityId":{"dataType":"string","required":true}}},
        };
        app.post('/api/v1/stock/packing',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(StockController)),
            ...(fetchMiddlewares<RequestHandler>(StockController.prototype.createPacking)),

            async function StockController_createPacking(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsStockController_createPacking, request, response });

                const controller = new StockController();

              await templateService.apiHandler({
                methodName: 'createPacking',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSmsController_list: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/sms',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SmsController)),
            ...(fetchMiddlewares<RequestHandler>(SmsController.prototype.list)),

            async function SmsController_list(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSmsController_list, request, response });

                const controller = new SmsController();

              await templateService.apiHandler({
                methodName: 'list',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSmsController_send: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"templateName":{"dataType":"string"},"message":{"dataType":"string","required":true},"mobile":{"dataType":"string","required":true},"channel":{"ref":"SmsChannel","required":true}}},
        };
        app.post('/api/v1/sms/send',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SmsController)),
            ...(fetchMiddlewares<RequestHandler>(SmsController.prototype.send)),

            async function SmsController_send(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSmsController_send, request, response });

                const controller = new SmsController();

              await templateService.apiHandler({
                methodName: 'send',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSchemeController_list: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/schemes',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SchemeController)),
            ...(fetchMiddlewares<RequestHandler>(SchemeController.prototype.list)),

            async function SchemeController_list(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSchemeController_list, request, response });

                const controller = new SchemeController();

              await templateService.apiHandler({
                methodName: 'list',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSchemeController_upsert: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"SchemeBody"},
        };
        app.post('/api/v1/schemes',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SchemeController)),
            ...(fetchMiddlewares<RequestHandler>(SchemeController.prototype.upsert)),

            async function SchemeController_upsert(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSchemeController_upsert, request, response });

                const controller = new SchemeController();

              await templateService.apiHandler({
                methodName: 'upsert',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSalesController_list: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                limit: {"in":"query","name":"limit","dataType":"double"},
                from: {"in":"query","name":"from","dataType":"string"},
                to: {"in":"query","name":"to","dataType":"string"},
                query: {"in":"query","name":"query","dataType":"string"},
                customerId: {"in":"query","name":"customerId","dataType":"string"},
                customerMobile: {"in":"query","name":"customerMobile","dataType":"string"},
                sortBy: {"in":"query","name":"sortBy","dataType":"string"},
                sortDir: {"in":"query","name":"sortDir","dataType":"string"},
        };
        app.get('/api/v1/sales',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SalesController)),
            ...(fetchMiddlewares<RequestHandler>(SalesController.prototype.list)),

            async function SalesController_list(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSalesController_list, request, response });

                const controller = new SalesController();

              await templateService.apiHandler({
                methodName: 'list',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSalesController_getOne: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                invoiceId: {"in":"path","name":"invoiceId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/sales/:invoiceId',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SalesController)),
            ...(fetchMiddlewares<RequestHandler>(SalesController.prototype.getOne)),

            async function SalesController_getOne(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSalesController_getOne, request, response });

                const controller = new SalesController();

              await templateService.apiHandler({
                methodName: 'getOne',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSalesController_create: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"SaleBody"},
        };
        app.post('/api/v1/sales',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SalesController)),
            ...(fetchMiddlewares<RequestHandler>(SalesController.prototype.create)),

            async function SalesController_create(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSalesController_create, request, response });

                const controller = new SalesController();

              await templateService.apiHandler({
                methodName: 'create',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsSalesController_amend: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                invoiceId: {"in":"path","name":"invoiceId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"AmendSaleBody"},
        };
        app.put('/api/v1/sales/:invoiceId',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(SalesController)),
            ...(fetchMiddlewares<RequestHandler>(SalesController.prototype.amend)),

            async function SalesController_amend(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsSalesController_amend, request, response });

                const controller = new SalesController();

              await templateService.apiHandler({
                methodName: 'amend',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsReportController_getReports: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/reports',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(ReportController)),
            ...(fetchMiddlewares<RequestHandler>(ReportController.prototype.getReports)),

            async function ReportController_getReports(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsReportController_getReports, request, response });

                const controller = new ReportController();

              await templateService.apiHandler({
                methodName: 'getReports',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsReceiptPrintController_listTemplates: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/receipt-print/templates',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(ReceiptPrintController)),
            ...(fetchMiddlewares<RequestHandler>(ReceiptPrintController.prototype.listTemplates)),

            async function ReceiptPrintController_listTemplates(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsReceiptPrintController_listTemplates, request, response });

                const controller = new ReceiptPrintController();

              await templateService.apiHandler({
                methodName: 'listTemplates',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsReceiptPrintController_getSettings: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/receipt-print/settings',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(ReceiptPrintController)),
            ...(fetchMiddlewares<RequestHandler>(ReceiptPrintController.prototype.getSettings)),

            async function ReceiptPrintController_getSettings(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsReceiptPrintController_getSettings, request, response });

                const controller = new ReceiptPrintController();

              await templateService.apiHandler({
                methodName: 'getSettings',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsReceiptPrintController_updateSettings: Record<string, TsoaRoute.ParameterSchema> = {
                req: {"in":"request","name":"req","required":true,"dataType":"object"},
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"UpdateReceiptPrintBody"},
        };
        app.put('/api/v1/receipt-print/settings',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(ReceiptPrintController)),
            ...(fetchMiddlewares<RequestHandler>(ReceiptPrintController.prototype.updateSettings)),

            async function ReceiptPrintController_updateSettings(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsReceiptPrintController_updateSettings, request, response });

                const controller = new ReceiptPrintController();

              await templateService.apiHandler({
                methodName: 'updateSettings',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsPurchaseController_list: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/purchases',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(PurchaseController)),
            ...(fetchMiddlewares<RequestHandler>(PurchaseController.prototype.list)),

            async function PurchaseController_list(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsPurchaseController_list, request, response });

                const controller = new PurchaseController();

              await templateService.apiHandler({
                methodName: 'list',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsPurchaseController_productHistory: Record<string, TsoaRoute.ParameterSchema> = {
                productId: {"in":"path","name":"productId","required":true,"dataType":"string"},
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                from: {"in":"query","name":"from","dataType":"string"},
                to: {"in":"query","name":"to","dataType":"string"},
                supplierId: {"in":"query","name":"supplierId","dataType":"string"},
                facilityId: {"in":"query","name":"facilityId","dataType":"string"},
        };
        app.get('/api/v1/purchases/by-product/:productId',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(PurchaseController)),
            ...(fetchMiddlewares<RequestHandler>(PurchaseController.prototype.productHistory)),

            async function PurchaseController_productHistory(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsPurchaseController_productHistory, request, response });

                const controller = new PurchaseController();

              await templateService.apiHandler({
                methodName: 'productHistory',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsPurchaseController_create: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"PurchaseBody"},
        };
        app.post('/api/v1/purchases',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(PurchaseController)),
            ...(fetchMiddlewares<RequestHandler>(PurchaseController.prototype.create)),

            async function PurchaseController_create(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsPurchaseController_create, request, response });

                const controller = new PurchaseController();

              await templateService.apiHandler({
                methodName: 'create',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsPurchaseController_createReturn: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"PurchaseReturnBody"},
        };
        app.post('/api/v1/purchases/returns',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(PurchaseController)),
            ...(fetchMiddlewares<RequestHandler>(PurchaseController.prototype.createReturn)),

            async function PurchaseController_createReturn(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsPurchaseController_createReturn, request, response });

                const controller = new PurchaseController();

              await templateService.apiHandler({
                methodName: 'createReturn',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsPurchaseController_update: Record<string, TsoaRoute.ParameterSchema> = {
                purchaseId: {"in":"path","name":"purchaseId","required":true,"dataType":"string"},
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"PurchaseUpdateBody"},
        };
        app.put('/api/v1/purchases/:purchaseId',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(PurchaseController)),
            ...(fetchMiddlewares<RequestHandler>(PurchaseController.prototype.update)),

            async function PurchaseController_update(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsPurchaseController_update, request, response });

                const controller = new PurchaseController();

              await templateService.apiHandler({
                methodName: 'update',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsPosReleaseController_getLatest: Record<string, TsoaRoute.ParameterSchema> = {
                req: {"in":"request","name":"req","required":true,"dataType":"object"},
        };
        app.get('/api/v1/pos/releases/latest',
            ...(fetchMiddlewares<RequestHandler>(PosReleaseController)),
            ...(fetchMiddlewares<RequestHandler>(PosReleaseController.prototype.getLatest)),

            async function PosReleaseController_getLatest(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsPosReleaseController_getLatest, request, response });

                const controller = new PosReleaseController();

              await templateService.apiHandler({
                methodName: 'getLatest',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsPartyController_listCustomers: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/parties/customers',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(PartyController)),
            ...(fetchMiddlewares<RequestHandler>(PartyController.prototype.listCustomers)),

            async function PartyController_listCustomers(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsPartyController_listCustomers, request, response });

                const controller = new PartyController();

              await templateService.apiHandler({
                methodName: 'listCustomers',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsPartyController_upsertCustomer: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"CustomerBody"},
        };
        app.post('/api/v1/parties/customers',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(PartyController)),
            ...(fetchMiddlewares<RequestHandler>(PartyController.prototype.upsertCustomer)),

            async function PartyController_upsertCustomer(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsPartyController_upsertCustomer, request, response });

                const controller = new PartyController();

              await templateService.apiHandler({
                methodName: 'upsertCustomer',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsPartyController_listSuppliers: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/parties/suppliers',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(PartyController)),
            ...(fetchMiddlewares<RequestHandler>(PartyController.prototype.listSuppliers)),

            async function PartyController_listSuppliers(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsPartyController_listSuppliers, request, response });

                const controller = new PartyController();

              await templateService.apiHandler({
                methodName: 'listSuppliers',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsPartyController_upsertSupplier: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"SupplierBody"},
        };
        app.post('/api/v1/parties/suppliers',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(PartyController)),
            ...(fetchMiddlewares<RequestHandler>(PartyController.prototype.upsertSupplier)),

            async function PartyController_upsertSupplier(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsPartyController_upsertSupplier, request, response });

                const controller = new PartyController();

              await templateService.apiHandler({
                methodName: 'upsertSupplier',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsPartyController_paySupplier: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                supplierId: {"in":"path","name":"supplierId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"referenceNo":{"dataType":"string"},"remark":{"dataType":"string"},"entryDate":{"dataType":"string","required":true},"paymentMode":{"dataType":"string","required":true},"amount":{"dataType":"double","required":true}}},
        };
        app.post('/api/v1/parties/suppliers/:supplierId/payments',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(PartyController)),
            ...(fetchMiddlewares<RequestHandler>(PartyController.prototype.paySupplier)),

            async function PartyController_paySupplier(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsPartyController_paySupplier, request, response });

                const controller = new PartyController();

              await templateService.apiHandler({
                methodName: 'paySupplier',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsPartyController_supplierLedger: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                supplierId: {"in":"path","name":"supplierId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/parties/suppliers/:supplierId/ledger',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(PartyController)),
            ...(fetchMiddlewares<RequestHandler>(PartyController.prototype.supplierLedger)),

            async function PartyController_supplierLedger(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsPartyController_supplierLedger, request, response });

                const controller = new PartyController();

              await templateService.apiHandler({
                methodName: 'supplierLedger',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsHealthController_getHealth: Record<string, TsoaRoute.ParameterSchema> = {
        };
        app.get('/api/v1/health',
            ...(fetchMiddlewares<RequestHandler>(HealthController)),
            ...(fetchMiddlewares<RequestHandler>(HealthController.prototype.getHealth)),

            async function HealthController_getHealth(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsHealthController_getHealth, request, response });

                const controller = new HealthController();

              await templateService.apiHandler({
                methodName: 'getHealth',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsExpenseController_list: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                from: {"in":"query","name":"from","dataType":"string"},
                to: {"in":"query","name":"to","dataType":"string"},
        };
        app.get('/api/v1/expenses',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(ExpenseController)),
            ...(fetchMiddlewares<RequestHandler>(ExpenseController.prototype.list)),

            async function ExpenseController_list(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsExpenseController_list, request, response });

                const controller = new ExpenseController();

              await templateService.apiHandler({
                methodName: 'list',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsExpenseController_create: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"createdBy":{"dataType":"string"},"notes":{"dataType":"string"},"payee":{"dataType":"string"},"paymentMode":{"dataType":"string"},"category":{"ref":"ExpenseCategory"},"purpose":{"dataType":"string","required":true},"amount":{"dataType":"double","required":true},"expenseDate":{"dataType":"string","required":true},"facilityId":{"dataType":"string"}}},
        };
        app.post('/api/v1/expenses',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(ExpenseController)),
            ...(fetchMiddlewares<RequestHandler>(ExpenseController.prototype.create)),

            async function ExpenseController_create(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsExpenseController_create, request, response });

                const controller = new ExpenseController();

              await templateService.apiHandler({
                methodName: 'create',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsExpenseController_listSchedules: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/expenses/schedules',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(ExpenseController)),
            ...(fetchMiddlewares<RequestHandler>(ExpenseController.prototype.listSchedules)),

            async function ExpenseController_listSchedules(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsExpenseController_listSchedules, request, response });

                const controller = new ExpenseController();

              await templateService.apiHandler({
                methodName: 'listSchedules',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsExpenseController_upsertSchedule: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"endMonth":{"dataType":"string"},"startMonth":{"dataType":"string"},"isActive":{"dataType":"boolean"},"facilityId":{"dataType":"string"},"notes":{"dataType":"string"},"payee":{"dataType":"string"},"paymentMode":{"dataType":"string"},"category":{"ref":"ExpenseCategory"},"dayOfMonth":{"dataType":"double","required":true},"amount":{"dataType":"double","required":true},"purpose":{"dataType":"string","required":true},"id":{"dataType":"string"}}},
        };
        app.post('/api/v1/expenses/schedules',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(ExpenseController)),
            ...(fetchMiddlewares<RequestHandler>(ExpenseController.prototype.upsertSchedule)),

            async function ExpenseController_upsertSchedule(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsExpenseController_upsertSchedule, request, response });

                const controller = new ExpenseController();

              await templateService.apiHandler({
                methodName: 'upsertSchedule',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsExpenseController_runSchedules: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                asOf: {"in":"query","name":"asOf","dataType":"string"},
        };
        app.post('/api/v1/expenses/run-schedules',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(ExpenseController)),
            ...(fetchMiddlewares<RequestHandler>(ExpenseController.prototype.runSchedules)),

            async function ExpenseController_runSchedules(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsExpenseController_runSchedules, request, response });

                const controller = new ExpenseController();

              await templateService.apiHandler({
                methodName: 'runSchedules',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsExpenseController_profitLoss: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                from: {"in":"query","name":"from","required":true,"dataType":"string"},
                to: {"in":"query","name":"to","required":true,"dataType":"string"},
        };
        app.get('/api/v1/expenses/profit-loss',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(ExpenseController)),
            ...(fetchMiddlewares<RequestHandler>(ExpenseController.prototype.profitLoss)),

            async function ExpenseController_profitLoss(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsExpenseController_profitLoss, request, response });

                const controller = new ExpenseController();

              await templateService.apiHandler({
                methodName: 'profitLoss',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsEcommerceController_catalog: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                facilityId: {"in":"query","name":"facilityId","required":true,"dataType":"string"},
                category: {"in":"query","name":"category","dataType":"string"},
                q: {"in":"query","name":"q","dataType":"string"},
        };
        app.get('/api/v1/ecommerce/catalog',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController)),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController.prototype.catalog)),

            async function EcommerceController_catalog(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsEcommerceController_catalog, request, response });

                const controller = new EcommerceController();

              await templateService.apiHandler({
                methodName: 'catalog',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsEcommerceController_validateCart: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"items":{"dataType":"array","array":{"dataType":"nestedObjectLiteral","nestedProperties":{"quantity":{"dataType":"double","required":true},"productId":{"dataType":"string","required":true}}},"required":true},"facilityId":{"dataType":"string","required":true}}},
        };
        app.post('/api/v1/ecommerce/cart/validate',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController)),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController.prototype.validateCart)),

            async function EcommerceController_validateCart(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsEcommerceController_validateCart, request, response });

                const controller = new EcommerceController();

              await templateService.apiHandler({
                methodName: 'validateCart',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsEcommerceController_coupons: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/ecommerce/coupons',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController)),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController.prototype.coupons)),

            async function EcommerceController_coupons(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsEcommerceController_coupons, request, response });

                const controller = new EcommerceController();

              await templateService.apiHandler({
                methodName: 'coupons',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsEcommerceController_upsertCoupon: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"isActive":{"dataType":"boolean"},"validTo":{"dataType":"string"},"validFrom":{"dataType":"string"},"minOrderAmount":{"dataType":"double"},"flatOff":{"dataType":"double"},"percentOff":{"dataType":"double"},"title":{"dataType":"string","required":true},"code":{"dataType":"string","required":true},"id":{"dataType":"string"}}},
        };
        app.post('/api/v1/ecommerce/coupons',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController)),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController.prototype.upsertCoupon)),

            async function EcommerceController_upsertCoupon(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsEcommerceController_upsertCoupon, request, response });

                const controller = new EcommerceController();

              await templateService.apiHandler({
                methodName: 'upsertCoupon',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsEcommerceController_orders: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                facilityId: {"in":"query","name":"facilityId","dataType":"string"},
                status: {"in":"query","name":"status","ref":"EcommerceOrderStatus"},
        };
        app.get('/api/v1/ecommerce/orders',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController)),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController.prototype.orders)),

            async function EcommerceController_orders(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsEcommerceController_orders, request, response });

                const controller = new EcommerceController();

              await templateService.apiHandler({
                methodName: 'orders',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsEcommerceController_getOrder: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                orderId: {"in":"path","name":"orderId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/ecommerce/orders/:orderId',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController)),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController.prototype.getOrder)),

            async function EcommerceController_getOrder(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsEcommerceController_getOrder, request, response });

                const controller = new EcommerceController();

              await templateService.apiHandler({
                methodName: 'getOrder',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsEcommerceController_placeOrder: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"items":{"dataType":"array","array":{"dataType":"nestedObjectLiteral","nestedProperties":{"unitPrice":{"dataType":"double"},"name":{"dataType":"string"},"quantity":{"dataType":"double","required":true},"productId":{"dataType":"string","required":true}}},"required":true},"paymentChannel":{"ref":"PaymentChannel"},"couponCode":{"dataType":"string"},"pincode":{"dataType":"string"},"shippingAddress":{"dataType":"string","required":true},"customerMobile":{"dataType":"string","required":true},"customerName":{"dataType":"string","required":true},"customerId":{"dataType":"string"},"fulfillmentType":{"ref":"EcommerceFulfillmentType"},"facilityId":{"dataType":"string","required":true}}},
        };
        app.post('/api/v1/ecommerce/orders',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController)),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController.prototype.placeOrder)),

            async function EcommerceController_placeOrder(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsEcommerceController_placeOrder, request, response });

                const controller = new EcommerceController();

              await templateService.apiHandler({
                methodName: 'placeOrder',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsEcommerceController_updateStatus: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                orderId: {"in":"path","name":"orderId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"status":{"ref":"EcommerceOrderStatus","required":true}}},
        };
        app.put('/api/v1/ecommerce/orders/:orderId/status',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController)),
            ...(fetchMiddlewares<RequestHandler>(EcommerceController.prototype.updateStatus)),

            async function EcommerceController_updateStatus(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsEcommerceController_updateStatus, request, response });

                const controller = new EcommerceController();

              await templateService.apiHandler({
                methodName: 'updateStatus',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsDashboardController_getDashboard: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/dashboard',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(DashboardController)),
            ...(fetchMiddlewares<RequestHandler>(DashboardController.prototype.getDashboard)),

            async function DashboardController_getDashboard(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsDashboardController_getDashboard, request, response });

                const controller = new DashboardController();

              await templateService.apiHandler({
                methodName: 'getDashboard',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsCatalogController_listProducts: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                ecommerceOnly: {"in":"query","name":"ecommerceOnly","dataType":"boolean"},
                q: {"in":"query","name":"q","dataType":"string"},
                limit: {"in":"query","name":"limit","dataType":"double"},
        };
        app.get('/api/v1/catalog/products',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(CatalogController)),
            ...(fetchMiddlewares<RequestHandler>(CatalogController.prototype.listProducts)),

            async function CatalogController_listProducts(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsCatalogController_listProducts, request, response });

                const controller = new CatalogController();

              await templateService.apiHandler({
                methodName: 'listProducts',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsCatalogController_lookupBarcode: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                barcode: {"in":"path","name":"barcode","required":true,"dataType":"string"},
        };
        app.get('/api/v1/catalog/barcode-lookup/:barcode',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(CatalogController)),
            ...(fetchMiddlewares<RequestHandler>(CatalogController.prototype.lookupBarcode)),

            async function CatalogController_lookupBarcode(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsCatalogController_lookupBarcode, request, response });

                const controller = new CatalogController();

              await templateService.apiHandler({
                methodName: 'lookupBarcode',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsCatalogController_upsertProduct: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"ProductBody"},
        };
        app.post('/api/v1/catalog/products',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(CatalogController)),
            ...(fetchMiddlewares<RequestHandler>(CatalogController.prototype.upsertProduct)),

            async function CatalogController_upsertProduct(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsCatalogController_upsertProduct, request, response });

                const controller = new CatalogController();

              await templateService.apiHandler({
                methodName: 'upsertProduct',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsCatalogController_listDeadStock: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                facilityId: {"in":"query","name":"facilityId","dataType":"string"},
                idleDays: {"in":"query","name":"idleDays","dataType":"double"},
        };
        app.get('/api/v1/catalog/dead-stock',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(CatalogController)),
            ...(fetchMiddlewares<RequestHandler>(CatalogController.prototype.listDeadStock)),

            async function CatalogController_listDeadStock(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsCatalogController_listDeadStock, request, response });

                const controller = new CatalogController();

              await templateService.apiHandler({
                methodName: 'listDeadStock',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsCatalogController_discardProduct: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                productId: {"in":"path","name":"productId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","dataType":"nestedObjectLiteral","nestedProperties":{"reason":{"dataType":"string"}}},
        };
        app.post('/api/v1/catalog/products/:productId/discard',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(CatalogController)),
            ...(fetchMiddlewares<RequestHandler>(CatalogController.prototype.discardProduct)),

            async function CatalogController_discardProduct(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsCatalogController_discardProduct, request, response });

                const controller = new CatalogController();

              await templateService.apiHandler({
                methodName: 'discardProduct',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsCatalogController_restoreProduct: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                productId: {"in":"path","name":"productId","required":true,"dataType":"string"},
        };
        app.post('/api/v1/catalog/products/:productId/restore',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(CatalogController)),
            ...(fetchMiddlewares<RequestHandler>(CatalogController.prototype.restoreProduct)),

            async function CatalogController_restoreProduct(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsCatalogController_restoreProduct, request, response });

                const controller = new CatalogController();

              await templateService.apiHandler({
                methodName: 'restoreProduct',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsCatalogController_listOperators: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/catalog/operators',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(CatalogController)),
            ...(fetchMiddlewares<RequestHandler>(CatalogController.prototype.listOperators)),

            async function CatalogController_listOperators(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsCatalogController_listOperators, request, response });

                const controller = new CatalogController();

              await templateService.apiHandler({
                methodName: 'listOperators',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsCatalogController_upsertOperator: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"OperatorBody"},
        };
        app.post('/api/v1/catalog/operators',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(CatalogController)),
            ...(fetchMiddlewares<RequestHandler>(CatalogController.prototype.upsertOperator)),

            async function CatalogController_upsertOperator(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsCatalogController_upsertOperator, request, response });

                const controller = new CatalogController();

              await templateService.apiHandler({
                methodName: 'upsertOperator',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsCatalogController_listFacilities: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/catalog/facilities',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(CatalogController)),
            ...(fetchMiddlewares<RequestHandler>(CatalogController.prototype.listFacilities)),

            async function CatalogController_listFacilities(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsCatalogController_listFacilities, request, response });

                const controller = new CatalogController();

              await templateService.apiHandler({
                methodName: 'listFacilities',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsCatalogController_listSessions: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/catalog/sessions',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(CatalogController)),
            ...(fetchMiddlewares<RequestHandler>(CatalogController.prototype.listSessions)),

            async function CatalogController_listSessions(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsCatalogController_listSessions, request, response });

                const controller = new CatalogController();

              await templateService.apiHandler({
                methodName: 'listSessions',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsCatalogController_enrichImages: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","dataType":"nestedObjectLiteral","nestedProperties":{"force":{"dataType":"boolean"},"productIds":{"dataType":"array","array":{"dataType":"string"}},"limit":{"dataType":"double"}}},
        };
        app.post('/api/v1/catalog/enrich-images',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(CatalogController)),
            ...(fetchMiddlewares<RequestHandler>(CatalogController.prototype.enrichImages)),

            async function CatalogController_enrichImages(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsCatalogController_enrichImages, request, response });

                const controller = new CatalogController();

              await templateService.apiHandler({
                methodName: 'enrichImages',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsBarcodeController_resolveBarcode: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                facilityId: {"in":"query","name":"facilityId","required":true,"dataType":"string"},
                barcode: {"in":"path","name":"barcode","required":true,"dataType":"string"},
        };
        app.get('/api/v1/barcode/resolve/:barcode',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(BarcodeController)),
            ...(fetchMiddlewares<RequestHandler>(BarcodeController.prototype.resolveBarcode)),

            async function BarcodeController_resolveBarcode(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsBarcodeController_resolveBarcode, request, response });

                const controller = new BarcodeController();

              await templateService.apiHandler({
                methodName: 'resolveBarcode',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAuthController_login: Record<string, TsoaRoute.ParameterSchema> = {
                body: {"in":"body","name":"body","required":true,"ref":"LoginBody"},
        };
        app.post('/api/v1/auth/login',
            ...(fetchMiddlewares<RequestHandler>(AuthController)),
            ...(fetchMiddlewares<RequestHandler>(AuthController.prototype.login)),

            async function AuthController_login(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAuthController_login, request, response });

                const controller = new AuthController();

              await templateService.apiHandler({
                methodName: 'login',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAppearanceController_getSettings: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/appearance/settings',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(AppearanceController)),
            ...(fetchMiddlewares<RequestHandler>(AppearanceController.prototype.getSettings)),

            async function AppearanceController_getSettings(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAppearanceController_getSettings, request, response });

                const controller = new AppearanceController();

              await templateService.apiHandler({
                methodName: 'getSettings',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAppearanceController_updateSettings: Record<string, TsoaRoute.ParameterSchema> = {
                req: {"in":"request","name":"req","required":true,"dataType":"object"},
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"ref":"UpdateAppearanceBody"},
        };
        app.put('/api/v1/appearance/settings',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(AppearanceController)),
            ...(fetchMiddlewares<RequestHandler>(AppearanceController.prototype.updateSettings)),

            async function AppearanceController_updateSettings(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAppearanceController_updateSettings, request, response });

                const controller = new AppearanceController();

              await templateService.apiHandler({
                methodName: 'updateSettings',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAnalyticsController_getExpiryDashboard: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"path","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/analytics/expiry/:tenantId',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(AnalyticsController)),
            ...(fetchMiddlewares<RequestHandler>(AnalyticsController.prototype.getExpiryDashboard)),

            async function AnalyticsController_getExpiryDashboard(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAnalyticsController_getExpiryDashboard, request, response });

                const controller = new AnalyticsController();

              await templateService.apiHandler({
                methodName: 'getExpiryDashboard',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAdminReleaseController_publishManifest: Record<string, TsoaRoute.ParameterSchema> = {
                body: {"in":"body","name":"body","required":true,"ref":"PublishManifestBody"},
                releaseSecret: {"in":"header","name":"x-release-secret","dataType":"string"},
                importSecret: {"in":"header","name":"x-import-secret","dataType":"string"},
        };
        app.post('/api/v1/admin/releases/manifest',
            ...(fetchMiddlewares<RequestHandler>(AdminReleaseController)),
            ...(fetchMiddlewares<RequestHandler>(AdminReleaseController.prototype.publishManifest)),

            async function AdminReleaseController_publishManifest(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAdminReleaseController_publishManifest, request, response });

                const controller = new AdminReleaseController();

              await templateService.apiHandler({
                methodName: 'publishManifest',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAdminReleaseController_listFiles: Record<string, TsoaRoute.ParameterSchema> = {
                releaseSecret: {"in":"header","name":"x-release-secret","dataType":"string"},
                importSecret: {"in":"header","name":"x-import-secret","dataType":"string"},
        };
        app.get('/api/v1/admin/releases/files',
            ...(fetchMiddlewares<RequestHandler>(AdminReleaseController)),
            ...(fetchMiddlewares<RequestHandler>(AdminReleaseController.prototype.listFiles)),

            async function AdminReleaseController_listFiles(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAdminReleaseController_listFiles, request, response });

                const controller = new AdminReleaseController();

              await templateService.apiHandler({
                methodName: 'listFiles',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAdminReleaseController_pruneFiles: Record<string, TsoaRoute.ParameterSchema> = {
                releaseSecret: {"in":"header","name":"x-release-secret","dataType":"string"},
                importSecret: {"in":"header","name":"x-import-secret","dataType":"string"},
                dryRun: {"in":"query","name":"dryRun","dataType":"boolean"},
        };
        app.post('/api/v1/admin/releases/prune',
            ...(fetchMiddlewares<RequestHandler>(AdminReleaseController)),
            ...(fetchMiddlewares<RequestHandler>(AdminReleaseController.prototype.pruneFiles)),

            async function AdminReleaseController_pruneFiles(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAdminReleaseController_pruneFiles, request, response });

                const controller = new AdminReleaseController();

              await templateService.apiHandler({
                methodName: 'pruneFiles',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAdminImportController_bootstrap: Record<string, TsoaRoute.ParameterSchema> = {
                importSecret: {"in":"header","name":"x-import-secret","dataType":"string"},
        };
        app.post('/api/v1/admin/bootstrap',
            ...(fetchMiddlewares<RequestHandler>(AdminImportController)),
            ...(fetchMiddlewares<RequestHandler>(AdminImportController.prototype.bootstrap)),

            async function AdminImportController_bootstrap(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAdminImportController_bootstrap, request, response });

                const controller = new AdminImportController();

              await templateService.apiHandler({
                methodName: 'bootstrap',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAdminImportController_importStock: Record<string, TsoaRoute.ParameterSchema> = {
                body: {"in":"body","name":"body","required":true,"ref":"ImportBatchBody"},
                importSecret: {"in":"header","name":"x-import-secret","dataType":"string"},
        };
        app.post('/api/v1/admin/import-stock',
            ...(fetchMiddlewares<RequestHandler>(AdminImportController)),
            ...(fetchMiddlewares<RequestHandler>(AdminImportController.prototype.importStock)),

            async function AdminImportController_importStock(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAdminImportController_importStock, request, response });

                const controller = new AdminImportController();

              await templateService.apiHandler({
                methodName: 'importStock',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAdminImportController_importStats: Record<string, TsoaRoute.ParameterSchema> = {
                importSecret: {"in":"header","name":"x-import-secret","dataType":"string"},
        };
        app.get('/api/v1/admin/import-stats',
            ...(fetchMiddlewares<RequestHandler>(AdminImportController)),
            ...(fetchMiddlewares<RequestHandler>(AdminImportController.prototype.importStats)),

            async function AdminImportController_importStats(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAdminImportController_importStats, request, response });

                const controller = new AdminImportController();

              await templateService.apiHandler({
                methodName: 'importStats',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAdminImportController_importHistoricalSales: Record<string, TsoaRoute.ParameterSchema> = {
                body: {"in":"body","name":"body","required":true,"ref":"ImportHistoricalSalesBody"},
                importSecret: {"in":"header","name":"x-import-secret","dataType":"string"},
        };
        app.post('/api/v1/admin/import-historical-sales',
            ...(fetchMiddlewares<RequestHandler>(AdminImportController)),
            ...(fetchMiddlewares<RequestHandler>(AdminImportController.prototype.importHistoricalSales)),

            async function AdminImportController_importHistoricalSales(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAdminImportController_importHistoricalSales, request, response });

                const controller = new AdminImportController();

              await templateService.apiHandler({
                methodName: 'importHistoricalSales',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 200,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAdminImportController_salesImportStats: Record<string, TsoaRoute.ParameterSchema> = {
                importSecret: {"in":"header","name":"x-import-secret","dataType":"string"},
        };
        app.get('/api/v1/admin/sales-import-stats',
            ...(fetchMiddlewares<RequestHandler>(AdminImportController)),
            ...(fetchMiddlewares<RequestHandler>(AdminImportController.prototype.salesImportStats)),

            async function AdminImportController_salesImportStats(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAdminImportController_salesImportStats, request, response });

                const controller = new AdminImportController();

              await templateService.apiHandler({
                methodName: 'salesImportStats',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAccountController_heads: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
        };
        app.get('/api/v1/accounts/heads',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(AccountController)),
            ...(fetchMiddlewares<RequestHandler>(AccountController.prototype.heads)),

            async function AccountController_heads(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAccountController_heads, request, response });

                const controller = new AccountController();

              await templateService.apiHandler({
                methodName: 'heads',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAccountController_upsertHead: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"isActive":{"dataType":"boolean"},"openingBalance":{"dataType":"double"},"nature":{"dataType":"string"},"groupName":{"dataType":"string","required":true},"name":{"dataType":"string","required":true},"id":{"dataType":"string"}}},
        };
        app.post('/api/v1/accounts/heads',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(AccountController)),
            ...(fetchMiddlewares<RequestHandler>(AccountController.prototype.upsertHead)),

            async function AccountController_upsertHead(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAccountController_upsertHead, request, response });

                const controller = new AccountController();

              await templateService.apiHandler({
                methodName: 'upsertHead',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAccountController_entries: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                partyType: {"in":"query","name":"partyType","ref":"PartyType"},
        };
        app.get('/api/v1/accounts/entries',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(AccountController)),
            ...(fetchMiddlewares<RequestHandler>(AccountController.prototype.entries)),

            async function AccountController_entries(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAccountController_entries, request, response });

                const controller = new AccountController();

              await templateService.apiHandler({
                methodName: 'entries',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: undefined,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        const argsAccountController_createEntry: Record<string, TsoaRoute.ParameterSchema> = {
                tenantId: {"in":"query","name":"tenantId","required":true,"dataType":"string"},
                body: {"in":"body","name":"body","required":true,"dataType":"nestedObjectLiteral","nestedProperties":{"referenceNo":{"dataType":"string"},"narration":{"dataType":"string"},"paymentMode":{"dataType":"string"},"amount":{"dataType":"double","required":true},"entryDate":{"dataType":"string","required":true},"partyName":{"dataType":"string"},"partyId":{"dataType":"string"},"partyType":{"ref":"PartyType"},"accountHeadId":{"dataType":"string"},"entryType":{"ref":"AccountEntryType","required":true}}},
        };
        app.post('/api/v1/accounts/entries',
            authenticateMiddleware([{"tenantHeader":[]}]),
            ...(fetchMiddlewares<RequestHandler>(AccountController)),
            ...(fetchMiddlewares<RequestHandler>(AccountController.prototype.createEntry)),

            async function AccountController_createEntry(request: ExRequest, response: ExResponse, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            let validatedArgs: any[] = [];
            try {
                validatedArgs = templateService.getValidatedArgs({ args: argsAccountController_createEntry, request, response });

                const controller = new AccountController();

              await templateService.apiHandler({
                methodName: 'createEntry',
                controller,
                response,
                next,
                validatedArgs,
                successStatus: 201,
              });
            } catch (err) {
                return next(err);
            }
        });
        // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa


    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

    function authenticateMiddleware(security: TsoaRoute.Security[] = []) {
        return async function runAuthenticationMiddleware(request: any, response: any, next: any) {

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            // keep track of failed auth attempts so we can hand back the most
            // recent one.  This behavior was previously existing so preserving it
            // here
            const failedAttempts: any[] = [];
            const pushAndRethrow = (error: any) => {
                failedAttempts.push(error);
                throw error;
            };

            const secMethodOrPromises: Promise<any>[] = [];
            for (const secMethod of security) {
                if (Object.keys(secMethod).length > 1) {
                    const secMethodAndPromises: Promise<any>[] = [];

                    for (const name in secMethod) {
                        secMethodAndPromises.push(
                            expressAuthenticationRecasted(request, name, secMethod[name], response)
                                .catch(pushAndRethrow)
                        );
                    }

                    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

                    secMethodOrPromises.push(Promise.all(secMethodAndPromises)
                        .then(users => { return users[0]; }));
                } else {
                    for (const name in secMethod) {
                        secMethodOrPromises.push(
                            expressAuthenticationRecasted(request, name, secMethod[name], response)
                                .catch(pushAndRethrow)
                        );
                    }
                }
            }

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

            try {
                request['user'] = await Promise.any(secMethodOrPromises);

                // Response was sent in middleware, abort
                if (response.writableEnded) {
                    return;
                }

                next();
            }
            catch(err) {
                // Show most recent error as response
                const error = failedAttempts.pop();
                error.status = error.status || 401;

                // Response was sent in middleware, abort
                if (response.writableEnded) {
                    return;
                }
                next(error);
            }

            // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
        }
    }

    // WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa
}

// WARNING: This file was auto-generated with tsoa. Please do not modify it. Re-run tsoa to re-generate this file: https://github.com/lukeautry/tsoa

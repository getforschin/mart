import {
  Body,
  Controller,
  Get,
  Path,
  Post,
  Put,
  Query,
  Route,
  Security,
  SuccessResponse,
  Tags,
} from 'tsoa';
import { erpService } from '../core/services/erp.service';
import { GstMode, Purchase, PurchaseStatus } from '../models';

interface PurchaseItemBody {
  productId?: string;
  productName: string;
  barcode?: string;
  sku?: string;
  brand?: string;
  category?: string;
  hsnCode?: string;
  quantity: number;
  purchaseRate: number;
  mrp: number;
  saleRate: number;
  gstPercent?: number;
  isNewProduct?: boolean;
}

interface PurchaseBody {
  facilityId: string;
  supplierId: string;
  invoiceNumber?: string;
  invoiceDate: string;
  gstMode?: GstMode;
  remark?: string;
  status?: PurchaseStatus;
  otherCharges?: number;
  paidAmount?: number;
  paymentMode?: string;
  items: PurchaseItemBody[];
}

/** Full replacement of a saved purchase's lines; header fields are optional (omit = keep). */
interface PurchaseUpdateBody {
  facilityId?: string;
  supplierId?: string;
  invoiceNumber?: string | null;
  invoiceDate?: string;
  remark?: string | null;
  paidAmount?: number;
  paymentMode?: string;
  items: PurchaseItemBody[];
}

/** Goods sent back to a supplier (debit note): reduces stock and the supplier's due. */
interface PurchaseReturnBody {
  facilityId: string;
  supplierId: string;
  debitNoteNumber?: string;
  returnDate: string;
  remark?: string;
  items: PurchaseItemBody[];
}

@Route('api/v1/purchases')
@Tags('Purchases')
export class PurchaseController extends Controller {
  @Get()
  @Security('tenantHeader')
  public async list(@Query() tenantId: string): Promise<Purchase[]> {
    return erpService.listPurchases(tenantId);
  }

  /** Purchase history of one product across all bills (date, supplier, qty, rate, MRP, sale rate). */
  @Get('by-product/{productId}')
  @Security('tenantHeader')
  public async productHistory(
    @Path() productId: string,
    @Query() tenantId: string,
    @Query() from?: string,
    @Query() to?: string,
    @Query() supplierId?: string,
    @Query() facilityId?: string,
  ): Promise<Array<Record<string, unknown>>> {
    return erpService.getProductPurchaseHistory(tenantId, productId, {
      from,
      to,
      supplierId,
      facilityId,
    });
  }

  @Post()
  @Security('tenantHeader')
  @SuccessResponse(201, 'Created')
  public async create(@Query() tenantId: string, @Body() body: PurchaseBody): Promise<Purchase> {
    this.setStatus(201);
    return erpService.createPurchase(tenantId, body);
  }

  /** Return goods to a supplier. Stock of the exact MRP + cost lot goes down, supplier due goes down. */
  @Post('returns')
  @Security('tenantHeader')
  @SuccessResponse(201, 'Created')
  public async createReturn(@Query() tenantId: string, @Body() body: PurchaseReturnBody): Promise<Purchase> {
    this.setStatus(201);
    return erpService.createPurchaseReturn(tenantId, body);
  }

  /** Edit a saved purchase: stock, supplier due and ledger are reversed and re-applied safely. */
  @Put('{purchaseId}')
  @Security('tenantHeader')
  public async update(
    @Path() purchaseId: string,
    @Query() tenantId: string,
    @Body() body: PurchaseUpdateBody,
  ): Promise<Purchase> {
    return erpService.updatePurchase(tenantId, purchaseId, body);
  }
}

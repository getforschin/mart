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
import { OrderInvoice, OrderOriginSource, PaymentChannel } from '../models';

interface SaleBody {
  facilityId: string;
  cashierId: string;
  customerMobile?: string;
  customerName?: string;
  customerId?: string;
  paymentChannel: PaymentChannel;
  originSource: OrderOriginSource;
  discountTotal?: number;
  saleType?: string;
  returnOfInvoiceId?: string;
  amountTendered?: number;
  items: Array<{
    productId: string;
    lotId: string;
    quantity: number;
    unitPrice: number;
    mrp?: number;
    discountPercent?: number;
    discountAmount?: number;
  }>;
}

interface AmendSaleBody {
  facilityId: string;
  saleType?: string;
  paymentChannel: PaymentChannel;
  customerMobile?: string;
  customerName?: string;
  customerId?: string;
  discountTotal?: number;
  billDiscountPercent?: number;
  roundOff?: number;
  amountTendered?: number;
  remark?: string;
  items: Array<{
    id?: string;
    productId: string;
    lotId: string;
    quantity: number;
    unitPrice: number;
    mrp?: number;
    discountPercent?: number;
    discountAmount?: number;
    barcode?: string;
    batchNumber?: string;
  }>;
}

@Route('api/v1/sales')
@Tags('Sales')
export class SalesController extends Controller {
  @Get()
  @Security('tenantHeader')
  public async list(
    @Query() tenantId: string,
    @Query() limit?: number,
    @Query() from?: string,
    @Query() to?: string,
    @Query() query?: string,
    @Query() customerId?: string,
    @Query() customerMobile?: string,
    @Query() sortBy?: string,
    @Query() sortDir?: string,
  ): Promise<OrderInvoice[]> {
    return erpService.listSales(tenantId, limit, {
      from,
      to,
      query,
      customerId,
      customerMobile,
      sortBy,
      sortDir,
    });
  }

  @Get('{invoiceId}')
  @Security('tenantHeader')
  public async getOne(
    @Query() tenantId: string,
    @Path() invoiceId: string,
  ): Promise<OrderInvoice> {
    return erpService.getSale(tenantId, invoiceId);
  }

  @Post()
  @Security('tenantHeader')
  @SuccessResponse(201, 'Created')
  public async create(@Query() tenantId: string, @Body() body: SaleBody): Promise<OrderInvoice> {
    this.setStatus(201);
    return erpService.createSale(tenantId, body);
  }

  @Put('{invoiceId}')
  @Security('tenantHeader')
  public async amend(
    @Query() tenantId: string,
    @Path() invoiceId: string,
    @Body() body: AmendSaleBody,
  ): Promise<OrderInvoice> {
    return erpService.amendSale(tenantId, invoiceId, body);
  }
}

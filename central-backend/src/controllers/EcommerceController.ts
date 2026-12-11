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
import {
  ecommerceService,
  type CartValidateResult,
  type StorefrontCatalogProduct,
} from '../core/services/ecommerce.service';
import {
  Coupon,
  EcommerceFulfillmentType,
  EcommerceOrder,
  EcommerceOrderStatus,
  PaymentChannel,
} from '../models';

@Route('api/v1/ecommerce')
@Tags('Ecommerce')
export class EcommerceController extends Controller {
  /**
   * Facility-scoped storefront catalog: live lot stock + saleRate/mrp + image meta.
   */
  @Get('catalog')
  @Security('tenantHeader')
  public async catalog(
    @Query() tenantId: string,
    @Query() facilityId: string,
    @Query() category?: string,
    @Query() q?: string,
  ): Promise<StorefrontCatalogProduct[]> {
    return ecommerceService.listStorefrontCatalog(tenantId, facilityId, { category, q });
  }

  /**
   * Re-check stock + server prices before checkout drawer submit.
   */
  @Post('cart/validate')
  @Security('tenantHeader')
  public async validateCart(
    @Query() tenantId: string,
    @Body()
    body: {
      facilityId: string;
      items: Array<{ productId: string; quantity: number }>;
    },
  ): Promise<CartValidateResult> {
    return ecommerceService.validateCart(tenantId, body.facilityId, body.items);
  }

  @Get('coupons')
  @Security('tenantHeader')
  public async coupons(@Query() tenantId: string): Promise<Coupon[]> {
    return ecommerceService.listCoupons(tenantId);
  }

  @Post('coupons')
  @Security('tenantHeader')
  @SuccessResponse(201, 'Created')
  public async upsertCoupon(
    @Query() tenantId: string,
    @Body()
    body: {
      id?: string;
      code: string;
      title: string;
      percentOff?: number;
      flatOff?: number;
      minOrderAmount?: number;
      validFrom?: string;
      validTo?: string;
      isActive?: boolean;
    },
  ): Promise<Coupon> {
    this.setStatus(201);
    return ecommerceService.upsertCoupon(tenantId, body);
  }

  @Get('orders')
  @Security('tenantHeader')
  public async orders(
    @Query() tenantId: string,
    @Query() facilityId?: string,
    @Query() status?: EcommerceOrderStatus,
  ): Promise<EcommerceOrder[]> {
    return ecommerceService.listOrders(tenantId, { facilityId, status });
  }

  @Get('orders/{orderId}')
  @Security('tenantHeader')
  public async getOrder(
    @Query() tenantId: string,
    @Path() orderId: string,
  ): Promise<EcommerceOrder> {
    return ecommerceService.getOrder(tenantId, orderId);
  }

  /**
   * Place Q-commerce order with ACID FIFO lot allocation + stock deduction.
   * Canonical path for delivery/status UX (not POST /sales).
   */
  @Post('orders')
  @Security('tenantHeader')
  @SuccessResponse(201, 'Created')
  public async placeOrder(
    @Query() tenantId: string,
    @Body()
    body: {
      facilityId: string;
      fulfillmentType?: EcommerceFulfillmentType;
      customerId?: string;
      customerName: string;
      customerMobile: string;
      shippingAddress: string;
      pincode?: string;
      couponCode?: string;
      paymentChannel?: PaymentChannel;
      /** Client may send unitPrice/name for display; server re-prices from saleRate. */
      items: Array<{ productId: string; quantity: number; name?: string; unitPrice?: number }>;
    },
  ): Promise<EcommerceOrder> {
    this.setStatus(201);
    return ecommerceService.placeOrder(tenantId, {
      facilityId: body.facilityId,
      fulfillmentType: body.fulfillmentType,
      customerId: body.customerId,
      customerName: body.customerName,
      customerMobile: body.customerMobile,
      shippingAddress: body.shippingAddress,
      pincode: body.pincode,
      couponCode: body.couponCode,
      paymentChannel: body.paymentChannel,
      items: body.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
    });
  }

  @Put('orders/{orderId}/status')
  @Security('tenantHeader')
  public async updateStatus(
    @Query() tenantId: string,
    @Path() orderId: string,
    @Body() body: { status: EcommerceOrderStatus },
  ): Promise<EcommerceOrder> {
    return ecommerceService.updateStatus(tenantId, orderId, body.status);
  }
}

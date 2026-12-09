import {
  Body,
  Controller,
  Get,
  Path,
  Patch,
  Post,
  Query,
  Request,
  Route,
  Security,
  SuccessResponse,
  Tags,
} from 'tsoa';
import type { Request as ExpressRequest } from 'express';
import {
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../models';
import type { AuthenticatedRequest } from '../core/security/authentication';
import {
  supportService,
  type SupportStatsDto,
  type SupportTicketDetailDto,
  type SupportTicketDto,
} from '../core/services/support.service';
import { createAppError } from '../core/interceptors/error-handler.middleware';

interface CreateTicketBody {
  category: SupportTicketCategory;
  priority?: SupportTicketPriority;
  subject: string;
  body: string;
}

interface ReplyBody {
  body: string;
}

interface UpdateStatusBody {
  status: SupportTicketStatus;
  closeNote?: string;
}

function actorFromRequest(req: ExpressRequest) {
  const auth = req as AuthenticatedRequest;
  if (!auth.userId || !auth.userRole || !auth.tenantId) {
    throw createAppError('Authentication required', 401, 'UNAUTHORIZED');
  }
  return {
    userId: auth.userId,
    role: auth.userRole,
    tenantId: auth.tenantId,
  };
}

@Route('api/v1/support')
@Tags('Support')
export class SupportController extends Controller {
  @Post('tickets')
  @Security('tenantHeader')
  @SuccessResponse(201, 'Created')
  public async createTicket(
    @Request() req: ExpressRequest,
    @Query() tenantId: string,
    @Body() body: CreateTicketBody,
  ): Promise<SupportTicketDetailDto> {
    void tenantId;
    this.setStatus(201);
    return supportService.createTicket(actorFromRequest(req), body);
  }

  @Get('tickets')
  @Security('tenantHeader')
  public async listTickets(
    @Request() req: ExpressRequest,
    @Query() tenantId: string,
    @Query() status?: SupportTicketStatus,
    @Query() category?: SupportTicketCategory,
    @Query() query?: string,
    @Query() allTenants?: boolean,
    @Query() filterTenantId?: string,
  ): Promise<SupportTicketDto[]> {
    void tenantId;
    return supportService.listTickets(actorFromRequest(req), {
      status,
      category,
      query,
      allTenants,
      filterTenantId,
    });
  }

  @Get('tickets/{ticketId}')
  @Security('tenantHeader')
  public async getTicket(
    @Request() req: ExpressRequest,
    @Query() tenantId: string,
    @Path() ticketId: string,
  ): Promise<SupportTicketDetailDto> {
    void tenantId;
    return supportService.getTicket(actorFromRequest(req), ticketId);
  }

  @Post('tickets/{ticketId}/messages')
  @Security('tenantHeader')
  @SuccessResponse(201, 'Created')
  public async addMessage(
    @Request() req: ExpressRequest,
    @Query() tenantId: string,
    @Path() ticketId: string,
    @Body() body: ReplyBody,
  ): Promise<SupportTicketDetailDto> {
    void tenantId;
    this.setStatus(201);
    return supportService.addMessage(actorFromRequest(req), ticketId, body.body);
  }

  @Patch('tickets/{ticketId}/status')
  @Security('tenantHeader')
  public async updateStatus(
    @Request() req: ExpressRequest,
    @Query() tenantId: string,
    @Path() ticketId: string,
    @Body() body: UpdateStatusBody,
  ): Promise<SupportTicketDetailDto> {
    void tenantId;
    return supportService.updateStatus(actorFromRequest(req), ticketId, body.status, body.closeNote);
  }

  @Get('stats')
  @Security('tenantHeader')
  public async getStats(
    @Request() req: ExpressRequest,
    @Query() tenantId: string,
    @Query() allTenants?: boolean,
  ): Promise<SupportStatsDto> {
    void tenantId;
    return supportService.getStats(actorFromRequest(req), allTenants);
  }
}

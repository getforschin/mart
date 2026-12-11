import {
  Body,
  Controller,
  Get,
  Put,
  Query,
  Request,
  Route,
  Security,
  Tags,
} from 'tsoa';
import type { Request as ExpressRequest } from 'express';
import type { AuthenticatedRequest } from '../core/security/authentication';
import { createAppError } from '../core/interceptors/error-handler.middleware';
import {
  appearanceService,
  type AppearanceColorScheme,
  type AppearanceLocale,
  type AppearanceSettingsDto,
} from '../core/services/appearance.service';

interface UpdateAppearanceBody {
  colorScheme?: AppearanceColorScheme;
  locale?: AppearanceLocale;
}

function actorFromRequest(req: ExpressRequest): { userId: string; role: string; tenantId: string } {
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

@Route('api/v1/appearance')
@Tags('Appearance')
export class AppearanceController extends Controller {
  @Get('settings')
  @Security('tenantHeader')
  public async getSettings(@Query() tenantId: string): Promise<AppearanceSettingsDto> {
    return appearanceService.getSettings(tenantId);
  }

  @Put('settings')
  @Security('tenantHeader')
  public async updateSettings(
    @Request() req: ExpressRequest,
    @Query() tenantId: string,
    @Body() body: UpdateAppearanceBody,
  ): Promise<AppearanceSettingsDto> {
    const actor = actorFromRequest(req);
    return appearanceService.updateSettings(tenantId, actor, body);
  }
}

import { Controller, Get, Request, Route, SuccessResponse, Tags } from 'tsoa';
import type { Request as ExpressRequest } from 'express';
import {
  posReleaseService,
  type PosReleaseLatestResponse,
} from '../core/services/pos-release.service';

function resolvePublicBase(req: ExpressRequest): string {
  const configured = process.env.PUBLIC_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto =
    (typeof protoHeader === 'string' ? protoHeader.split(',')[0] : undefined)?.trim() ||
    req.protocol ||
    'https';
  const host = req.get('host') ?? 'localhost:3000';
  return `${proto}://${host}`;
}

@Route('api/v1/pos/releases')
@Tags('PosReleases')
export class PosReleaseController extends Controller {
  /**
   * Public latest POS release metadata for admin Downloads UI and portable “new version” notices.
   * Binaries and latest.yml are served separately under /pos-releases/.
   */
  @Get('latest')
  @SuccessResponse(200, 'Latest POS release')
  public async getLatest(@Request() req: ExpressRequest): Promise<PosReleaseLatestResponse> {
    this.setStatus(200);
    return posReleaseService.toLatestResponse(resolvePublicBase(req));
  }
}

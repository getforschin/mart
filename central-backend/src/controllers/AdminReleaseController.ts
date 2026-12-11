import { Body, Controller, Get, Header, Post, Query, Route, SuccessResponse, Tags } from 'tsoa';
import {
  posReleaseService,
  type PosReleaseManifest,
} from '../core/services/pos-release.service';

interface PublishManifestBody {
  version: string;
  buildDate: string;
  productName?: string;
  changelog?: string[];
  comingSoon?: string[];
  minSupportedVersion?: string;
  mandatory?: boolean;
  downloads?: {
    setupExe?: string | null;
    portableExe?: string | null;
    pdfGuide?: string | null;
    featuresPdf?: string | null;
    readme?: string | null;
    latestYml?: string | null;
  };
  history?: Array<{
    version: string;
    buildDate: string;
    changelog: string[];
  }>;
}

interface PublishManifestResponse {
  ok: true;
  manifest: PosReleaseManifest;
  files: string[];
}

interface ListReleaseFilesResponse {
  files: string[];
  filesWithSizes?: Array<{ name: string; bytes: number }>;
  releasesDir: string;
  manifest: PosReleaseManifest;
}

interface PruneReleaseFilesResponse {
  ok: true;
  dryRun: boolean;
  kept: string[];
  deleted: string[];
  freedBytes: number;
  files: string[];
}

@Route('api/v1/admin/releases')
@Tags('AdminReleases')
export class AdminReleaseController extends Controller {
  /**
   * Replace manifest.json on the POS releases volume.
   * Auth: x-release-secret (or x-import-secret) must match RELEASE_PUBLISH_SECRET / IMPORT_SECRET.
   */
  @Post('manifest')
  @SuccessResponse(200, 'Manifest published')
  public async publishManifest(
    @Body() body: PublishManifestBody,
    @Header('x-release-secret') releaseSecret?: string,
    @Header('x-import-secret') importSecret?: string,
  ): Promise<PublishManifestResponse> {
    posReleaseService.assertPublishSecret(releaseSecret ?? importSecret);
    const previous = posReleaseService.readManifest();
    const history = body.history ?? [
      ...(previous.version !== '0.0.0' && previous.version !== body.version
        ? [
            {
              version: previous.version,
              buildDate: previous.buildDate,
              changelog: previous.changelog,
            },
          ]
        : []),
      ...previous.history.filter((entry) => entry.version !== body.version),
    ].slice(0, 20);

    const manifest = posReleaseService.writeManifest({
      version: body.version,
      buildDate: body.buildDate,
      productName: body.productName,
      changelog: body.changelog,
      comingSoon: body.comingSoon,
      minSupportedVersion: body.minSupportedVersion,
      mandatory: body.mandatory,
      downloads: body.downloads
        ? {
            setupExe: body.downloads.setupExe ?? null,
            portableExe: body.downloads.portableExe ?? null,
            pdfGuide: body.downloads.pdfGuide ?? null,
            featuresPdf: body.downloads.featuresPdf ?? null,
            readme: body.downloads.readme ?? null,
            latestYml: body.downloads.latestYml ?? 'latest.yml',
          }
        : undefined,
      history,
    });

    this.setStatus(200);
    return {
      ok: true,
      manifest,
      files: posReleaseService.listFiles(),
    };
  }

  @Get('files')
  @SuccessResponse(200, 'Release files')
  public async listFiles(
    @Header('x-release-secret') releaseSecret?: string,
    @Header('x-import-secret') importSecret?: string,
  ): Promise<ListReleaseFilesResponse> {
    posReleaseService.assertPublishSecret(releaseSecret ?? importSecret);
    this.setStatus(200);
    return {
      files: posReleaseService.listFiles(),
      filesWithSizes: posReleaseService.listFilesWithSizes(),
      releasesDir: posReleaseService.getReleasesDir(),
      manifest: posReleaseService.readManifest(),
    };
  }

  /**
   * Delete every release artifact except the current latest (manifest + latest.yml).
   * Use this when the Railway POS volume is nearly full from old Setup/portable EXEs.
   */
  @Post('prune')
  @SuccessResponse(200, 'Old release files pruned')
  public async pruneFiles(
    @Header('x-release-secret') releaseSecret?: string,
    @Header('x-import-secret') importSecret?: string,
    @Query() dryRun?: boolean,
  ): Promise<PruneReleaseFilesResponse> {
    posReleaseService.assertPublishSecret(releaseSecret ?? importSecret);
    const result = posReleaseService.pruneToLatest({ dryRun: Boolean(dryRun) });
    this.setStatus(200);
    return {
      ok: true,
      dryRun: result.dryRun,
      kept: result.kept,
      deleted: result.deleted,
      freedBytes: result.freedBytes,
      files: posReleaseService.listFiles(),
    };
  }
}

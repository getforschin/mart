import { getDataSource } from '../database/data-source';
import { Facility } from '../../models';
import { createAppError } from '../interceptors/error-handler.middleware';

/** Ensures facilityId belongs to the active tenant. */
export async function assertFacilityInTenant(
  tenantId: string,
  facilityId: string | null | undefined,
): Promise<Facility> {
  if (!facilityId || typeof facilityId !== 'string' || facilityId.trim().length === 0) {
    throw createAppError('facilityId is required', 400, 'FACILITY_REQUIRED');
  }
  const facility = await getDataSource().getRepository(Facility).findOne({
    where: { id: facilityId.trim(), tenantId },
  });
  if (!facility) {
    throw createAppError(
      `Facility ${facilityId} does not belong to tenant ${tenantId}`,
      403,
      'FACILITY_TENANT_MISMATCH',
      { facilityId, tenantId },
    );
  }
  return facility;
}

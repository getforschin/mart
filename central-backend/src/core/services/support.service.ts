import { In } from 'typeorm';
import { getDataSource } from '../database/data-source';
import { createAppError } from '../interceptors/error-handler.middleware';
import {
  SupportTicket,
  SupportTicketMessage,
  Tenant,
  User,
  UserRole,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../../models';

const SUBMIT_ROLES = new Set<string>([UserRole.STORE_MANAGER, UserRole.MART_ADMIN, UserRole.SUPERADMIN]);
const HANDLE_ROLES = new Set<string>([UserRole.MART_ADMIN, UserRole.SUPERADMIN]);

export interface SupportActor {
  userId: string;
  role: string;
  tenantId: string;
  fullName?: string;
}

export interface CreateSupportTicketInput {
  category: SupportTicketCategory;
  priority?: SupportTicketPriority;
  subject: string;
  body: string;
}

export interface SupportTicketListFilters {
  status?: SupportTicketStatus;
  category?: SupportTicketCategory;
  query?: string;
  allTenants?: boolean;
  filterTenantId?: string;
}

export interface SupportTicketDto {
  id: string;
  tenantId: string;
  tenantName?: string | null;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  status: SupportTicketStatus;
  subject: string;
  createdByUserId: string;
  createdByName: string;
  createdByRole: string;
  assigneeUserId: string | null;
  assigneeName: string | null;
  closedAt: string | null;
  closedByUserId: string | null;
  closeNote: string | null;
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
}

export interface SupportMessageDto {
  id: string;
  ticketId: string;
  authorUserId: string;
  authorName: string;
  authorRole: string;
  body: string;
  isInternal: boolean;
  createdAt: string;
}

export interface SupportTicketDetailDto extends SupportTicketDto {
  messages: SupportMessageDto[];
}

export interface SupportStatsDto {
  open: number;
  inProgress: number;
  waitingOnClient: number;
  resolved: number;
  closed: number;
  total: number;
}

function toIso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function mapTicket(
  ticket: SupportTicket,
  extras?: { tenantName?: string | null; messageCount?: number },
): SupportTicketDto {
  return {
    id: ticket.id,
    tenantId: ticket.tenantId,
    tenantName: extras?.tenantName ?? null,
    category: ticket.category,
    priority: ticket.priority,
    status: ticket.status,
    subject: ticket.subject,
    createdByUserId: ticket.createdByUserId,
    createdByName: ticket.createdByName,
    createdByRole: ticket.createdByRole,
    assigneeUserId: ticket.assigneeUserId,
    assigneeName: ticket.assigneeName,
    closedAt: toIso(ticket.closedAt),
    closedByUserId: ticket.closedByUserId,
    closeNote: ticket.closeNote,
    lastActivityAt: toIso(ticket.lastActivityAt),
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
    messageCount: extras?.messageCount,
  };
}

function mapMessage(message: SupportTicketMessage): SupportMessageDto {
  return {
    id: message.id,
    ticketId: message.ticketId,
    authorUserId: message.authorUserId,
    authorName: message.authorName,
    authorRole: message.authorRole,
    body: message.body,
    isInternal: message.isInternal,
    createdAt: message.createdAt.toISOString(),
  };
}

function assertSubmitter(actor: SupportActor): void {
  if (!SUBMIT_ROLES.has(actor.role)) {
    throw createAppError(
      `Role ${actor.role} cannot create support tickets`,
      403,
      'INSUFFICIENT_PERMISSIONS',
    );
  }
}

function assertHandler(actor: SupportActor): void {
  if (!HANDLE_ROLES.has(actor.role)) {
    throw createAppError(
      `Role ${actor.role} cannot manage support tickets`,
      403,
      'INSUFFICIENT_PERMISSIONS',
    );
  }
}

function isSuperAdmin(actor: SupportActor): boolean {
  return actor.role === UserRole.SUPERADMIN;
}

async function resolveActorName(actor: SupportActor): Promise<string> {
  if (actor.fullName?.trim()) return actor.fullName.trim();
  const user = await getDataSource().getRepository(User).findOne({ where: { id: actor.userId } });
  return user?.fullName ?? 'Unknown user';
}

class SupportService {
  async createTicket(actor: SupportActor, input: CreateSupportTicketInput): Promise<SupportTicketDetailDto> {
    assertSubmitter(actor);
    const subject = input.subject?.trim() ?? '';
    const body = input.body?.trim() ?? '';
    if (!subject) {
      throw createAppError('Subject is required', 400, 'VALIDATION_ERROR');
    }
    if (!body) {
      throw createAppError('Description is required', 400, 'VALIDATION_ERROR');
    }
    if (!Object.values(SupportTicketCategory).includes(input.category)) {
      throw createAppError('Invalid category', 400, 'VALIDATION_ERROR');
    }

    const priority = input.priority ?? SupportTicketPriority.NORMAL;
    if (!Object.values(SupportTicketPriority).includes(priority)) {
      throw createAppError('Invalid priority', 400, 'VALIDATION_ERROR');
    }

    const now = new Date();
    const authorName = await resolveActorName(actor);
    const ds = getDataSource();

    return ds.transaction(async (manager) => {
      const ticket = manager.create(SupportTicket, {
        tenantId: actor.tenantId,
        category: input.category,
        priority,
        status: SupportTicketStatus.OPEN,
        subject: subject.slice(0, 200),
        createdByUserId: actor.userId,
        createdByName: authorName,
        createdByRole: actor.role,
        assigneeUserId: null,
        assigneeName: null,
        closedAt: null,
        closedByUserId: null,
        closeNote: null,
        lastActivityAt: now,
      });
      const savedTicket = await manager.save(ticket);

      const message = manager.create(SupportTicketMessage, {
        ticketId: savedTicket.id,
        authorUserId: actor.userId,
        authorName,
        authorRole: actor.role,
        body,
        isInternal: false,
      });
      const savedMessage = await manager.save(message);

      return {
        ...mapTicket(savedTicket),
        messages: [mapMessage(savedMessage)],
      };
    });
  }

  async listTickets(actor: SupportActor, filters: SupportTicketListFilters = {}): Promise<SupportTicketDto[]> {
    const ds = getDataSource();
    const qb = ds
      .getRepository(SupportTicket)
      .createQueryBuilder('t')
      .orderBy('t.lastActivityAt', 'DESC', 'NULLS LAST')
      .addOrderBy('t.createdAt', 'DESC');

    const wantAll = Boolean(filters.allTenants) && isSuperAdmin(actor);
    if (wantAll) {
      if (filters.filterTenantId) {
        qb.andWhere('t.tenantId = :filterTenantId', { filterTenantId: filters.filterTenantId });
      }
    } else {
      qb.andWhere('t.tenantId = :tenantId', { tenantId: actor.tenantId });
      if (actor.role === UserRole.STORE_MANAGER) {
        qb.andWhere('t.createdByUserId = :userId', { userId: actor.userId });
      }
    }

    if (filters.status) {
      qb.andWhere('t.status = :status', { status: filters.status });
    }
    if (filters.category) {
      qb.andWhere('t.category = :category', { category: filters.category });
    }
    if (filters.query?.trim()) {
      const q = `%${filters.query.trim().toLowerCase()}%`;
      qb.andWhere('(LOWER(t.subject) LIKE :q OR CAST(t.id AS text) LIKE :q)', { q });
    }

    const tickets = await qb.getMany();
    let tenantNames = new Map<string, string>();
    if (wantAll && tickets.length > 0) {
      const tenantIds = [...new Set(tickets.map((t) => t.tenantId))];
      const tenants = await ds.getRepository(Tenant).find({ where: { id: In(tenantIds) } });
      tenantNames = new Map(tenants.map((t) => [t.id, t.name]));
    }

    const counts = new Map<string, number>();
    if (tickets.length > 0) {
      const rows = await ds
        .getRepository(SupportTicketMessage)
        .createQueryBuilder('m')
        .select('m.ticketId', 'ticketId')
        .addSelect('COUNT(*)', 'count')
        .where('m.ticketId IN (:...ids)', { ids: tickets.map((t) => t.id) })
        .groupBy('m.ticketId')
        .getRawMany<{ ticketId: string; count: string }>();
      for (const row of rows) {
        counts.set(row.ticketId, Number(row.count));
      }
    }

    return tickets.map((ticket) =>
      mapTicket(ticket, {
        tenantName: tenantNames.get(ticket.tenantId) ?? null,
        messageCount: counts.get(ticket.id) ?? 0,
      }),
    );
  }

  async getTicket(actor: SupportActor, ticketId: string): Promise<SupportTicketDetailDto> {
    const ticket = await this.loadAccessibleTicket(actor, ticketId);
    const messages = await getDataSource()
      .getRepository(SupportTicketMessage)
      .find({ where: { ticketId: ticket.id }, order: { createdAt: 'ASC' } });

    let tenantName: string | null = null;
    if (isSuperAdmin(actor)) {
      const tenant = await getDataSource().getRepository(Tenant).findOne({ where: { id: ticket.tenantId } });
      tenantName = tenant?.name ?? null;
    }

    return {
      ...mapTicket(ticket, { tenantName, messageCount: messages.length }),
      messages: messages.map(mapMessage),
    };
  }

  async addMessage(actor: SupportActor, ticketId: string, body: string): Promise<SupportTicketDetailDto> {
    const text = body?.trim() ?? '';
    if (!text) {
      throw createAppError('Message body is required', 400, 'VALIDATION_ERROR');
    }

    const ticket = await this.loadAccessibleTicket(actor, ticketId);
    const canHandle = HANDLE_ROLES.has(actor.role);
    const isCreator = ticket.createdByUserId === actor.userId;
    if (!canHandle && !isCreator) {
      throw createAppError('You cannot reply to this ticket', 403, 'INSUFFICIENT_PERMISSIONS');
    }
    if (ticket.status === SupportTicketStatus.CLOSED && !canHandle) {
      throw createAppError('Closed tickets cannot receive client replies', 400, 'TICKET_CLOSED');
    }

    const authorName = await resolveActorName(actor);
    const ds = getDataSource();
    const now = new Date();

    await ds.transaction(async (manager) => {
      await manager.save(
        manager.create(SupportTicketMessage, {
          ticketId: ticket.id,
          authorUserId: actor.userId,
          authorName,
          authorRole: actor.role,
          body: text,
          isInternal: false,
        }),
      );

      ticket.lastActivityAt = now;
      if (canHandle) {
        if (!ticket.assigneeUserId) {
          ticket.assigneeUserId = actor.userId;
          ticket.assigneeName = authorName;
        }
        if (
          ticket.status === SupportTicketStatus.OPEN ||
          ticket.status === SupportTicketStatus.WAITING_ON_CLIENT ||
          ticket.status === SupportTicketStatus.RESOLVED ||
          ticket.status === SupportTicketStatus.CLOSED
        ) {
          ticket.status = SupportTicketStatus.IN_PROGRESS;
          ticket.closedAt = null;
          ticket.closedByUserId = null;
          ticket.closeNote = null;
        }
      } else if (isCreator && ticket.status === SupportTicketStatus.WAITING_ON_CLIENT) {
        ticket.status = SupportTicketStatus.IN_PROGRESS;
      }

      await manager.save(ticket);
    });

    return this.getTicket(actor, ticketId);
  }

  async updateStatus(
    actor: SupportActor,
    ticketId: string,
    status: SupportTicketStatus,
    closeNote?: string,
  ): Promise<SupportTicketDetailDto> {
    assertHandler(actor);
    if (!Object.values(SupportTicketStatus).includes(status)) {
      throw createAppError('Invalid status', 400, 'VALIDATION_ERROR');
    }

    const ticket = await this.loadAccessibleTicket(actor, ticketId, { allowCrossTenantForSuper: true });
    const note = closeNote?.trim() ?? '';

    if (status === SupportTicketStatus.CLOSED && !note) {
      throw createAppError('Close note is required', 400, 'VALIDATION_ERROR');
    }

    const authorName = await resolveActorName(actor);
    const now = new Date();

    if (!ticket.assigneeUserId) {
      ticket.assigneeUserId = actor.userId;
      ticket.assigneeName = authorName;
    }

    ticket.status = status;
    ticket.lastActivityAt = now;

    if (status === SupportTicketStatus.CLOSED || status === SupportTicketStatus.RESOLVED) {
      ticket.closedAt = now;
      ticket.closedByUserId = actor.userId;
      ticket.closeNote = status === SupportTicketStatus.CLOSED ? note : note || ticket.closeNote;
    } else {
      ticket.closedAt = null;
      ticket.closedByUserId = null;
      if (status === SupportTicketStatus.OPEN) {
        ticket.closeNote = null;
      }
    }

    await getDataSource().getRepository(SupportTicket).save(ticket);

    if (status === SupportTicketStatus.CLOSED && note) {
      await getDataSource().getRepository(SupportTicketMessage).save(
        getDataSource().getRepository(SupportTicketMessage).create({
          ticketId: ticket.id,
          authorUserId: actor.userId,
          authorName,
          authorRole: actor.role,
          body: `Closed: ${note}`,
          isInternal: false,
        }),
      );
    }

    return this.getTicket(actor, ticketId);
  }

  async getStats(actor: SupportActor, allTenants?: boolean): Promise<SupportStatsDto> {
    const ds = getDataSource();
    const qb = ds
      .getRepository(SupportTicket)
      .createQueryBuilder('t')
      .select('t.status', 'status')
      .addSelect('COUNT(*)', 'count');

    const wantAll = Boolean(allTenants) && isSuperAdmin(actor);
    if (wantAll) {
      // platform-wide
    } else {
      qb.andWhere('t.tenantId = :tenantId', { tenantId: actor.tenantId });
      if (actor.role === UserRole.STORE_MANAGER) {
        qb.andWhere('t.createdByUserId = :userId', { userId: actor.userId });
      }
    }

    const rows = await qb.groupBy('t.status').getRawMany<{ status: SupportTicketStatus; count: string }>();
    const stats: SupportStatsDto = {
      open: 0,
      inProgress: 0,
      waitingOnClient: 0,
      resolved: 0,
      closed: 0,
      total: 0,
    };

    for (const row of rows) {
      const count = Number(row.count);
      stats.total += count;
      switch (row.status) {
        case SupportTicketStatus.OPEN:
          stats.open = count;
          break;
        case SupportTicketStatus.IN_PROGRESS:
          stats.inProgress = count;
          break;
        case SupportTicketStatus.WAITING_ON_CLIENT:
          stats.waitingOnClient = count;
          break;
        case SupportTicketStatus.RESOLVED:
          stats.resolved = count;
          break;
        case SupportTicketStatus.CLOSED:
          stats.closed = count;
          break;
        default:
          break;
      }
    }

    return stats;
  }

  private async loadAccessibleTicket(
    actor: SupportActor,
    ticketId: string,
    opts?: { allowCrossTenantForSuper?: boolean },
  ): Promise<SupportTicket> {
    const ticket = await getDataSource().getRepository(SupportTicket).findOne({ where: { id: ticketId } });
    if (!ticket) {
      throw createAppError('Ticket not found', 404, 'NOT_FOUND');
    }

    if (isSuperAdmin(actor)) {
      return ticket;
    }

    if (ticket.tenantId !== actor.tenantId) {
      throw createAppError('Ticket not found', 404, 'NOT_FOUND');
    }

    if (actor.role === UserRole.STORE_MANAGER && ticket.createdByUserId !== actor.userId) {
      throw createAppError('Ticket not found', 404, 'NOT_FOUND');
    }

    if (actor.role === UserRole.MART_ADMIN || opts?.allowCrossTenantForSuper) {
      return ticket;
    }

    if (SUBMIT_ROLES.has(actor.role)) {
      return ticket;
    }

    throw createAppError('Ticket not found', 404, 'NOT_FOUND');
  }
}

export const supportService = new SupportService();

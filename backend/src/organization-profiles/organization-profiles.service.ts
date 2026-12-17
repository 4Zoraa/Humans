import { Injectable } from '@nestjs/common';
import {
  OrganizationProfileType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { ResourcePolicyService } from '../access-control/resource-policy.service';
import { AuditService } from '../audit/audit.service';
import { AuthError } from '../common/auth-error';
import { paginationParams, PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { AuthUser } from '../auth/interfaces';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrganizationProfileDto, UpdateOrganizationProfileDto } from './dto';

@Injectable()
export class OrganizationProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: ResourcePolicyService,
    private readonly audit: AuditService,
  ) {}

  async listMine(user: AuthUser, query: PaginationQueryDto) {
    const { page, limit, skip, take } = paginationParams(query);
    const where: Prisma.OrganizationProfileWhereInput = {
      ownerId: user.id,
      profileType: OrganizationProfileType.PERSONAL,
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.organizationProfile.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.organizationProfile.count({ where }),
    ]);
    return { items, page, limit, total };
  }

  async getMain() {
    const profile = await this.prisma.organizationProfile.findFirst({
      where: { profileType: OrganizationProfileType.MAIN },
    });
    if (!profile) {
      throw AuthError.notFound('Main organization profile not found');
    }
    return profile;
  }

  get(user: AuthUser, profileId: string) {
    return this.policy.getReadableOrganizationProfile(user, profileId);
  }

  async create(user: AuthUser, dto: CreateOrganizationProfileDto) {    const profile = await this.prisma.organizationProfile.create({
      data: {
        ownerId: user.id,
        profileType: OrganizationProfileType.PERSONAL,
        organizationName: dto.organizationName,
        logoReference: dto.logoReference ?? null,
        address: dto.address ?? null,
        phone: dto.phone ?? null,
        email: dto.email ?? null,
        responsiblePerson: dto.responsiblePerson ?? null,
        letterheadInfo: dto.letterheadInfo ?? null,
      },
    });
    await this.audit.record({
      actorId: user.id,
      action: 'PERSONAL_ORGANIZATION_PROFILE_CREATED',
      entityType: 'OrganizationProfile',
      entityId: profile.id,
      metadata: { profileType: profile.profileType },
    });
    return profile;
  }

  /**
   * ADMIN-only, idempotent provisioning: creates the singleton MAIN profile
   * only when it does not exist. Existing MAIN data is never overwritten;
   * later edits go through the guarded update path.
   */
  async createMain(admin: AuthUser, dto: CreateOrganizationProfileDto) {
    const existing = await this.prisma.organizationProfile.findFirst({
      where: { profileType: OrganizationProfileType.MAIN },
      select: { id: true },
    });
    if (existing) {
      throw AuthError.conflict(
        'MAIN_PROFILE_EXISTS',
        'Main organization profile already exists',
      );
    }

    try {
      const profile = await this.prisma.organizationProfile.create({
        data: {
          ownerId: null,
          profileType: OrganizationProfileType.MAIN,
          mainProfileKey: 'MAIN',
          organizationName: dto.organizationName,
          logoReference: dto.logoReference ?? null,
          address: dto.address ?? null,
          phone: dto.phone ?? null,
          email: dto.email ?? null,
          responsiblePerson: dto.responsiblePerson ?? null,
          letterheadInfo: dto.letterheadInfo ?? null,
        },
      });
      await this.audit.record({
        actorId: admin.id,
        action: 'MAIN_ORGANIZATION_PROFILE_CREATED',
        entityType: 'OrganizationProfile',
        entityId: profile.id,
        metadata: { profileType: profile.profileType },
      });
      return profile;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw AuthError.conflict(
          'MAIN_PROFILE_EXISTS',
          'Main organization profile already exists',
        );
      }
      throw error;
    }
  }

  async delete(user: AuthUser, profileId: string) {
    const profile = await this.prisma.organizationProfile.findUnique({
      where: { id: profileId },
    });
    if (!profile) {
      throw AuthError.notFound('Organization profile not found');
    }

    const isMain = profile.profileType === OrganizationProfileType.MAIN;
    if (isMain) {
      if (user.role === UserRole.ADMIN) {
        throw AuthError.forbidden(
          'FORBIDDEN',
          'The main organization profile cannot be deleted',
        );
      }
      throw AuthError.notFound('Organization profile not found');
    }
    if (profile.ownerId !== user.id) {
      throw AuthError.notFound('Organization profile not found');
    }

    await this.prisma.organizationProfile.delete({ where: { id: profile.id } });
    await this.audit.record({
      actorId: user.id,
      action: 'PERSONAL_ORGANIZATION_PROFILE_DELETED',
      entityType: 'OrganizationProfile',
      entityId: profile.id,
      metadata: { profileType: profile.profileType },
    });
    return { success: true, id: profile.id };
  }

  async update(
    user: AuthUser,
    profileId: string,
    dto: UpdateOrganizationProfileDto,
  ) {
    const profile = await this.prisma.organizationProfile.findUnique({
      where: { id: profileId },
    });
    if (!profile) {
      throw AuthError.notFound('Organization profile not found');
    }

    const isMain = profile.profileType === OrganizationProfileType.MAIN;
    if (isMain && user.role !== UserRole.ADMIN) {
      throw AuthError.forbidden(
        'FORBIDDEN',
        'Only administrators can manage main organization settings',
      );
    }
    if (!isMain && profile.ownerId !== user.id) {
      throw AuthError.notFound('Organization profile not found');
    }

    const data: Prisma.OrganizationProfileUncheckedUpdateInput = {};
    if (dto.organizationName !== undefined) data.organizationName = dto.organizationName;
    if (dto.logoReference !== undefined) data.logoReference = dto.logoReference;
    if (dto.address !== undefined) data.address = dto.address;
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.email !== undefined) data.email = dto.email;
    if (dto.responsiblePerson !== undefined) data.responsiblePerson = dto.responsiblePerson;
    if (dto.letterheadInfo !== undefined) data.letterheadInfo = dto.letterheadInfo;

    const updated = await this.prisma.organizationProfile.update({
      where: { id: profile.id },
      data,
    });
    await this.audit.record({
      actorId: user.id,
      action: isMain
        ? 'MAIN_ORGANIZATION_PROFILE_UPDATED'
        : 'PERSONAL_ORGANIZATION_PROFILE_UPDATED',
      entityType: 'OrganizationProfile',
      entityId: updated.id,
      metadata: { profileType: updated.profileType },
    });
    return updated;
  }
}

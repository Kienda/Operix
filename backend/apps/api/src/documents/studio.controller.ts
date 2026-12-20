import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type { Response } from 'express';
import { DatabaseService } from '../platform/database.module';
import { SubscriptionBillingService } from '../platform/subscription-billing.service';
import { can, financialWhere } from '../security/authorization';
import { RequirePermissions } from '../security/permissions.decorator';
import type { AuthenticatedRequest } from '../security/request-context';
import { validLogo } from '../workflows/document-templates';
import { AssetsService, type AssetType } from './assets.service';
import { INDUSTRY_COLLECTIONS } from './catalog';
import { IssueService } from './issue.service';
import {
  DOCUMENT_LANGUAGES,
  parseBrand,
  STUDIO_KINDS,
  type DocumentLanguage,
  type StudioKind,
} from './schema';
import { StudioService } from './studio.service';

class KindQuery {
  @IsIn(STUDIO_KINDS) kind!: StudioKind;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
}
class BrandDto {
  @IsOptional() @IsUUID() branchId?: string | null;
  @IsInt() @Min(0) version!: number;
  @IsObject() data!: Record<string, unknown>;
}
class AssetDto {
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @IsOptional() @IsUUID() branchId?: string | null;
  @IsOptional() @IsUUID() holderUserId?: string | null;
  @IsOptional() @IsString() @MaxLength(120) holderName?: string;
  @IsOptional() @IsString() @MaxLength(120) holderTitle?: string;
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(STUDIO_KINDS, { each: true }) kinds?: string[];
  @IsOptional() @IsBoolean() requiresApproval?: boolean;
}
class NewAssetDto extends AssetDto {
  @IsIn(['LOGO', 'PHOTO', 'STAMP', 'SIGNATURE']) type!: AssetType;
}
class StatusDto {
  @IsIn(['ACTIVE', 'INACTIVE', 'REVOKED']) status!: 'ACTIVE' | 'INACTIVE' | 'REVOKED';
}
class GrantsDto {
  @IsArray() @ArrayMaxSize(200) @IsUUID(undefined, { each: true }) userIds!: string[];
}
class DuplicateDto {
  @IsString() @MaxLength(60) sourceKey!: string;
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
}
class TemplateDto {
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @IsInt() @Min(1) revision!: number;
  @IsObject() layout!: Record<string, unknown>;
}
class RestoreDto {
  @IsOptional() @IsInt() @Min(1) version?: number;
}
class DefaultDto {
  @IsIn(STUDIO_KINDS) kind!: StudioKind;
  @IsString() @MaxLength(60) templateKey!: string;
}
class PreviewDto {
  @IsIn(STUDIO_KINDS) kind!: StudioKind;
  @IsObject() layout!: Record<string, unknown>;
  @IsOptional() @IsIn(DOCUMENT_LANGUAGES) language?: DocumentLanguage;
  @IsOptional() @IsBoolean() blank?: boolean;
  /** Unsaved identity, so that the owner sees the effect before saving it. */
  @IsOptional() @IsObject() brand?: Record<string, unknown>;
}
class DraftDocumentDto {
  @IsIn(STUDIO_KINDS) kind!: StudioKind;
  @IsUUID() sourceId!: string;
  @IsOptional() @IsString() @MaxLength(60) templateKey?: string | null;
  @IsOptional() @IsIn(DOCUMENT_LANGUAGES) language?: DocumentLanguage;
  /** Values of the template's own lines; checked against the template when issuing. */
  @IsOptional() @IsArray() @ArrayMaxSize(3) fields?: unknown[];
}
class IssueDto extends DraftDocumentDto {
  @IsUUID() requestId!: string;
  @IsOptional() @IsUUID() stampId?: string | null;
  @IsOptional() @IsUUID() signatureId?: string | null;
}
class VoidDto {
  @IsString() @MinLength(3) @MaxLength(300) reason!: string;
}
class ListQuery {
  @IsOptional() @IsIn(STUDIO_KINDS) kind?: string;
  @IsOptional() @IsIn(['ISSUED', 'VOID']) status?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Matches(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/) to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) page?: number;
}
class StationeryQuery {
  @IsIn(STUDIO_KINDS) kind!: StudioKind;
  @IsOptional() @IsString() @MaxLength(60) templateKey?: string;
  @IsOptional() @IsIn(DOCUMENT_LANGUAGES) language?: DocumentLanguage;
}
class NumberingDto {
  @IsIn(STUDIO_KINDS) kind!: StudioKind;
  @IsOptional() @IsUUID() branchId?: string | null;
  @IsString() @MaxLength(17) prefix!: string;
  @IsOptional() @IsInt() @Min(1) @Max(900000) startAt?: number;
}
class ApprovalDto {
  @IsUUID() assetId!: string;
  @IsIn(STUDIO_KINDS) kind!: StudioKind;
  @IsUUID() sourceId!: string;
}
class DecisionDto {
  @IsBoolean() approve!: boolean;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export function sendFile(
  res: Response,
  file: { bytes: Buffer; mimeType: string; filename?: string },
) {
  res
    .set({
      'Content-Type': file.mimeType,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(file.filename
        ? { 'Content-Disposition': `attachment; filename="${file.filename}"` }
        : {}),
    })
    .send(file.bytes);
}

/** Document Studio: company identity, templates, stamps, numbering and issued documents. */
@ApiTags('Document Studio')
@Controller('document-studio')
export class StudioController {
  constructor(
    private readonly db: DatabaseService,
    private readonly studio: StudioService,
    private readonly assets: AssetsService,
    private readonly issuing: IssueService,
  ) {}

  @RequirePermissions('documents.view')
  @Get('overview')
  async overview(@Req() req: AuthenticatedRequest) {
    const ctx = req.auth;
    const [policy, brand, recent, issued, pending, templates, branches] = await Promise.all([
      this.studio.policy(this.db, ctx),
      this.studio.companyBrand(this.db, ctx.organizationId),
      this.issuing.list(ctx, { page: 1 }),
      this.issuing.list(ctx, { page: 1, status: 'VOID' }),
      this.assets.uses(ctx, 'PENDING'),
      this.db.documentTemplate.count({
        where: { organizationId: ctx.organizationId, status: { not: 'ARCHIVED' } },
      }),
      this.db.branch.findMany({
        where: {
          organizationId: ctx.organizationId,
          isActive: true,
          ...(ctx.branchIds.length ? { id: { in: ctx.branchIds } } : {}),
        },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      policy,
      branches,
      brand: {
        saved: brand.version > 0,
        hasLogo: !!brand.brand.logoAssetId,
        language: brand.brand.language,
      },
      counts: {
        documents: recent.total,
        voided: issued.total,
        templates,
        approvals: pending.filter((p) => p.canDecide).length,
      },
      recent: recent.rows.slice(0, 5),
    };
  }

  // ---------------------------------------------------------------- identity
  @RequirePermissions('documents.view')
  @Get('brand')
  brand(@Req() req: AuthenticatedRequest) {
    return this.studio.brands(req.auth);
  }
  @RequirePermissions('documents.brand.manage')
  @Put('brand')
  async saveBrand(@Body() body: BrandDto, @Req() req: AuthenticatedRequest) {
    const { logoAssetId } = parseBrand(body.data);
    let logo = '';
    if (logoAssetId && !body.branchId) {
      const image = await this.assets.image(req.auth, logoAssetId);
      const url = `data:${image.mimeType};base64,${image.bytes.toString('base64')}`;
      if (validLogo(url)) logo = url;
    }
    return this.studio.saveBrand(req.auth, body, logo);
  }
  @RequirePermissions('documents.brand.manage')
  @Delete('brand/:branchId')
  removeBrand(
    @Param('branchId', ParseUUIDPipe) branchId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studio.removeEstablishmentBrand(req.auth, branchId);
  }

  // -------------------------------------------------- logos, stamps, signatures
  @RequirePermissions('documents.view')
  @Get('assets')
  listAssets(@Req() req: AuthenticatedRequest) {
    return this.assets.list(req.auth);
  }
  /** Logos need documents.brand.manage, the others documents.assets.manage (service check). */
  @RequirePermissions('documents.view')
  @Post('assets')
  createAsset(@Body() body: NewAssetDto, @Req() req: AuthenticatedRequest) {
    return this.assets.create(req.auth, body);
  }
  @RequirePermissions('documents.view')
  @Put('assets/:id')
  updateAsset(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AssetDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assets.update(req.auth, id, body);
  }
  @RequirePermissions('documents.view')
  @Post('assets/:id/image')
  uploadAsset(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Headers('content-type') mimeType: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assets.upload(req.auth, id, body, String(mimeType).split(';')[0].trim());
  }
  @RequirePermissions('documents.view')
  @Get('assets/:id/image')
  async assetImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    sendFile(res, await this.assets.image(req.auth, id));
  }
  @RequirePermissions('documents.view')
  @Post('assets/:id/status')
  assetStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: StatusDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assets.setStatus(req.auth, id, body.status);
  }
  @RequirePermissions('documents.assets.manage')
  @Put('assets/:id/grants')
  assetGrants(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: GrantsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assets.setGrants(req.auth, id, body.userIds);
  }
  @RequirePermissions('documents.assets.manage')
  @Get('members')
  async members(@Req() req: AuthenticatedRequest) {
    const rows = await this.db.organizationUser.findMany({
      where: {
        organizationId: req.auth.organizationId,
        status: 'ACTIVE',
        customerId: null,
        user: { status: 'ACTIVE' },
      },
      select: {
        user: { select: { id: true, firstName: true, lastName: true } },
        role: { select: { name: true } },
      },
      take: 500,
    });
    return rows.map((r) => ({
      userId: r.user.id,
      name: `${r.user.firstName} ${r.user.lastName}`,
      role: r.role?.name ?? '',
    }));
  }
  @RequirePermissions('documents.view')
  @Get('approvals')
  approvals(@Req() req: AuthenticatedRequest) {
    return this.assets.uses(req.auth);
  }
  @RequirePermissions('documents.issue')
  @Post('approvals')
  requestApproval(@Body() body: ApprovalDto, @Req() req: AuthenticatedRequest) {
    return this.issuing.requestApproval(req.auth, body);
  }
  /** The signatory, or a stamp administrator, but never the requester. */
  @RequirePermissions('documents.view')
  @Post('approvals/:id/decision')
  decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: DecisionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.assets.decide(req.auth, id, body.approve, body.reason);
  }

  // --------------------------------------------------------------- templates
  @RequirePermissions('documents.view')
  @Get('templates')
  templates(@Req() req: AuthenticatedRequest) {
    return this.studio.templates(req.auth);
  }
  @RequirePermissions('documents.templates.manage')
  @Post('templates')
  duplicate(@Body() body: DuplicateDto, @Req() req: AuthenticatedRequest) {
    return this.studio.duplicate(req.auth, body.sourceKey, body.name);
  }
  @RequirePermissions('documents.templates.manage')
  @Put('templates/defaults')
  setDefault(@Body() body: DefaultDto, @Req() req: AuthenticatedRequest) {
    return this.studio.setDefault(req.auth, body.kind, body.templateKey);
  }
  @RequirePermissions('documents.templates.manage')
  @Put('templates/:id')
  saveTemplate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: TemplateDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studio.saveTemplate(req.auth, id, body);
  }
  @RequirePermissions('documents.templates.manage')
  @Post('templates/:id/publish')
  publish(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.studio.publishTemplate(req.auth, id);
  }
  @RequirePermissions('documents.templates.manage')
  @Post('templates/:id/restore')
  restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RestoreDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.studio.restoreTemplate(req.auth, id, body.version);
  }
  @RequirePermissions('documents.templates.manage')
  @Get('templates/:id/versions')
  versions(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.studio.templateVersions(req.auth, id);
  }
  @RequirePermissions('documents.templates.manage')
  @Delete('templates/:id')
  archive(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.studio.archiveTemplate(req.auth, id);
  }
  @RequirePermissions('documents.view')
  @Post('preview')
  preview(@Body() body: PreviewDto, @Req() req: AuthenticatedRequest) {
    return this.issuing.previewTemplate(req.auth, body);
  }
  @RequirePermissions('documents.download')
  @Get('stationery')
  async stationery(
    @Query() query: StationeryQuery,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const { pdf, filename } = await this.issuing.stationery(
      req.auth,
      query.kind,
      query.templateKey,
      query.language,
    );
    sendFile(res, { bytes: pdf, mimeType: 'application/pdf', filename });
  }

  // --------------------------------------------------------------- documents
  @RequirePermissions('documents.issue')
  @Get('sources')
  sources(@Query() query: KindQuery, @Req() req: AuthenticatedRequest) {
    return this.issuing.sources(req.auth, query.kind, query.search ?? '');
  }
  @RequirePermissions('documents.issue')
  @Post('documents/preview')
  previewDocument(@Body() body: DraftDocumentDto, @Req() req: AuthenticatedRequest) {
    return this.issuing.previewDocument(req.auth, body);
  }
  @RequirePermissions('documents.issue')
  @Post('documents')
  issue(@Body() body: IssueDto, @Req() req: AuthenticatedRequest) {
    return this.issuing.issue(req.auth, body);
  }
  @RequirePermissions('documents.view')
  @Get('documents')
  documents(@Query() query: ListQuery, @Req() req: AuthenticatedRequest) {
    return this.issuing.list(req.auth, { ...query, page: query.page ?? 1 });
  }
  @RequirePermissions('documents.view')
  @Get('documents/:id')
  document(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.issuing.get(req.auth, id);
  }
  @RequirePermissions('documents.download')
  @Get('documents/:id/pdf')
  async pdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const { pdf, filename } = await this.issuing.download(req.auth, id);
    sendFile(res, { bytes: pdf, mimeType: 'application/pdf', filename });
  }
  @RequirePermissions('documents.void')
  @Post('documents/:id/void')
  void(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: VoidDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.issuing.void(req.auth, id, body.reason);
  }

  // --------------------------------------------------------------- numbering
  @RequirePermissions('documents.numbering.manage')
  @Get('numbering')
  numbering(@Req() req: AuthenticatedRequest) {
    return this.studio.numbering(req.auth);
  }
  @RequirePermissions('documents.numbering.manage')
  @Put('numbering')
  saveNumbering(@Body() body: NumberingDto, @Req() req: AuthenticatedRequest) {
    return this.studio.saveNumbering(req.auth, body);
  }

  /** Who did what. Without audit.view a user only sees their own actions. */
  @RequirePermissions('documents.view')
  @Get('history')
  async history(@Req() req: AuthenticatedRequest) {
    const everyone = can(req.auth, 'audit.view') && !('branchId' in financialWhere(req.auth));
    const rows = await this.db.auditLog.findMany({
      where: {
        organizationId: req.auth.organizationId,
        ...(everyone ? {} : { userId: req.auth.userId }),
        OR: [{ action: { startsWith: 'DOCUMENT_' } }],
        resource: {
          in: [
            'issued-document',
            'document-template',
            'document-asset',
            'brand-profile',
            'document-numbering',
            'document-share',
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const names = await this.studio.names(rows.map((r) => r.userId));
    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      resourceId: r.resourceId,
      metadata: r.metadata,
      createdAt: r.createdAt,
      userName: r.userId ? (names.get(r.userId) ?? '') : '',
    }));
  }
}

class GlobalTemplateDto {
  @IsString() @MaxLength(60) baseKey!: string;
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @IsArray() @ArrayUnique() @IsIn(INDUSTRY_COLLECTIONS, { each: true }) industries!: string[];
}
class GlobalDraftDto extends TemplateDto {
  @IsArray() @ArrayUnique() @IsIn(INDUSTRY_COLLECTIONS, { each: true }) industries!: string[];
}
class AvailabilityDto {
  @IsBoolean() active!: boolean;
  @IsArray() @ArrayUnique() @ArrayMaxSize(50) @IsString({ each: true }) planKeys!: string[];
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(500)
  @IsUUID(undefined, { each: true })
  organizationIds!: string[];
}
class GlobalPreviewDto {
  @IsIn(STUDIO_KINDS) kind!: StudioKind;
  @IsObject() layout!: Record<string, unknown>;
  @IsIn(DOCUMENT_LANGUAGES) language!: DocumentLanguage;
}

/** GHT control plane. Global templates carry no identity, stamp or signature of any company. */
@ApiTags('Document Studio administration')
@Controller('platform/document-studio')
export class StudioAdminController {
  constructor(
    private readonly studio: StudioService,
    private readonly issuing: IssueService,
    private readonly billing: SubscriptionBillingService,
  ) {}

  @RequirePermissions('platform.plans.manage')
  @Get('templates')
  async catalog(@Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    return this.studio.globalCatalog();
  }
  @RequirePermissions('platform.plans.manage')
  @Post('templates')
  async create(@Body() body: GlobalTemplateDto, @Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    return this.studio.createGlobal(req.auth, body.baseKey, body.name, body.industries);
  }
  @RequirePermissions('platform.plans.manage')
  @Put('templates/:id')
  async save(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: GlobalDraftDto,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.billing.control(req.auth);
    return this.studio.saveGlobal(req.auth, id, body);
  }
  @RequirePermissions('platform.plans.manage')
  @Post('templates/:id/publish')
  async publish(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    return this.studio.publishGlobal(req.auth, id);
  }
  @RequirePermissions('platform.plans.manage')
  @Put('templates/:key/availability')
  async availability(
    @Param('key') key: string,
    @Body() body: AvailabilityDto,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.billing.control(req.auth);
    return this.studio.setAvailability(req.auth, key, body);
  }
  @RequirePermissions('platform.plans.manage')
  @Post('preview')
  async preview(@Body() body: GlobalPreviewDto, @Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    return this.issuing.previewGlobal(body.kind, body.layout, body.language);
  }
}

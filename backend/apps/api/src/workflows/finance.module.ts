import { Module } from '@nestjs/common';
import { FinanceController } from './finance.controller';
import { CommercialController } from './commercial.controller';
import { DocumentAccessController } from './document-access.controller';
@Module({ controllers: [FinanceController, CommercialController, DocumentAccessController] })
export class FinanceModule {}

import { Module } from '@nestjs/common';
import { FinanceController } from './finance.controller';
import { CommercialController } from './commercial.controller';
@Module({ controllers: [FinanceController, CommercialController] })
export class FinanceModule {}

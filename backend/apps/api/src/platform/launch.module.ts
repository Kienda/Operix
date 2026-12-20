import { Module } from '@nestjs/common';
import { SystemController, SystemStatus, VersionController } from './system.controller';
import { SubscriptionBillingService } from './subscription-billing.service';
import { CustomerBillingController, LaunchBillingController } from './launch-billing.controller';
import { LaunchCompaniesController } from './launch-companies.controller';
import {
  PublicCommercialController,
  GuineaCommercialController,
  UpgradeRequestController,
} from './guinea-commercial.controller';
import {
  CommercialNotifications,
  CustomerNotificationsController,
  ReminderController,
} from './commercial-notifications';
import { CompanyRoles } from './company-roles';
@Module({
  controllers: [
    SystemController,
    VersionController,
    CustomerBillingController,
    LaunchBillingController,
    LaunchCompaniesController,
    PublicCommercialController,
    GuineaCommercialController,
    UpgradeRequestController,
    CustomerNotificationsController,
    ReminderController,
  ],
  providers: [SubscriptionBillingService, CommercialNotifications, CompanyRoles, SystemStatus],
  exports: [SubscriptionBillingService],
})
export class LaunchModule {}

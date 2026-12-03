import { Module } from '@nestjs/common';
import { SubscriptionBillingService } from './subscription-billing.service';
import { CustomerBillingController, LaunchBillingController } from './launch-billing.controller';
import { LaunchCompaniesController } from './launch-companies.controller';
import {PublicCommercialController,GuineaCommercialController,UpgradeRequestController} from './guinea-commercial.controller';
import {CommercialNotifications,CustomerNotificationsController,ReminderController} from './commercial-notifications';
@Module({
  controllers: [CustomerBillingController, LaunchBillingController, LaunchCompaniesController,PublicCommercialController,GuineaCommercialController,UpgradeRequestController,CustomerNotificationsController,ReminderController],
  providers: [SubscriptionBillingService,CommercialNotifications],
})
export class LaunchModule {}

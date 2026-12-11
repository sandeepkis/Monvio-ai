import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CouplesController } from './couples.controller';
import { CouplesService } from './couples.service';
import { Household } from './household.entity';
import { HouseholdEntry } from './household-entry.entity';
import { HouseholdInvite } from './household-invite.entity';
import { HouseholdMember } from './household-member.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Household, HouseholdMember, HouseholdInvite, HouseholdEntry])],
  controllers: [CouplesController],
  providers: [CouplesService],
})
export class CouplesModule {}

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EntriesService } from './entries.service';
import { EntriesController } from './entries.controller';
import { Entry } from './entry.entity';
import { StreakModule } from '../streak/streak.module';
import { TeamMember } from '../teams/team-member.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Entry, TeamMember]), StreakModule],
  providers: [EntriesService],
  controllers: [EntriesController],
  exports: [EntriesService],
})
export class EntriesModule {}

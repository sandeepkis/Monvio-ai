import { Module } from '@nestjs/common';
import { PersonalityQuizController } from './personality-quiz.controller';
import { PersonalityQuizService } from './personality-quiz.service';

@Module({
  controllers: [PersonalityQuizController],
  providers: [PersonalityQuizService],
})
export class PersonalityQuizModule {}

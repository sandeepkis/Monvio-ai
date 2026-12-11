import { Body, Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { PersonalityQuizDto } from './personality-quiz.dto';
import { PersonalityQuizService } from './personality-quiz.service';

@ApiTags('personality-quiz')
@Public()
@Controller('personality-quiz')
export class PersonalityQuizController {
  constructor(private readonly personalityQuizService: PersonalityQuizService) {}

  @Post('score')
  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @ApiOperation({ summary: 'Score the MONIVO money personality quiz' })
  score(@Body() dto: PersonalityQuizDto) {
    return this.personalityQuizService.score(dto);
  }
}

import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { AiService } from './ai.service';
import { RequireFeature } from '../../common/decorators/require-feature.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/user.entity';

class AskDto {
  @IsString()
  @MaxLength(1000)
  @IsOptional()
  question?: string;

  @IsString()
  @MaxLength(1000)
  @IsOptional()
  prompt?: string;
}

class RecommendationsDto {
  @IsString()
  @MaxLength(4000)
  @IsOptional()
  prompt?: string;
}

@ApiTags('ai')
@ApiBearerAuth()
@RequireFeature('ai_recommendations')
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('ask')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Answer a financial question using user context' })
  async ask(@CurrentUser() user: User, @Body() dto: AskDto) {
    return this.aiService.ask(user.id, dto.question ?? dto.prompt ?? '');
  }

  @Post('recommendations')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Generate personalised spending recommendations' })
  async recommendations(@CurrentUser() user: User, @Body() _dto: RecommendationsDto) {
    return this.aiService.recommendations(user.id);
  }
}

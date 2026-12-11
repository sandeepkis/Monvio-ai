import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/user.entity';
import { AppBootstrapQueryDto, AppBootstrapService } from './app-bootstrap.service';

@ApiTags('app')
@ApiBearerAuth()
@Controller('app')
export class AppBootstrapController {
  constructor(private readonly appBootstrapService: AppBootstrapService) {}

  @Get('bootstrap')
  @ApiOperation({ summary: 'Load the complete signed-in app state for web or mobile clients' })
  bootstrap(@CurrentUser() user: User, @Query() query: AppBootstrapQueryDto) {
    return this.appBootstrapService.getBootstrap(user, query);
  }
}

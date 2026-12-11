import { IsArray, IsIn } from 'class-validator';

export class PersonalityQuizDto {
  @IsArray()
  @IsIn(['planner', 'splurger', 'avoider', 'balancer'], { each: true })
  answers!: Array<'planner' | 'splurger' | 'avoider' | 'balancer'>;
}

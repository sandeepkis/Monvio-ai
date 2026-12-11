import { Injectable } from '@nestjs/common';
import { PersonalityQuizDto } from './personality-quiz.dto';

type MoneyPersonality = 'planner' | 'splurger' | 'avoider' | 'balancer';

@Injectable()
export class PersonalityQuizService {
  score(dto: PersonalityQuizDto) {
    const scores: Record<MoneyPersonality, number> = { planner: 0, splurger: 0, avoider: 0, balancer: 0 };
    dto.answers.forEach((answer) => scores[answer]++);
    const order: MoneyPersonality[] = ['planner', 'splurger', 'avoider', 'balancer'];
    const type = order.reduce((winner, key) => (scores[key] > scores[winner] ? key : winner), order[0]);
    return { type, scores, ...this.profile(type) };
  }

  private profile(type: MoneyPersonality) {
    const profiles = {
      planner: {
        emoji: '📋',
        name: 'The Planner',
        desc: 'You like structure and want each dollar to have a job.',
        traits: ['Goal-focused', 'Detail-oriented', 'Proactive'],
        budget: { fixed: 35, variable: 30, savings: 25, buffer: 10 },
      },
      splurger: {
        emoji: '🎉',
        name: 'The Splurger',
        desc: 'You enjoy the moment. Visibility helps you spend without surprise.',
        traits: ['Spontaneous', 'Generous', 'Present-focused'],
        budget: { fixed: 35, variable: 40, savings: 10, buffer: 15 },
      },
      avoider: {
        emoji: '🙈',
        name: 'The Avoider',
        desc: 'Money can feel heavy. A simple daily number makes it easier to act.',
        traits: ['Anxious', 'Avoidant', 'Needs simplicity'],
        budget: { fixed: 35, variable: 40, savings: 15, buffer: 10 },
      },
      balancer: {
        emoji: '⚖️',
        name: 'The Balancer',
        desc: 'You want steady progress without making money your whole day.',
        traits: ['Measured', 'Consistent', 'Growth-minded'],
        budget: { fixed: 35, variable: 30, savings: 20, buffer: 15 },
      },
    };
    return profiles[type];
  }
}

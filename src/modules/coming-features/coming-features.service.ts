import { Injectable } from '@nestjs/common';

@Injectable()
export class ComingFeaturesService {
  list() {
    return [
      { key: 'teams', label: 'Team Dashboard', description: 'Shared finances and team spending controls', route: '/teams.html', status: 'live', module: 'teams' },
      { key: 'couples', label: 'Couples Mode', description: 'Plan and track household spending together', route: '/couples.html', status: 'live', module: 'couples' },
      { key: 'receipts', label: 'Receipt Logging', description: 'Capture receipt details into your spending log', route: '/ocr.html', status: 'live', module: 'receipt-logging' },
      { key: 'true-cost', label: 'True Cost Converter', description: 'See purchases in time and budget context', route: '/true-cost.html', status: 'live', module: 'true-cost' },
      { key: 'personality-quiz', label: 'Money Personality', description: 'Explore the habits behind your money choices', route: '/quiz.html', status: 'live', module: 'personality-quiz' },
      { key: 'bill-calendar', label: 'Bill Calendar', description: 'Organize due dates and recurring bills', route: '/bills.html', status: 'live', module: 'bill-calendar' },
      { key: 'afford-it', label: 'Can I Afford It?', description: 'Estimate how a purchase fits your budget', route: '/afford-it.html', status: 'live', module: 'afford-it' },
    ];
  }
}

import { Injectable } from '@nestjs/common';

@Injectable()
export class ComingFeaturesService {
  list() {
    return [
      { key: 'teams', label: 'Team Dashboard', route: '/teams.html', status: 'live', module: 'teams' },
      { key: 'couples', label: 'Couples Mode', route: '/couples.html', status: 'live', module: 'couples' },
      { key: 'receipts', label: 'Receipt Logging', route: '/ocr.html', status: 'live', module: 'receipt-logging' },
      { key: 'true-cost', label: 'True Cost Converter', route: '/true-cost.html', status: 'live', module: 'true-cost' },
      { key: 'personality-quiz', label: 'Personality Quiz', route: '/quiz.html', status: 'live', module: 'personality-quiz' },
      { key: 'bill-calendar', label: 'Bill Calendar', route: '/bills.html', status: 'live', module: 'bill-calendar' },
      { key: 'afford-it', label: 'Can I Afford It?', route: '/afford-it.html', status: 'live', module: 'afford-it' },
    ];
  }
}

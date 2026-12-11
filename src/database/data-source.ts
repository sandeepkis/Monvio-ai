import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import { join } from 'path';

dotenv.config({
  path: process.env.NODE_ENV === 'development' ? '.env.dev' : '.env',
});
const extension = __filename.endsWith('.js') ? 'js' : 'ts';

export const AppDataSource = new DataSource({
  type: 'postgres',
  host:     process.env.DB_HOST     ?? 'localhost',
  port:     parseInt(process.env.DB_PORT ?? '5432', 10),
  database: process.env.DB_NAME     ?? 'monivo',
  username: process.env.DB_USER     ?? 'monivo',
  password: process.env.DB_PASSWORD ?? 'changeme',
  ssl:      process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
  entities: [join(__dirname, '..', 'modules', '**', `*.entity.${extension}`)],
  migrations: [join(__dirname, 'migrations', `*.${extension}`)],
  synchronize: false,
  logging: ['error', 'migration'],
});

// Load sample entries, check-ins and goals into the deployed table.
//
//   AWS_PROFILE=bitelog npm run seed -- --table <TableName output>            # demo data
//   AWS_PROFILE=bitelog npm run seed -- --table <TableName> --user <your sub> # your account
//
// Dates are generated relative to today, so re-run it to refresh the demo.
// Re-running on the same day overwrites the same items.

import { parseArgs } from 'node:util';
import { DEMO_USER_ID } from '../src/config';
import { DynamoRepo } from '../src/lib/repo';
import { seedData } from '../src/seed-data';

const { values } = parseArgs({
  options: {
    table: { type: 'string' },
    user: { type: 'string', default: DEMO_USER_ID },
    timezone: { type: 'string', default: Intl.DateTimeFormat().resolvedOptions().timeZone },
  },
});

if (!values.table) {
  console.error('Usage: npm run seed -- --table <TableName> [--user <cognito sub>] [--timezone America/Chicago]');
  console.error('Find TableName with: sam list stack-outputs --stack-name bitelog-dev --profile bitelog');
  process.exit(1);
}

const data = seedData(values.timezone!);
await new DynamoRepo(values.table).seed(values.user!, data);
console.log(
  `Seeded USER#${values.user}: ${data.entries.length} entries, ${data.checkIns.length} check-ins, ` +
    `${data.goals.length} goals (timezone ${values.timezone}).`,
);

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { config } from '../config';
import type { CheckIn, FoodEntry, Goal, PeriodSummary, SummaryPeriod } from '../shared/schema';
import { addDays, compactUtc } from '../shared/time';

// Data access for the single DynamoDB table (design doc section 5):
//
//   PK                 SK                              item
//   USER#<sub>         ENTRY#<yyyymmddThhmmssZ>-<rand>  food entry (id = the part after ENTRY#)
//   USER#<sub>         CHECKIN#<YYYY-MM-DD>             daily check-in
//   USER#<sub>         GOAL#<id>                        goal
//   USER#<sub>         SUMMARY#<period>#<YYYY-MM-DD>    scheduled summary, keyed by its last day (TTL)
//   USAGE#demo         DAY#<YYYY-MM-DD>                 demo model-call counter (TTL)
//   USAGE#user#<sub>   DAY#<YYYY-MM-DD>                 per-user model-call counter (TTL)
//
// Entry ids start with the UTC time, so a date range is one `SK BETWEEN` query.

export interface Repo {
  listEntries(userId: string, from: string, to: string): Promise<FoodEntry[]>;
  putEntry(userId: string, entry: FoodEntry): Promise<void>;
  deleteEntry(userId: string, id: string): Promise<boolean>;
  listCheckIns(userId: string, from: string, to: string): Promise<CheckIn[]>;
  putCheckIn(userId: string, checkIn: CheckIn): Promise<void>;
  listGoals(userId: string): Promise<Goal[]>;
  putGoal(userId: string, goal: Goal): Promise<void>;
  deleteGoal(userId: string, id: string): Promise<boolean>;
  /** Save a scheduled summary (same period and end date overwrites, so reruns are safe). */
  putSummary(userId: string, summary: PeriodSummary): Promise<void>;
  /** Newest first. */
  listSummaries(userId: string, period: SummaryPeriod, limit: number): Promise<PeriodSummary[]>;
  /** Atomically count one model call; false when the day's limit is reached. */
  takeModelCall(counterKey: string, limit: number): Promise<boolean>;
  /** Bulk load used by the seed script. */
  seed(userId: string, data: { entries: FoodEntry[]; checkIns: CheckIn[]; goals: Goal[] }): Promise<void>;
}

const userPk = (userId: string) => `USER#${userId}`;
const summarySk = (period: SummaryPeriod, to: string) => `SUMMARY#${period}#${to}`;
/** Summaries delete themselves after this long (DynamoDB TTL). */
const SUMMARY_TTL_DAYS = 180;
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Entries are keyed by UTC time but filtered by the user's local date. Any
 * local date falls within one UTC day either side, so query a slightly wider
 * UTC range and filter on `localDate`.
 */
function utcBoundsFor(from: string, to: string) {
  return {
    start: `ENTRY#${compactUtc(new Date(`${addDays(from, -1)}T00:00:00Z`))}`,
    end: `ENTRY#${compactUtc(new Date(`${addDays(to, 2)}T00:00:00Z`))}`,
  };
}

// ---------------- DynamoDB ----------------

export class DynamoRepo implements Repo {
  private db = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
  });

  constructor(private table: string) {}

  private async queryAll(pk: string, skCondition: string, values: Record<string, string>) {
    const items: Record<string, unknown>[] = [];
    let ExclusiveStartKey: Record<string, unknown> | undefined;
    do {
      const page = await this.db.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: `PK = :pk AND ${skCondition}`,
          ExpressionAttributeValues: { ':pk': pk, ...values },
          ExclusiveStartKey,
        }),
      );
      items.push(...(page.Items ?? []));
      ExclusiveStartKey = page.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items.map(({ PK, SK, ...rest }) => rest);
  }

  async listEntries(userId: string, from: string, to: string) {
    const { start, end } = utcBoundsFor(from, to);
    const items = (await this.queryAll(userPk(userId), 'SK BETWEEN :a AND :b', { ':a': start, ':b': end })) as FoodEntry[];
    return items.filter((e) => e.localDate >= from && e.localDate <= to);
  }

  async putEntry(userId: string, entry: FoodEntry) {
    await this.db.send(new PutCommand({ TableName: this.table, Item: { PK: userPk(userId), SK: `ENTRY#${entry.id}`, ...entry } }));
  }

  async deleteEntry(userId: string, id: string) {
    return this.deleteKey(userPk(userId), `ENTRY#${id}`);
  }

  async listCheckIns(userId: string, from: string, to: string) {
    return (await this.queryAll(userPk(userId), 'SK BETWEEN :a AND :b', {
      ':a': `CHECKIN#${from}`,
      ':b': `CHECKIN#${to}`,
    })) as CheckIn[];
  }

  async putCheckIn(userId: string, checkIn: CheckIn) {
    await this.db.send(new PutCommand({ TableName: this.table, Item: { PK: userPk(userId), SK: `CHECKIN#${checkIn.date}`, ...checkIn } }));
  }

  async listGoals(userId: string) {
    return (await this.queryAll(userPk(userId), 'begins_with(SK, :p)', { ':p': 'GOAL#' })) as Goal[];
  }

  async putGoal(userId: string, goal: Goal) {
    await this.db.send(new PutCommand({ TableName: this.table, Item: { PK: userPk(userId), SK: `GOAL#${goal.id}`, ...goal } }));
  }

  async deleteGoal(userId: string, id: string) {
    return this.deleteKey(userPk(userId), `GOAL#${id}`);
  }

  async putSummary(userId: string, summary: PeriodSummary) {
    const ttl = Math.floor(Date.now() / 1000) + SUMMARY_TTL_DAYS * 86_400;
    await this.db.send(
      new PutCommand({
        TableName: this.table,
        Item: { PK: userPk(userId), SK: summarySk(summary.period, summary.to), ...summary, ttl },
      }),
    );
  }

  async listSummaries(userId: string, period: SummaryPeriod, limit: number) {
    // One page is enough: Limit is small and the keys sort by date.
    const page = await this.db.send(
      new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :p)',
        ExpressionAttributeValues: { ':pk': userPk(userId), ':p': `SUMMARY#${period}#` },
        ScanIndexForward: false, // newest first
        Limit: limit,
      }),
    );
    return (page.Items ?? []).map(({ PK, SK, ttl, ...rest }) => rest as PeriodSummary);
  }

  private async deleteKey(PK: string, SK: string) {
    const res = await this.db.send(
      new DeleteCommand({ TableName: this.table, Key: { PK, SK }, ReturnValues: 'ALL_OLD' }),
    );
    return Boolean(res.Attributes);
  }

  async takeModelCall(counterKey: string, limit: number) {
    try {
      // One atomic write: increment only if still under the limit. The item
      // expires two days later through the table's TTL.
      await this.db.send(
        new UpdateCommand({
          TableName: this.table,
          Key: { PK: `USAGE#${counterKey}`, SK: `DAY#${today()}` },
          UpdateExpression: 'ADD #count :one SET #ttl = if_not_exists(#ttl, :ttl)',
          ConditionExpression: 'attribute_not_exists(#count) OR #count < :limit',
          ExpressionAttributeNames: { '#count': 'count', '#ttl': 'ttl' },
          ExpressionAttributeValues: {
            ':one': 1,
            ':limit': limit,
            ':ttl': Math.floor(Date.now() / 1000) + 2 * 86_400,
          },
        }),
      );
      return true;
    } catch (err) {
      if ((err as Error).name === 'ConditionalCheckFailedException') return false;
      throw err;
    }
  }

  async seed(userId: string, data: { entries: FoodEntry[]; checkIns: CheckIn[]; goals: Goal[] }) {
    const pk = userPk(userId);
    const items = [
      ...data.entries.map((e) => ({ PK: pk, SK: `ENTRY#${e.id}`, ...e })),
      ...data.checkIns.map((c) => ({ PK: pk, SK: `CHECKIN#${c.date}`, ...c })),
      ...data.goals.map((g) => ({ PK: pk, SK: `GOAL#${g.id}`, ...g })),
    ];
    for (let i = 0; i < items.length; i += 25) {
      let batch: Record<string, unknown>[] | undefined = items
        .slice(i, i + 25)
        .map((Item) => ({ PutRequest: { Item } }));
      // Retry anything DynamoDB throttled.
      for (let attempt = 0; batch?.length && attempt < 5; attempt++) {
        const res = await this.db.send(new BatchWriteCommand({ RequestItems: { [this.table]: batch as never } }));
        batch = res.UnprocessedItems?.[this.table] as Record<string, unknown>[] | undefined;
        if (batch?.length) await new Promise((r) => setTimeout(r, 200 * 2 ** attempt));
      }
    }
  }
}

// ---------------- In memory (local dev server and tests) ----------------

export class MemoryRepo implements Repo {
  entries = new Map<string, FoodEntry[]>();
  checkIns = new Map<string, CheckIn[]>();
  goals = new Map<string, Goal[]>();
  usage = new Map<string, number>();
  summaries = new Map<string, PeriodSummary[]>();

  async listEntries(userId: string, from: string, to: string) {
    return (this.entries.get(userId) ?? [])
      .filter((e) => e.localDate >= from && e.localDate <= to)
      .sort((a, b) => a.id.localeCompare(b.id));
  }
  async putEntry(userId: string, entry: FoodEntry) {
    this.entries.set(userId, [...(this.entries.get(userId) ?? []).filter((e) => e.id !== entry.id), entry]);
  }
  async deleteEntry(userId: string, id: string) {
    const list = this.entries.get(userId) ?? [];
    this.entries.set(userId, list.filter((e) => e.id !== id));
    return list.some((e) => e.id === id);
  }
  async listCheckIns(userId: string, from: string, to: string) {
    return (this.checkIns.get(userId) ?? [])
      .filter((c) => c.date >= from && c.date <= to)
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  async putCheckIn(userId: string, checkIn: CheckIn) {
    this.checkIns.set(userId, [...(this.checkIns.get(userId) ?? []).filter((c) => c.date !== checkIn.date), checkIn]);
  }
  async listGoals(userId: string) {
    return this.goals.get(userId) ?? [];
  }
  async putGoal(userId: string, goal: Goal) {
    this.goals.set(userId, [...(this.goals.get(userId) ?? []).filter((g) => g.id !== goal.id), goal]);
  }
  async deleteGoal(userId: string, id: string) {
    const list = this.goals.get(userId) ?? [];
    this.goals.set(userId, list.filter((g) => g.id !== id));
    return list.some((g) => g.id === id);
  }
  async putSummary(userId: string, summary: PeriodSummary) {
    const same = (x: PeriodSummary) => x.period === summary.period && x.to === summary.to;
    this.summaries.set(userId, [...(this.summaries.get(userId) ?? []).filter((x) => !same(x)), summary]);
  }
  async listSummaries(userId: string, period: SummaryPeriod, limit: number) {
    return (this.summaries.get(userId) ?? [])
      .filter((x) => x.period === period)
      .sort((a, b) => b.to.localeCompare(a.to))
      .slice(0, limit);
  }
  async takeModelCall(counterKey: string, limit: number) {
    const key = `${counterKey}|${today()}`;
    const count = this.usage.get(key) ?? 0;
    if (count >= limit) return false;
    this.usage.set(key, count + 1);
    return true;
  }
  async seed(userId: string, data: { entries: FoodEntry[]; checkIns: CheckIn[]; goals: Goal[] }) {
    for (const e of data.entries) await this.putEntry(userId, e);
    for (const c of data.checkIns) await this.putCheckIn(userId, c);
    for (const g of data.goals) await this.putGoal(userId, g);
  }
}

let instance: Repo | undefined;

/** One repo per Lambda container (or per dev-server process). */
export function getRepo(): Repo {
  instance ??= config.dataStore === 'memory' ? new MemoryRepo() : new DynamoRepo(config.tableName);
  return instance;
}

/** Tests and the dev server can swap in their own repo. */
export function setRepo(repo: Repo) {
  instance = repo;
}

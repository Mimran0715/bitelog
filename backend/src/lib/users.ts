import { CognitoIdentityProviderClient, ListUsersCommand } from '@aws-sdk/client-cognito-identity-provider';
import { config } from '../config';

// Who gets a scheduled summary. Cognito is the list of users (sign-up is
// invite-only, so it's short); each user's `sub` is their DynamoDB partition.
// Listing Cognito instead of scanning the table keeps the job a set of
// cheap per-user Queries.

export type UserLister = () => Promise<string[]>;

const cognitoUsers: UserLister = async () => {
  const client = new CognitoIdentityProviderClient({});
  const ids: string[] = [];
  let PaginationToken: string | undefined;
  do {
    const page = await client.send(
      new ListUsersCommand({ UserPoolId: config.userPoolId, AttributesToGet: ['sub'], PaginationToken }),
    );
    for (const user of page.Users ?? []) {
      const sub = user.Attributes?.find((a) => a.Name === 'sub')?.Value;
      if (sub && user.Enabled !== false) ids.push(sub);
    }
    PaginationToken = page.PaginationToken;
  } while (PaginationToken);
  return ids;
};

let lister: UserLister | undefined;

export function listUserIds(): Promise<string[]> {
  lister ??= config.userPoolId ? cognitoUsers : async () => [];
  return lister();
}

/** The dev server and tests supply their own users. */
export function setUserLister(fn: UserLister) {
  lister = fn;
}

// Removes keys whose value is undefined before sending an object to Kysely.
// Shared by the account and chat repositories.
export const withoutUndefined = (object) =>
  Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined),
  );

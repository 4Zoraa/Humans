// Shared safety guard for anything that wipes the E2E database.
// E2E suites delete every row; refuse to run unless the target database name
// clearly belongs to tests, so an ambient production DATABASE_URL can never be
// wiped by accident.
export function assertTestDatabaseUrl(rawUrl: string): void {
  let databaseName: string;
  try {
    databaseName = decodeURIComponent(new URL(rawUrl).pathname.replace(/^\//, ''));
  } catch {
    databaseName = '';
  }
  const segments = databaseName.toLowerCase().split(/[^a-z0-9]+/);
  if (!segments.includes('test')) {
    throw new Error(
      `Refusing to run e2e tests against database "${databaseName || '(unparseable)'}" ` +
        'via DATABASE_URL. E2E suites delete all rows; point DATABASE_URL at a ' +
        'dedicated test database (e.g. humans_test) or unset it to use the default.',
    );
  }
}

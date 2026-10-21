import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOCK_AUTH_ENABLED,
  MOCK_AUTH_PRODUCTION_ERROR,
  MockAuthConfigurationError,
  assertMockAuthAllowed,
  isMockAuthConfigurationError,
  isMockAuthEnabled,
  isMockAuthRequested,
  isProduction,
  mockAuthConfigurationErrorBody,
} from '../src/lib/api/mock-guard';

test('the bypass is requested only by MOCK_AUTH=true', () => {
  assert.equal(isMockAuthRequested({ MOCK_AUTH: 'true' }), true);
  assert.equal(isMockAuthRequested({ MOCK_AUTH: 'false' }), false);
  assert.equal(isMockAuthRequested({ MOCK_AUTH: 'TRUE' }), false);
  assert.equal(isMockAuthRequested({ MOCK_AUTH: '1' }), false);
  assert.equal(isMockAuthRequested({ MOCK_AUTH: '' }), false);
  assert.equal(isMockAuthRequested({}), false);
});

test('production is detected from NODE_ENV', () => {
  assert.equal(isProduction({ NODE_ENV: 'production' }), true);
  assert.equal(isProduction({ NODE_ENV: 'development' }), false);
  assert.equal(isProduction({ NODE_ENV: 'test' }), false);
  assert.equal(isProduction({}), false);
});

test('the bypass is never enabled in production', () => {
  assert.equal(isMockAuthEnabled({ MOCK_AUTH: 'true', NODE_ENV: 'production' }), false);
  assert.equal(isMockAuthEnabled({ MOCK_AUTH: 'true', NODE_ENV: 'production' }), false);
});

test('the bypass is enabled in development when MOCK_AUTH=true', () => {
  assert.equal(isMockAuthEnabled({ MOCK_AUTH: 'true', NODE_ENV: 'development' }), true);
});

test('the bypass stays off when MOCK_AUTH is not exactly "true"', () => {
  assert.equal(isMockAuthEnabled({ MOCK_AUTH: 'false', NODE_ENV: 'development' }), false);
  assert.equal(isMockAuthEnabled({ MOCK_AUTH: 'TRUE', NODE_ENV: 'development' }), false);
  assert.equal(isMockAuthEnabled({ NODE_ENV: 'development' }), false);
});

test('the module-level flag follows the environment', () => {
  assert.equal(MOCK_AUTH_ENABLED, isMockAuthEnabled(process.env));
});

test('assertMockAuthAllowed throws a configuration error in production', () => {
  assert.throws(
    () => assertMockAuthAllowed({ MOCK_AUTH: 'true', NODE_ENV: 'production' }),
    MockAuthConfigurationError,
  );
  assert.throws(
    () => assertMockAuthAllowed({ MOCK_AUTH: 'true', NODE_ENV: 'production' }),
    /MOCK_AUTH/,
  );
  assert.throws(
    () => assertMockAuthAllowed({ MOCK_AUTH: 'true', NODE_ENV: 'production' }),
    /production/,
  );
});

test('assertMockAuthAllowed is quiet in development and in a clean production env', () => {
  assert.doesNotThrow(() => assertMockAuthAllowed({ MOCK_AUTH: 'true', NODE_ENV: 'development' }));
  assert.doesNotThrow(() => assertMockAuthAllowed({ NODE_ENV: 'production' }));
  assert.doesNotThrow(() => assertMockAuthAllowed({ MOCK_AUTH: 'false', NODE_ENV: 'production' }));
});

test('the configuration error is recognisable and carries an actionable message', () => {
  const err = new MockAuthConfigurationError();
  assert.equal(err.name, 'MockAuthConfigurationError');
  assert.equal(err.message, MOCK_AUTH_PRODUCTION_ERROR);
  assert.equal(isMockAuthConfigurationError(err), true);
  assert.equal(isMockAuthConfigurationError(new Error('other')), false);
  assert.equal(isMockAuthConfigurationError(undefined), false);
});

test('the error body names the misconfiguration', () => {
  const body = mockAuthConfigurationErrorBody();
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'MOCK_AUTH_DISABLED');
  assert.match(body.error.message, /MOCK_AUTH=true/);
  assert.match(body.error.message, /production/);
});

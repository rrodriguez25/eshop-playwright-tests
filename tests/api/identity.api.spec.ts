import { claims, expect, test } from '../../fixtures/test';
import { uniqueName } from '../../helpers/setup/unique';

test.describe('Identity login', { tag: '@identity' }, () => {
  // An unknown username never counts toward a real account's lockout, so this is safe to repeat.
  test('Identity - Login rejects an unknown user at the credentials step', claims('IDN-AUTH-UNKNOWN-USER', 'api'), async ({ identity }) => {
    const username = uniqueName('unknown-user');

    await expect(identity.logIn({ username, password: 'Not-the-password1$' }))
      .rejects.toThrow(`Login as ${username} failed at submit credentials: Identity rejected the username or password`);
  });

  // A user of its own: wrong passwords count toward Identity's lockout. The client throws this
  // error only when Identity's answer carries 'Invalid username or password', the message an
  // unknown username gets too.
  test('Identity - Login rejects a wrong password for an existing account at the credentials step', claims('IDN-AUTH-WRONG-PASSWORD', 'api'), async ({ identity, testData }) => {
    const user = await testData.users.create();

    await expect(identity.logIn({ username: user.username, password: `${user.password}-wrong` }))
      .rejects.toThrow(`Login as ${user.username} failed at submit credentials: Identity rejected the username or password`);
  });
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { moderateChat } = require('../server');

test('local chat moderation does not call the configured AI provider', async () => {
  const keys = ['AI_PROVIDER', 'AI_API_KEY', 'AI_MODEL', 'AI_CHAT_MODERATION_FALLBACK'];
  const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.AI_PROVIDER = 'gemini';
    process.env.AI_API_KEY = 'configured-but-not-used';
    process.env.AI_MODEL = 'gemini-2.5-flash';
    process.env.AI_CHAT_MODERATION_FALLBACK = 'local';

    assert.deepEqual(await moderateChat('Great over, come on team!'), {
      allowed: true,
      mode: 'local'
    });
    assert.equal((await moderateChat('go die')).allowed, false);
  } finally {
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  }
});

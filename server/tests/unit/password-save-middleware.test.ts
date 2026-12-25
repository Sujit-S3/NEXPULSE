import { afterEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { User } from '../../src/modules/auth/model.js';

// The suite-wide setup mocks Mongoose. Exercise actual Mongoose document middleware
// but stub the persistence boundary: no database or production credentials are used.
vi.unmock('mongoose');
vi.mock('../../src/config/env.js', () => ({ config: { security: { bcryptRounds: 4 } } }));

afterEach(() => vi.restoreAllMocks());

describe('password save middleware', () => {
  it('hashes modified passwords before storage and does not rehash on an unrelated save', async () => {
    const insert = vi.spyOn(User.collection, 'insertOne').mockResolvedValue({ acknowledged: true, insertedId: new mongoose.Types.ObjectId() });
    const update = vi.spyOn(User.collection, 'updateOne').mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0, upsertedId: null });
    const original = 'example-test-only-password';
    const user = new User({ firstName: 'Test', lastName: 'User', email: 'test@example.invalid', password: original, workspaceId: new mongoose.Types.ObjectId() });

    await user.save();
    expect(insert).toHaveBeenCalledOnce();
    const hash = user.password;
    expect(hash).not.toBe(original);
    expect(await bcrypt.compare(original, hash)).toBe(true);

    user.firstName = 'Updated';
    await user.save();
    expect(update).toHaveBeenCalledOnce();
    expect(user.password).toBe(hash);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { User } from '../../src/modules/auth/model.js';
import { userRepository } from '../../src/modules/auth/repository.js';
import { settingsService } from '../../src/modules/settings/service.js';

// Use the real Mongoose document/subdocument implementation, without connecting to a DB.
vi.unmock('mongoose');
vi.mock('../../src/config/env.js', () => ({ config: { security: { bcryptRounds: 4 } } }));
vi.mock('../../src/modules/auth/repository.js', () => ({
  userRepository: { findById: vi.fn(), updateById: vi.fn() },
}));

const preset = {
  id: 'example-preset',
  name: 'Analyst focus',
  density: 'comfortable',
  accentColor: 'green',
  motionIntensity: 'balanced',
  glassTransparency: 0.72,
  sidebarWidth: 260,
  dashboardWidgetOrder: ['followers', 'reach'],
  createdAt: '2026-07-27T12:00:00.000Z',
} as const;

describe('workspace preset serialization', () => {
  it('returns a plain public preset DTO from a real Mongoose embedded document', async () => {
    const user = new User({ preferences: { workspace: { presets: [preset] } } });
    vi.mocked(userRepository.findById).mockResolvedValue(user);
    const result = await settingsService.get('fictional-user');
    expect(result.workspace.presets).toEqual([preset]);
    expect(JSON.parse(JSON.stringify(result)).workspace.presets).toEqual([preset]);
  });
});

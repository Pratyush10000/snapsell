// @vitest-environment node
import { it, expect } from 'vitest'
import { fingerprintFile } from './fingerprint.js'
it('fingerprints the file bytes with SHA-256', async () =>
  expect(await fingerprintFile(new Blob(['abc']))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'))

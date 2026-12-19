/**
 * The kit's version, recorded in a base's `.omniscient/kit.json` by init and upgrade, so an older
 * Omniscient never rolls a base back to an older kit (ADR 0043). Bump it with every change to
 * `packages/server/kit/`, and set KIT_HASH to the value kit.test.ts prints: the test fails until
 * both match the kit.
 */
export const KIT_VERSION = 1;

/** sha256 of the kit's files (`kitHash`) for KIT_VERSION. */
export const KIT_HASH = '779a1930015a2c7620accc072b3264df9f7f833af9ff2ce467f7b7fb70b0deb0';

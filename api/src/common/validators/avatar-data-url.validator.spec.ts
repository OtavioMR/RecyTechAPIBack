import { AVATAR_MAX_DECODED_BYTES, isAvatarDataUrl } from './avatar-data-url.validator';

const url = (mime: string, bytes: Buffer) => `data:${mime};base64,${bytes.toString('base64')}`;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBP')]);

describe('isAvatarDataUrl', () => {
  it('aceita PNG, JPEG e WEBP com assinatura coerente', () => {
    expect(isAvatarDataUrl(url('image/png', PNG))).toBe(true);
    expect(isAvatarDataUrl(url('image/jpeg', JPG))).toBe(true);
    expect(isAvatarDataUrl(url('image/webp', WEBP))).toBe(true);
  });

  it('rejeita tipos/URLs inválidos, assinaturas divergentes e imagens grandes demais', () => {
    expect(isAvatarDataUrl('https://x.example/a.png')).toBe(false);
    expect(isAvatarDataUrl(url('image/svg+xml', Buffer.from('<svg/>')))).toBe(false);
    expect(isAvatarDataUrl(url('image/jpeg', PNG))).toBe(false);
    expect(isAvatarDataUrl(url('image/png', JPG))).toBe(false);
    expect(isAvatarDataUrl(url('image/webp', JPG))).toBe(false);
    expect(isAvatarDataUrl(42)).toBe(false);
    const grande = Buffer.concat([PNG, Buffer.alloc(AVATAR_MAX_DECODED_BYTES)]);
    expect(isAvatarDataUrl(url('image/png', grande))).toBe(false);
  });
});

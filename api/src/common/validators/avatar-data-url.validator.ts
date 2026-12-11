import { registerDecorator, type ValidationOptions } from 'class-validator';

/** Tamanho máximo da imagem decodificada (~700 KB). */
export const AVATAR_MAX_DECODED_BYTES = 700 * 1024;

const AVATAR_DATA_URL_REGEX = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
/** Teto de caracteres da data URL (prefixo + base64 de 700 KB) para rejeitar antes de rodar a regex/decodificar. */
const AVATAR_MAX_CHARS = 'data:image/jpeg;base64,'.length + Math.ceil(AVATAR_MAX_DECODED_BYTES / 3) * 4;

function magicBytesConferem(tipo: string, bytes: Buffer): boolean {
  switch (tipo) {
    case 'jpeg':
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'png':
      return (
        bytes.length >= 8 &&
        bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      );
    case 'webp':
      return (
        bytes.length >= 12 &&
        bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
        bytes.subarray(8, 12).toString('latin1') === 'WEBP'
      );
    default:
      return false;
  }
}

/**
 * Valida um avatar em Data URL (REC-12): somente `data:image/(jpeg|png|webp);base64,...`,
 * com assinatura binária (magic bytes) coerente com o tipo declarado e tamanho decodificado limitado.
 */
export function isAvatarDataUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > AVATAR_MAX_CHARS) {
    return false;
  }
  const match = AVATAR_DATA_URL_REGEX.exec(value);
  if (!match) {
    return false;
  }
  const [, tipo, base64] = match;
  if (base64.length % 4 !== 0) {
    return false;
  }
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length === 0 || bytes.length > AVATAR_MAX_DECODED_BYTES) {
    return false;
  }
  return magicBytesConferem(tipo, bytes);
}

export function IsAvatarDataUrl(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isAvatarDataUrl',
      target: object.constructor,
      propertyName,
      options: {
        message:
          'avatarUrl deve ser uma imagem JPEG, PNG ou WEBP em Data URL base64 (até 700 KB).',
        ...validationOptions,
      },
      validator: { validate: (value: unknown) => isAvatarDataUrl(value) },
    });
  };
}

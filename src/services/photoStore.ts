/**
 * Fotos dos itens no modo offline: cada foto vira um arquivo JPEG na pasta do app,
 * e o estoque guarda só o caminho (file://...). Assim o JSON do estoque no
 * AsyncStorage continua pequeno — no Android, um valor muito grande (~2 MB) deixa
 * de poder ser lido, e o banco do AsyncStorage tem limite total.
 *
 * Na web (sem sistema de arquivos) a foto continua como data URI.
 */
import * as FileSystem from 'expo-file-system';

const DATA_URI_PREFIX = /^data:image\/[a-z+]+;base64,/i;

function photoDir(): string | null {
  return FileSystem.documentDirectory ? `${FileSystem.documentDirectory}item-photos/` : null;
}

export function isDataUri(image?: string | null): image is string {
  return Boolean(image && DATA_URI_PREFIX.test(image));
}

/** A foto é um arquivo gerenciado por este módulo (pode ser apagada com segurança). */
export function isStoredPhoto(image?: string | null): image is string {
  const dir = photoDir();
  return Boolean(dir && image && image.startsWith(dir));
}

let dirReady = false;
let seq = 0;

/**
 * Salva uma foto em data URI como arquivo e devolve o caminho. Outros valores
 * (ilustração "demo:", URL, caminho já salvo, undefined) voltam sem mudança.
 */
export async function persistPhoto(image?: string): Promise<string | undefined> {
  const dir = photoDir();
  if (!dir || !isDataUri(image)) return image;
  if (!dirReady) {
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    dirReady = true;
  }
  // Nome novo a cada foto: o <Image> não reaproveita a imagem antiga do cache.
  seq = (seq + 1) % 1_000_000;
  const path = `${dir}${Date.now().toString(36)}-${seq.toString(36)}.jpg`;
  await FileSystem.writeAsStringAsync(path, image.replace(DATA_URI_PREFIX, ''), {
    encoding: FileSystem.EncodingType.Base64,
  });
  return path;
}

/** Apaga o arquivo de uma foto que deixou de ser usada. Nunca lança erro. */
export async function deletePhoto(image?: string | null): Promise<void> {
  if (!isStoredPhoto(image)) return;
  try {
    await FileSystem.deleteAsync(image, { idempotent: true });
  } catch (err) {
    console.warn('[photoStore] falha ao apagar foto', err);
  }
}

/** Apenas para testes. */
export function __resetPhotoStoreForTests(): void {
  dirReady = false;
}

/**
 * Foto de item tirada/escolhida no aparelho. A imagem é recortada em quadrado e
 * reduzida para 320px (JPEG ~15–30 KB) e guardada como data URI: funciona igual no
 * modo offline e no Supabase, sem precisar configurar armazenamento de arquivos.
 */
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';

export type PhotoSource = 'camera' | 'library';

const SIZE = 320;
const QUALITY = 0.6;

export async function pickItemPhoto(source: PhotoSource): Promise<string | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new Error('Permita o uso da câmera nas configurações do aparelho para fotografar o item.');
    }
  }

  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);

  if (result.canceled || !result.assets?.[0]) return null;

  const resized = await ImageManipulator.manipulateAsync(
    result.assets[0].uri,
    [{ resize: { width: SIZE, height: SIZE } }],
    { compress: QUALITY, format: ImageManipulator.SaveFormat.JPEG, base64: true }
  );
  if (!resized.base64) throw new Error('Não foi possível processar a foto.');
  return `data:image/jpeg;base64,${resized.base64}`;
}

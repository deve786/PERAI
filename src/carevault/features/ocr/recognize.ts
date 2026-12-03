import TextRecognition from '@react-native-ml-kit/text-recognition';

/**
 * On-device ML Kit text recognition (no network). Returns '' when nothing is found or the
 * recogniser is unavailable (e.g. Expo Go) so callers never have to handle failures.
 */
export async function recognizeText(imageUri: string): Promise<string> {
  try {
    const result = await TextRecognition.recognize(imageUri);
    return result.text ?? '';
  } catch {
    return '';
  }
}

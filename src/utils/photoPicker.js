import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';

// A modern phone camera photo is 10-15MB+ at full resolution — way more
// than needed for a quick "proof of the dhaar" record. ImagePicker's own
// `quality` only re-compresses at the ORIGINAL dimensions, which barely
// shrinks it; resizing down to a readable-but-small width is what
// actually cuts the file size (and upload time) by 10x or more.
async function compressForUpload(uri) {
  const result = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1080 } }], {
    compress: 0.5,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return result.uri;
}

// Offers Camera vs Gallery, requests the relevant permission, and
// returns the picked (and compressed) image's local uri, or null if
// cancelled/denied. `title` lets callers other than the dhaar-photo flow
// (e.g. a payment receipt photo) reuse this with their own wording.
export function pickDharaPhoto(onPicked, title) {
  Alert.alert(title || 'Dhaar ka photo', 'Kaise add karein?', [
    {
      text: 'Camera',
      onPress: async () => {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return;
        const result = await ImagePicker.launchCameraAsync({ quality: 0.6 });
        if (!result.canceled) onPicked(await compressForUpload(result.assets[0].uri));
      },
    },
    {
      text: 'Gallery',
      onPress: async () => {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) return;
        const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.6 });
        if (!result.canceled) onPicked(await compressForUpload(result.assets[0].uri));
      },
    },
    { text: 'Cancel', style: 'cancel' },
  ]);
}

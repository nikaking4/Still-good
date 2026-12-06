import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

const OPTIONS = { mediaTypes: ['images'], base64: true, quality: 0.6 };

const toDataUrl = (result) =>
  result.canceled || !result.assets?.[0]?.base64 ? null : `data:image/jpeg;base64,${result.assets[0].base64}`;

async function fromCamera() {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted) {
    Alert.alert('Nėra prieigos prie kameros', 'Leiskite programai naudoti kamerą telefono nustatymuose.');
    return null;
  }
  return toDataUrl(await ImagePicker.launchCameraAsync(OPTIONS));
}

const fromGallery = async () => toDataUrl(await ImagePicker.launchImageLibraryAsync(OPTIONS));

export const pickImage = () =>
  new Promise((resolve) =>
    Alert.alert('Čekio nuotrauka', 'Nufotografuokite čekį arba pasirinkite nuotrauką.', [
      { text: 'Atšaukti', style: 'cancel', onPress: () => resolve(null) },
      { text: 'Iš galerijos', onPress: () => resolve(fromGallery()) },
      { text: 'Fotografuoti', onPress: () => resolve(fromCamera()) },
    ], { cancelable: true, onDismiss: () => resolve(null) }));

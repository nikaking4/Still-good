import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api } from './api';
import { colors, pressable, radius, space, tones, type } from './theme';

export default function LoginScreen({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  const [focused, setFocused] = useState(null);
  const [keyboard, setKeyboard] = useState(0);
  const passwordRef = useRef(null);

  // Edge-to-edge Android doesn't shrink the window for the keyboard, so the form is lifted by the keyboard's height.
  useEffect(() => {
    const subs = [
      Keyboard.addListener('keyboardDidShow', (e) => setKeyboard(e.endCoordinates.height)),
      Keyboard.addListener('keyboardDidHide', () => setKeyboard(0)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);

  const submit = async () => {
    if (busy) return;
    if (!username.trim() || !password) {
      setError('Įveskite vardą ir slaptažodį.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      onLogin(await api('/login', { method: 'POST', body: { username, password } }));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const field = (name) => [styles.field, focused === name && styles.fieldFocused];

  return (
    <ScrollView contentContainerStyle={[styles.root, { paddingBottom: space.lg + keyboard }]} keyboardShouldPersistTaps="handled">
      <View style={styles.column}>
        <View style={styles.top}>
          <View style={styles.logo}>
            <Text style={styles.logoText}>SG</Text>
          </View>
          <Text style={styles.brand}>Still Good</Text>
          <Text style={styles.title} accessibilityRole="header">Prisijunkite</Text>
          <Text style={styles.subtitle}>Matykite, ką verta pagaminti pirmiausia.</Text>
        </View>

        <View style={styles.group}>
          <Text style={styles.label}>Vartotojo vardas</Text>
          <TextInput style={[field('username'), styles.input]} value={username} onChangeText={setUsername}
            onFocus={() => setFocused('username')} onBlur={() => setFocused(null)}
            accessibilityLabel="Vartotojo vardas" autoCapitalize="none" autoCorrect={false} autoComplete="username"
            returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} />
        </View>

        <View style={styles.group}>
          <Text style={styles.label}>Slaptažodis</Text>
          <View style={[field('password'), styles.passwordRow]}>
            <TextInput ref={passwordRef} style={[styles.input, styles.passwordInput]} value={password} onChangeText={setPassword}
              onFocus={() => setFocused('password')} onBlur={() => setFocused(null)}
              accessibilityLabel="Slaptažodis" secureTextEntry={!shown} autoCapitalize="none" autoCorrect={false}
              autoComplete="password" returnKeyType="go" onSubmitEditing={submit} />
            <Pressable onPress={() => setShown(!shown)} hitSlop={8} accessibilityRole="button"
              accessibilityLabel={shown ? 'Slėpti slaptažodį' : 'Rodyti slaptažodį'} style={pressable(styles.show)}>
              <Text style={styles.showText}>{shown ? 'Slėpti' : 'Rodyti'}</Text>
            </Pressable>
          </View>
        </View>

        {!!error && (
          <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <Pressable onPress={submit} disabled={busy} accessibilityRole="button" accessibilityState={{ busy }}
          style={pressable(styles.button, busy && styles.busy)}>
          <Text style={styles.buttonText}>{busy ? 'Jungiamasi…' : 'Prisijungti'}</Text>
        </Pressable>

        <Text style={styles.footer}>Paskyras sukuria namų ūkio savininkas.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: space.lg },
  column: { width: '100%', maxWidth: 360, gap: space.lg },
  top: { alignItems: 'center', gap: space.xs, marginBottom: space.sm },
  logo: { width: 48, height: 48, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center',
    justifyContent: 'center', marginBottom: space.xs },
  logoText: { color: colors.onPrimary, fontSize: 18, fontWeight: '800', letterSpacing: 0.5 },
  brand: { fontSize: 20, fontWeight: '700', color: colors.text },
  title: { ...type.title, fontSize: 24, marginTop: space.md },
  subtitle: { ...type.body, fontSize: 15, color: colors.muted, textAlign: 'center' },
  group: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600', color: colors.text },
  field: { height: 48, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  fieldFocused: { borderColor: colors.primary },
  input: { ...type.body, paddingHorizontal: 14, outlineStyle: 'none' },
  passwordRow: { flexDirection: 'row', alignItems: 'center' },
  passwordInput: { flex: 1, height: '100%' },
  show: { paddingHorizontal: 14, height: '100%', justifyContent: 'center' },
  showText: { color: colors.primaryDark, fontWeight: '600', fontSize: 14 },
  error: { backgroundColor: tones.danger.bg, borderRadius: radius.sm, paddingVertical: 10, paddingHorizontal: 14 },
  errorText: { color: tones.danger.fg, fontSize: 14, fontWeight: '600' },
  button: { height: 48, borderRadius: radius.sm, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  busy: { opacity: 0.6 },
  buttonText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  footer: { ...type.small, textAlign: 'center' },
});

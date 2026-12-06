import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import ProductsScreen from './src/ProductsScreen';
import RecipesScreen from './src/RecipesScreen';
import HistoryScreen from './src/HistoryScreen';
import LoginScreen from './src/LoginScreen';
import { api } from './src/api';
import { today } from './src/core/products';
import { colors, pressable, radius, shadow, space, tones, type } from './src/theme';

export default function App() {
  const [session, setSession] = useState(null);
  const user = session?.user;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root}>
        {user ? (
          <>
            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={styles.brand}>Still Good</Text>
                <Text style={styles.greeting} accessibilityRole="header" numberOfLines={2}>Labas, {user.username}!</Text>
                <Text style={type.small}>{user.household} · {user.role === 'owner' ? 'savininkas' : 'narys'}</Text>
              </View>
              <Pressable onPress={() => setSession(null)} style={pressable(styles.lock)} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.lockText}>Atsijungti</Text>
              </Pressable>
            </View>
            <Pantry key={session.token} token={session.token} canEdit={user.role === 'owner'} onLogout={() => setSession(null)} />
          </>
        ) : (
          <LoginScreen onLogin={setSession} />
        )}
        <StatusBar style="auto" />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Pantry({ token, canEdit, onLogout }) {
  const [products, setProducts] = useState([]);
  const [ranked, setRanked] = useState([]);
  const [settings, setSettings] = useState({ maxMissing: 2 });
  const [history, setHistory] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState('');
  const [error, setError] = useState('');
  const [tab, setTab] = useState('products');
  const [undo, setUndo] = useState(null);
  const call = (path, options) => api(path, { ...options, token });

  const refresh = async () => {
    const [p, r, s, h] = await Promise.all([call('/products'), call('/recipes'), call('/settings'), call('/history')]);
    setProducts(p);
    setRanked(r);
    setSettings(s);
    setHistory(h);
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the requests finish, not synchronously
    refresh()
      .then(() => setLoaded(true))
      .catch((e) => (e.status === 401 ? onLogout() : setFailed(e.message)));
  }, []);

  useEffect(() => {
    if (loaded && tab === 'recipes') call('/recipes').then(setRanked).catch((e) => setError(e.message));
  }, [loaded, tab, products, settings]);

  const run = async (task) => {
    setError('');
    try {
      await task();
      return true;
    } catch (e) {
      if (e.status === 401) onLogout();
      setError(e.message);
      if (e.status === 404 || e.status === 409) await refresh().catch(() => {});
      return false;
    }
  };

  const add = (items) => run(async () => {
    const created = await call('/products', { method: 'POST', body: items });
    setUndo(null);
    setProducts((list) => [...list, ...created]);
  });
  const remove = (id) => run(async () => {
    await call(`/products/${encodeURIComponent(id)}`, { method: 'DELETE' });
    setUndo(null);
    setProducts((list) => list.filter((p) => p.id !== id));
  });
  const cook = (recipe) => run(async () => {
    const entry = await call('/cooked', { method: 'POST', body: { recipe: recipe.name } });
    setUndo(entry);
    setHistory((h) => [entry, ...h]);
    setProducts(await call('/products'));
  });
  const undoCook = () => run(async () => {
    await call(`/cooked/${undo.id}`, { method: 'DELETE' });
    setHistory((h) => h.filter((e) => e.id !== undo.id));
    setUndo(null);
    setProducts(await call('/products'));
  });
  const changeSettings = (next) => run(async () => setSettings(await call('/settings', { method: 'PUT', body: next })));
  const readReceipt = (image) => call('/receipts', { method: 'POST', body: { image } });

  if (failed) {
    return (
      <View style={styles.message}>
        <Text style={styles.messageTitle}>Nepavyko gauti duomenų</Text>
        <Text style={type.body}>{failed}</Text>
      </View>
    );
  }

  return (
    <>
      <View style={styles.tabs} accessibilityRole="tablist">
        {[['products', 'Produktai'], ['recipes', 'Receptai'], ['history', 'Istorija']].map(([key, label]) => (
          <Pressable key={key} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.tabActive]}
            accessibilityRole="tab" accessibilityState={{ selected: tab === key }}>
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {!!error && (
        <Pressable onPress={() => setError('')} style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="assertive">
          <Text style={styles.bannerText}>{error}</Text>
          <Text style={styles.bannerClose}>✕</Text>
        </Pressable>
      )}
      {tab === 'products' ? (
        <ProductsScreen products={products} onAdd={add} onRemove={remove} readReceipt={readReceipt} today={today()} />
      ) : tab === 'recipes' ? (
        <RecipesScreen ranked={ranked} settings={settings} canEdit={canEdit} onChangeSettings={changeSettings} onCook={cook}
          onAddProducts={() => setTab('products')} />
      ) : (
        <HistoryScreen history={history} />
      )}
      {undo && (
        <View style={styles.undo}>
          <Text style={styles.undoText}>Pagaminta: {undo.recipe}</Text>
          <Pressable onPress={undoCook} accessibilityRole="button" style={pressable()} hitSlop={8}>
            <Text style={styles.undoButton}>Atšaukti</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg,
    paddingTop: space.lg, paddingBottom: space.md },
  headerText: { flex: 1 },
  brand: { ...type.label, color: colors.primary },
  greeting: { ...type.title, marginTop: 2 },
  lock: { paddingVertical: 6, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  lockText: { color: colors.primaryDark, fontWeight: '600', fontSize: 14 },
  message: { flex: 1, padding: space.xl, justifyContent: 'center', gap: space.md },
  messageTitle: { ...type.title, fontSize: 24 },
  tabs: { flexDirection: 'row', marginHorizontal: space.lg, marginBottom: space.sm, padding: space.xs,
    borderRadius: radius.pill, backgroundColor: colors.track },
  tab: { flex: 1, paddingVertical: 10, borderRadius: radius.pill, alignItems: 'center' },
  tabActive: { backgroundColor: colors.primary, ...shadow },
  tabText: { fontSize: 15, fontWeight: '600', color: colors.muted },
  tabTextActive: { color: colors.onPrimary },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: space.lg, marginBottom: space.sm,
    padding: space.md, borderRadius: radius.md, backgroundColor: tones.danger.bg },
  bannerText: { flex: 1, color: tones.danger.fg, fontSize: 14, fontWeight: '600' },
  bannerClose: { color: tones.danger.fg, fontSize: 14 },
  undo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', margin: space.lg,
    paddingVertical: space.md, paddingHorizontal: space.lg, borderRadius: radius.md, backgroundColor: colors.inverse, ...shadow },
  undoText: { color: colors.onInverse, flexShrink: 1, fontSize: 15 },
  undoButton: { color: colors.accentOnInverse, fontWeight: '700', marginLeft: space.md, fontSize: 15 },
});

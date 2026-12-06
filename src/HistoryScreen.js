import { FlatList, StyleSheet, Text, View } from 'react-native';
import { colors, radius, shadow, space, type } from './theme';

export default function HistoryScreen({ history }) {
  const times = {};
  for (const e of history) times[e.recipe] = (times[e.recipe] ?? 0) + 1;

  return (
    <FlatList
      data={history}
      keyExtractor={(e) => e.id}
      contentContainerStyle={styles.list}
      ListHeaderComponent={<Text style={styles.heading}>Pagaminti receptai ({history.length})</Text>}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Dar nieko nepagaminote</Text>
          <Text style={type.small}>Receptų skiltyje paspauskite „Pagaminau“ – receptas atsiras čia.</Text>
        </View>
      }
      renderItem={({ item }) => (
        <View style={styles.item}>
          <View style={styles.itemText}>
            <Text style={styles.itemName}>{item.recipe}</Text>
            {times[item.recipe] > 1 && <Text style={type.small}>Iš viso pagaminta {times[item.recipe]} k.</Text>}
          </View>
          <Text style={type.small}>{item.date}</Text>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: space.lg, paddingTop: space.sm, gap: space.sm },
  heading: { ...type.label, marginTop: space.sm, marginBottom: space.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.surface,
    borderRadius: radius.md, paddingVertical: space.md, paddingHorizontal: space.lg, ...shadow },
  itemText: { flex: 1, gap: 2 },
  itemName: { ...type.body, fontWeight: '600' },
  empty: { gap: space.xs, padding: space.lg, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  emptyTitle: { ...type.body, fontWeight: '600' },
});

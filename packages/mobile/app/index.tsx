import { Link } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { Card, Text, Button, Chip } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RIDE_TYPES } from '@taxi/shared';

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const topPad = insets.top + 56;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: topPad, gap: 16 }}>
      <Card>
        <Card.Content>
          <Text variant="headlineMedium" style={{ fontWeight: '800' }}>
            Your ride, your way
          </Text>
          <Text variant="bodyMedium" style={{ marginTop: 8, opacity: 0.8 }}>
            Fast, reliable taxi service. Book in seconds, ride in minutes.
          </Text>
          <Link href="/book" asChild>
            <Button mode="contained" style={{ marginTop: 16, alignSelf: 'flex-start' }}>
              Book a Ride
            </Button>
          </Link>
        </Card.Content>
      </Card>

      {Object.values(RIDE_TYPES).map((type) => (
        <Card key={type.id}>
          <Card.Content>
            <Text variant="titleMedium">
              {type.icon} {type.name}
            </Text>
            <Text variant="bodyMedium" style={{ marginTop: 4, opacity: 0.8 }}>
              {type.description}
            </Text>
            <View style={{ marginTop: 10, alignSelf: 'flex-start' }}>
              <Chip>Up to {type.capacity} passengers</Chip>
            </View>
          </Card.Content>
        </Card>
      ))}
    </ScrollView>
  );
}

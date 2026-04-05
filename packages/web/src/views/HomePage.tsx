'use client';

import Link from 'next/link';
import { RIDE_TYPES } from '@taxi/shared';
import { Box, Button, Card, CardContent, Chip, Stack, Typography } from '@mui/material';

export default function HomePage() {
  return (
    <Stack spacing={{ xs: 3, sm: 4 }}>
      <Card sx={{ p: { xs: 2, md: 4 } }}>
        <CardContent>
          <Stack spacing={2} alignItems="flex-start">
            <Typography
              variant="h3"
              sx={{
                fontWeight: 800,
                fontSize: { xs: '1.75rem', sm: '2.5rem', md: '3rem' },
                lineHeight: 1.15,
              }}
            >
              Your ride, your way
            </Typography>
            <Typography color="text.secondary">
              Fast, reliable taxi service. Book in seconds, ride in minutes. Available 24/7.
            </Typography>
            <Stack spacing={1.5} sx={{ width: '100%', maxWidth: 440 }}>
              <Button component={Link} href="/book" variant="contained" size="large" fullWidth>
                Book a Ride
              </Button>
              <Button component={Link} href="/track" variant="outlined" size="large" fullWidth>
                Track my ride
              </Button>
              <Button component={Link} href="/rider" variant="outlined" size="large" fullWidth>
                Rider app
              </Button>
              <Button component={Link} href="/dashboard" variant="outlined" size="large" fullWidth>
                Company dashboard
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <Box>
        <Typography variant="h5" sx={{ mb: 2, fontWeight: 700 }}>Ride options</Typography>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
            gap: 2,
          }}
        >
          {Object.values(RIDE_TYPES).map((type) => (
            <Card key={type.id} sx={{ height: '100%' }}>
              <CardContent>
                <Stack spacing={1}>
                  <Typography variant="h5">{type.icon}</Typography>
                  <Typography variant="h6">{type.name}</Typography>
                  <Typography color="text.secondary">{type.description}</Typography>
                  <Chip size="small" label={`Up to ${type.capacity} passengers`} />
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Box>
      </Box>
    </Stack>
  );
}
